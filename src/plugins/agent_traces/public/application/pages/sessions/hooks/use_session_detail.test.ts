/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { renderHook, waitFor } from '@testing-library/react';
import { useSessionDetail, SESSION_FLYOUT_DISMISS_SCOPE } from './use_session_detail';

const mockExecuteQuery = jest.fn();
// Stable references: the hook refetches whenever its dependencies change identity.
const mockDeps = {
  pplService: { executeQuery: (...args: unknown[]) => mockExecuteQuery(...args) },
  datasetParam: { id: 'd', title: 'spans', type: 'INDEX_PATTERN' },
  baseQueryString: 'source = spans',
};
jest.mock('../../traces/hooks/use_ppl_query_deps', () => ({
  usePPLQueryDeps: () => mockDeps,
}));
jest.mock('../../traces/trace_details/traces/ppl_to_trace_hits', () => ({
  transformPPLDataToTraceHits: () => [],
}));
jest.mock('../../traces/hooks/tree_utils', () => ({
  hitsToAgentSpans: () => [],
  buildFullSpanTree: () => [],
}));

const mockReset = jest.fn();
jest.mock('../../../../../../explore/public', () => ({
  resetDismissedQueryWarnings: (scope: string) => mockReset(scope),
  warningsOfResponse: (r: any) => r?.body?.meta?.warnings ?? [],
}));

const warning = {
  type: 'PARTIAL_RESULT',
  message: 'Results are partial: 1 of 4 shards did not return data.',
  detail: '_shards: total 4, successful 3, skipped 0, failed 0',
};
const formatTs = (ts: string) => ts;
const partialResponse = { type: 'data_frame', body: { meta: { warnings: [warning] } } };

describe('useSessionDetail warnings', () => {
  beforeEach(() => jest.clearAllMocks());

  it('exposes the warnings of the span query', async () => {
    mockExecuteQuery.mockResolvedValue(partialResponse);
    const { result } = renderHook(() => useSessionDetail(['t1'], formatTs));
    await waitFor(() => expect(result.current.warnings).toEqual([warning]));
  });

  it('drops the last result warnings and brings back the line when it refetches', async () => {
    mockExecuteQuery.mockResolvedValueOnce(partialResponse);
    const { result, rerender } = renderHook(({ ids }) => useSessionDetail(ids, formatTs), {
      initialProps: { ids: ['t1'] },
    });
    await waitFor(() => expect(result.current.warnings).toEqual([warning]));
    expect(mockReset).toHaveBeenCalledWith(SESSION_FLYOUT_DISMISS_SCOPE);

    // The next session's fetch comes back complete: no stale warning from the one before.
    mockExecuteQuery.mockResolvedValueOnce({ type: 'data_frame', body: {} });
    rerender({ ids: ['t2'] });
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.warnings).toEqual([]);
    expect(mockReset).toHaveBeenCalledTimes(2);
  });

  it('clears the warnings when the refetch fails', async () => {
    mockExecuteQuery.mockResolvedValueOnce(partialResponse);
    const { result, rerender } = renderHook(({ ids }) => useSessionDetail(ids, formatTs), {
      initialProps: { ids: ['t1'] },
    });
    await waitFor(() => expect(result.current.warnings).toEqual([warning]));

    mockExecuteQuery.mockRejectedValueOnce(new Error('boom'));
    rerender({ ids: ['t2'] });
    await waitFor(() => expect(result.current.error).toBe('boom'));
    expect(result.current.warnings).toEqual([]);
  });
});
