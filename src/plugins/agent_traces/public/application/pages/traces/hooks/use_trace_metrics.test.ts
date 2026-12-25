/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { buildMetricsQueries, doFetchMetrics } from './use_trace_metrics';

const mockShadowedLookup = jest.fn();
jest.mock('./shadowed_ai_roots', () => ({
  // The dedupe lookup runs its own PPL query through the runner it is given.
  shadowedAiRootsExclusion: async (ppl: { executeQuery: (d: unknown, q: string) => unknown }) => {
    await ppl.executeQuery({}, 'lookup');
    mockShadowedLookup();
    return { clause: '', capped: false };
  },
}));
jest.mock('../../../utils/ai_root', () => ({
  aiRootCondition: () => 'isAiRoot',
  ensureAiRootFieldChecked: jest.fn(),
}));
jest.mock('../../../../../../explore/public', () => ({
  warningsOfResponse: (r: any) => r?.body?.meta?.warnings ?? [],
}));

describe('buildMetricsQueries', () => {
  const source = 'source = otel-v1-apm-span*';
  const filtered = `${source} | where serviceName = "x"`;
  const rootCase = '(isAiRoot) AND NOT spanId in ("a")';
  const queries = buildMetricsQueries(source, filtered, rootCase);

  it('keeps the AI-root condition out of case(), where it would become a script', () => {
    Object.values(queries).forEach((query) => {
      expect(query).not.toMatch(/case\([^)]*isAiRoot/);
    });
    expect(queries.roots).toContain(`where ${rootCase}`);
    expect(queries.rootStats).toContain(`where ${rootCase}`);
  });

  it('counts traces with one aggregation, not per trace', () => {
    expect(queries.roots).toBe(
      `${source} | where ${rootCase} | stats distinct_count(traceId) as total_traces, count() as total_runs`
    );
    expect(queries.errorRoots).toBe(
      `${source} | where (${rootCase}) AND \`status.code\` = 2 | stats distinct_count(traceId) as error_traces`
    );
    expect(queries.rootStats).toContain(
      'distinct_count(traceId) as filtered_traces, count() as filtered_runs'
    );
    Object.values(queries).forEach((query) => expect(query).not.toContain('by traceId'));
  });

  it('applies the user filter only to the filtered queries', () => {
    expect(queries.spans.startsWith(`${source} |`)).toBe(true);
    expect(queries.roots.startsWith(`${source} |`)).toBe(true);
    expect(queries.errorRoots.startsWith(`${source} |`)).toBe(true);
    expect(queries.rootStats.startsWith(filtered)).toBe(true);
    expect(queries.filteredSpans.startsWith(filtered)).toBe(true);
  });

  it('dedupes the filtered counts with the filtered exclusion', () => {
    const scoped = buildMetricsQueries(source, filtered, '(totals)', '(scoped)');
    expect(scoped.roots).toContain('where (totals)');
    expect(scoped.errorRoots).toContain('where ((totals))');
    expect(scoped.rootStats).toContain('where (scoped)');
  });
});

describe('doFetchMetrics warnings', () => {
  const warning = (message: string) => ({
    type: 'PARTIAL_RESULT',
    message,
    detail: '_shards: total 4, successful 3, skipped 0, failed 0',
  });
  const frame = (warnings: unknown[], value = 1) => ({
    type: 'data_frame',
    body: { fields: [{ name: 'x', values: [value] }], size: 1, meta: { warnings } },
  });

  it('keeps the warnings of the stats queries and of the lookups behind them', async () => {
    const executeQuery = jest.fn(async (_dataset: unknown, query: string) =>
      query === 'lookup' ? frame([warning('from the lookup')]) : frame([warning('from a stat')])
    );

    const metrics = await doFetchMetrics(
      { executeQuery } as never,
      { id: 'd', title: 'spans', type: 'INDEX_PATTERN' } as never,
      'source = spans',
      'source = spans'
    );

    const messages = (metrics.warnings ?? []).map((w) => w.message);
    expect(messages).toContain('from the lookup');
    expect(messages).toContain('from a stat');
    expect(mockShadowedLookup).toHaveBeenCalled();
  });

  it('has no warnings when every query was complete', async () => {
    const executeQuery = jest.fn(async () => frame([]));
    const metrics = await doFetchMetrics(
      { executeQuery } as never,
      { id: 'd', title: 'spans', type: 'INDEX_PATTERN' } as never,
      'source = spans',
      'source = spans'
    );
    expect(metrics.warnings).toEqual([]);
  });
});
