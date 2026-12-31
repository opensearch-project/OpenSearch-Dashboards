/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { act, renderHook } from '@testing-library/react';
import {
  aiRootCondition,
  aiRootMarkedCondition,
  aiRootsOf,
  isAiRootRow,
  dropShadowedAiRoots,
  ensureAiRootFieldChecked,
  GENAI_ROOT_CONDITION,
  hasAncestorIn,
  hasAiRootField,
  isMarkedAiRoot,
  isServerlessDataset,
  resetAiRootFieldChecks,
  setAiRootFieldPresent,
  useAiRootFieldVersion,
} from './ai_root';
import { prepareRootSpansQuery } from '../tab_queries';

const dataset = { id: 'ds-1', title: 'otel-v1-apm-span*', type: 'INDEX_PATTERN' };

describe('ai_root', () => {
  beforeEach(() => resetAiRootFieldChecks());

  it('only lists GenAI roots until the marker is known to be mapped', () => {
    expect(aiRootCondition('ds-1')).toBe(GENAI_ROOT_CONDITION);

    setAiRootFieldPresent('ds-1', true);
    expect(aiRootCondition('ds-1')).toBe(
      `(${GENAI_ROOT_CONDITION}) OR \`attributes.derived.gen_ai.is_root\` = true`
    );
    expect(aiRootCondition('ds-2')).toBe(GENAI_ROOT_CONDITION);
  });

  it('puts the condition in the Traces query', () => {
    const query = { query: '', language: 'PPL', dataset } as any;
    expect(prepareRootSpansQuery(query)).toContain(`where ${GENAI_ROOT_CONDITION}`);
    setAiRootFieldPresent('ds-1', true);
    expect(prepareRootSpansQuery(query)).toContain('`attributes.derived.gen_ai.is_root` = true');
  });

  describe('OpenSearch Serverless', () => {
    const MARKED = '`attributes.derived.gen_ai.is_root` = true';
    const QUERY_STRING = "query_string(['attributes.derived.gen_ai.is_root'], 'true')";
    const serverless = {
      id: 'ds-aoss',
      title: 'otel-v1-apm-span*',
      type: 'INDEX_PATTERN',
      dataSource: { id: 'dsrc', title: 'collection', type: 'OpenSearch Serverless', version: '' },
    };
    const ok = { executeQuery: jest.fn().mockResolvedValue({}) };

    it('reads the engine type from the dataset', () => {
      expect(isServerlessDataset(serverless as any)).toBe(true);
      expect(
        isServerlessDataset({
          ...serverless,
          dataSource: {
            ...serverless.dataSource,
            type: 'data-source',
            engineType: 'OpenSearch Serverless',
          },
        } as any)
      ).toBe(true);
      expect(
        isServerlessDataset({
          ...serverless,
          dataSource: { ...serverless.dataSource, type: 'OpenSearch' },
        } as any)
      ).toBe(false);
      // The Optimized engine rejects query_string on boolean fields, so it keeps `= true`.
      expect(
        isServerlessDataset({
          ...serverless,
          dataSource: { ...serverless.dataSource, type: 'AnalyticEngine' },
        } as any)
      ).toBe(false);
      expect(isServerlessDataset(dataset as any)).toBe(false);
      expect(isServerlessDataset(undefined)).toBe(false);
    });

    it('selects marked spans with query_string, and keeps `= true` elsewhere', async () => {
      await ensureAiRootFieldChecked(ok, serverless as any, 'source = otel-v1-apm-span*');
      await ensureAiRootFieldChecked(ok, dataset as any, 'source = otel-v1-apm-span*');

      expect(aiRootMarkedCondition('ds-aoss')).toBe(QUERY_STRING);
      expect(aiRootCondition('ds-aoss')).toBe(`(${GENAI_ROOT_CONDITION}) OR ${QUERY_STRING}`);
      expect(
        prepareRootSpansQuery({ query: '', language: 'PPL', dataset: serverless } as any)
      ).toContain(QUERY_STRING);
      expect(aiRootMarkedCondition('ds-1')).toBe(MARKED);
      expect(aiRootCondition('ds-1')).toBe(`(${GENAI_ROOT_CONDITION}) OR ${MARKED}`);
      expect(aiRootMarkedCondition(undefined)).toBe(MARKED);
    });

    it('keeps the engine when a later call has no data source details', async () => {
      await ensureAiRootFieldChecked(ok, serverless as any, 'source = otel-v1-apm-span*');
      await ensureAiRootFieldChecked(
        ok,
        { id: 'ds-aoss', title: 'x', type: 'INDEX_PATTERN' } as any,
        'source = x'
      );
      expect(aiRootMarkedCondition('ds-aoss')).toBe(QUERY_STRING);

      resetAiRootFieldChecks();
      expect(aiRootMarkedCondition('ds-aoss')).toBe(MARKED);
    });
  });

  it('probes the mapping once per dataset', async () => {
    const executeQuery = jest.fn().mockResolvedValue({});
    const ppl = { executeQuery };
    await Promise.all([
      ensureAiRootFieldChecked(ppl, dataset as any, 'source = otel-v1-apm-span*'),
      ensureAiRootFieldChecked(ppl, dataset as any, 'source = otel-v1-apm-span*'),
    ]);
    await ensureAiRootFieldChecked(ppl, dataset as any, 'source = otel-v1-apm-span*');

    expect(executeQuery).toHaveBeenCalledTimes(1);
    expect(executeQuery.mock.calls[0][1]).toBe(
      'source = otel-v1-apm-span* | where isnotnull(`attributes.derived.gen_ai.is_root`) | head 1'
    );
    expect(hasAiRootField('ds-1')).toBe(true);
  });

  it('treats a failed probe (unmapped field) as absent', async () => {
    const ppl = { executeQuery: jest.fn().mockRejectedValue(new Error("can't resolve Symbol")) };
    await ensureAiRootFieldChecked(ppl, dataset as any, 'source = otel-v1-apm-span*');
    expect(hasAiRootField('ds-1')).toBe(false);
  });

  it('reads the marker from flat, nested and top-level forms', () => {
    expect(isMarkedAiRoot({ attributes: { 'derived.gen_ai.is_root': true } })).toBe(true);
    expect(isMarkedAiRoot({ attributes: { derived: { gen_ai: { is_root: 'true' } } } })).toBe(true);
    expect(isMarkedAiRoot({ 'attributes.derived.gen_ai.is_root': true })).toBe(true);
    expect(isMarkedAiRoot({ attributes: { derived: { fault: 'false' } } })).toBe(false);
    expect(isMarkedAiRoot(undefined)).toBe(false);
  });

  it('drops a marked span whose trace is listed through its GenAI root', () => {
    const hits = [
      { _source: { traceId: 't1', parentSpanId: '' } },
      { _source: { traceId: 't1', parentSpanId: 'p' } },
      { _source: { traceId: 't2', parentSpanId: 'http' } },
      { _source: { traceId: 't2', parentSpanId: 'http' } },
    ];
    // t1 keeps only its root; t2 has no GenAI root, so both parallel agents stay.
    expect(dropShadowedAiRoots(hits)).toEqual([hits[0], hits[2], hits[3]]);
  });

  it('bumps the version only when a check changes the condition', () => {
    const { result } = renderHook(() => useAiRootFieldVersion());
    const start = result.current;
    act(() => setAiRootFieldPresent('ds-1', true));
    expect(result.current).toBe(start + 1);
    act(() => setAiRootFieldPresent('ds-1', true));
    expect(result.current).toBe(start + 1);
  });

  describe('aiRootsOf', () => {
    const marked = { attributes: { 'derived.gen_ai.is_root': true } };
    const genAi = { attributes: { 'gen_ai.operation.name': 'invoke_agent' } };
    const row = (spanId: string, parentSpanId: string, doc: object, startTime = '1') => ({
      spanId,
      parentSpanId,
      rawDocument: { ...doc, startTime },
    });

    it('prefers a GenAI root over a span marked below it', () => {
      const rows = [row('root', '', genAi), row('inner', 'root', marked)];
      expect(aiRootsOf(rows).map((r) => r.spanId)).toEqual(['root']);
    });

    it('keeps every marked span under a non-GenAI root, earliest first', () => {
      const rows = [
        row('http', '', {}),
        row('events', 'http', marked, '2'),
        row('weather', 'http', marked, '1'),
      ];
      expect(aiRootsOf(rows).map((r) => r.spanId)).toEqual(['weather', 'events']);
    });

    it('keeps only the outermost of nested marked spans', () => {
      const rows = [
        row('http', '', {}),
        row('outer', 'http', marked, '1'),
        row('llm', 'outer', {}, '2'),
        row('inner', 'llm', marked, '3'),
      ];
      expect(aiRootsOf(rows).map((r) => r.spanId)).toEqual(['outer']);
    });

    it('never hides a span on a malformed parent chain', () => {
      // A span that is its own parent, and two marked spans that point at each other.
      const self = [row('http', '', {}), row('loop', 'loop', marked)];
      expect(aiRootsOf(self).map((r) => r.spanId)).toEqual(['loop']);
      const cycle = [row('a', 'b', marked, '1'), row('b', 'a', marked, '2')];
      expect(aiRootsOf(cycle).map((r) => r.spanId)).toEqual(['a', 'b']);
    });

    it('is empty without a GenAI root or a marker', () => {
      expect(aiRootsOf([row('http', '', {})])).toEqual([]);
    });

    it('treats a marked span, or a GenAI root, as an AI root row', () => {
      expect(isAiRootRow(row('a', 'p', marked))).toBe(true);
      expect(isAiRootRow(row('r', '', genAi))).toBe(true);
      expect(isAiRootRow(row('c', 'p', genAi))).toBe(false);
    });
  });

  it('caches an unmapped field, but retries after other failures', async () => {
    const transient = { executeQuery: jest.fn().mockRejectedValue(new Error('Request timed out')) };
    await ensureAiRootFieldChecked(transient, dataset as any, 'source = x');
    await ensureAiRootFieldChecked(transient, dataset as any, 'source = x');
    expect(transient.executeQuery).toHaveBeenCalledTimes(2);

    const missing = {
      executeQuery: jest
        .fn()
        .mockRejectedValue(new Error('Field [attributes.derived.gen_ai.is_root] not found.')),
    };
    await ensureAiRootFieldChecked(missing, { ...dataset, id: 'ds-2' } as any, 'source = x');
    await ensureAiRootFieldChecked(missing, { ...dataset, id: 'ds-2' } as any, 'source = x');
    expect(missing.executeQuery).toHaveBeenCalledTimes(1);
    expect(hasAiRootField('ds-2')).toBe(false);
  });

  describe('hasAncestorIn', () => {
    const parents: Record<string, string> = { c: 'b', b: 'a', a: '', self: 'self', x: 'y', y: 'x' };
    const parentOf = (id: string) => parents[id];

    it('finds an ancestor at any depth, but not the span itself', () => {
      expect(hasAncestorIn('c', parentOf, new Set(['a']))).toBe(true);
      expect(hasAncestorIn('c', parentOf, new Set(['c']))).toBe(false);
      expect(hasAncestorIn('a', parentOf, new Set(['b']))).toBe(false);
    });

    it('ignores self-parents and cycles', () => {
      expect(hasAncestorIn('self', parentOf, new Set(['self']))).toBe(false);
      expect(hasAncestorIn('x', parentOf, new Set(['y']))).toBe(false);
    });
  });
});
