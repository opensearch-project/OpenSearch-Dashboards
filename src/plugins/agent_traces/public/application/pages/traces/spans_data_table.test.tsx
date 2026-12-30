/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { act, render, screen } from '@testing-library/react';
import { SpansDataTable } from './spans_data_table';

const warning = {
  type: 'PARTIAL_RESULT',
  message: 'Results are partial: 1 of 4 shards did not return data.',
  detail: '_shards: total 4, successful 3, skipped 0, failed 0',
};

const mockTree = [{ traceId: 't1', spanId: 's1', name: 'root' }];
const mockFetchTraceSpans = jest.fn();
const mockOpenFlyout = jest.fn();
const mockUpdateFlyoutFullTree = jest.fn();
let mockContext: { onRowClick: (hitId: string) => Promise<void> };

// Stable references: the table recomputes row metadata when these change identity.
const mockHits = [{ _id: 'h1', _source: { traceId: 't1', spanId: 's1' } }];
const mockCore = {
  dataset: { id: 'd', title: 'spans' },
  results: { warnings: [warning], elapsedMs: 5, hits: { total: 1 } },
  hits: mockHits,
  isQueryLoading: false,
  isInitialized: true,
  traceMetrics: null,
  formatTs: (ts: string) => ts,
  formatListTs: (ts: string) => ts,
  sortOrder: [],
  handleSortChange: jest.fn(),
  displayedColumns: [],
  onRemoveColumn: jest.fn(),
  onAddColumn: jest.fn(),
  hasHead: false,
  onAddFilter: jest.fn(),
  docViewsRegistry: {},
  sampleSize: 500,
  wrapCellText: false,
  setWrapCellText: jest.fn(),
};
const mockDeps = {
  pplService: { fetchTraceSpans: (...args: unknown[]) => mockFetchTraceSpans(...args) },
  datasetParam: { id: 'd', title: 'spans', type: 'INDEX_PATTERN' },
};

jest.mock('./table_shared', () => ({
  TableLoadingState: () => null,
  TableEmptyState: () => null,
  useDataTableCore: () => mockCore,
  hitToBaseRow: (hit: any) => ({ traceId: hit._source.traceId, spanId: hit._source.spanId }),
  DataTableInfoBar: ({ warnings }: { warnings?: unknown[] }) => (
    <div data-test-subj="mockInfoBar">{warnings?.length ?? 0}</div>
  ),
}));
jest.mock('../../../components/data_table/data_table', () => ({ DataTable: () => null }));
jest.mock('../../../components/data_table/table_cell/trace_utils/trace_utils', () => ({
  getHitId: (hit: any) => hit._id,
}));
jest.mock('./flyout/trace_flyout_context', () => ({
  useTraceFlyout: () => ({
    openFlyout: mockOpenFlyout,
    updateFlyoutFullTree: mockUpdateFlyoutFullTree,
  }),
}));
jest.mock('./hooks/use_ppl_query_deps', () => ({ usePPLQueryDeps: () => mockDeps }));
jest.mock('./trace_details/traces/ppl_to_trace_hits', () => ({
  transformPPLDataToTraceHits: () => [],
}));
jest.mock('./hooks/tree_utils', () => ({
  hitsToAgentSpans: () => [],
  buildFullSpanTree: () => mockTree,
}));
jest.mock('./trace_expansion_context', () => ({
  TraceExpansionProvider: ({ value, children }: any) => {
    mockContext = value;
    return <>{children}</>;
  },
}));
jest.mock('../../../../../explore/public', () => ({
  warningsOfResponse: (r: any) => r?.body?.meta?.warnings ?? [],
}));

const partialResponse = { type: 'data_frame', body: { meta: { warnings: [warning] } } };

describe('SpansDataTable', () => {
  beforeEach(() => jest.clearAllMocks());

  it('hands the info bar the warnings of the spans query', () => {
    render(<SpansDataTable />);
    expect(screen.getByTestId('mockInfoBar')).toHaveTextContent('1');
  });

  describe('opening a trace from a span row', () => {
    it('passes the warnings of the trace fetch to the flyout, and reuses them from the cache', async () => {
      mockFetchTraceSpans.mockResolvedValue(partialResponse);
      render(<SpansDataTable />);

      await act(async () => {
        await mockContext.onRowClick('h1');
      });
      expect(mockUpdateFlyoutFullTree).toHaveBeenLastCalledWith('t1', mockTree, false, [warning]);

      await act(async () => {
        await mockContext.onRowClick('h1');
      });
      expect(mockFetchTraceSpans).toHaveBeenCalledTimes(1);
      expect(mockUpdateFlyoutFullTree).toHaveBeenLastCalledWith('t1', mockTree, false, [warning]);
    });

    it('passes an empty list when the trace fetch was complete', async () => {
      mockFetchTraceSpans.mockResolvedValue({ type: 'data_frame', body: {} });
      render(<SpansDataTable />);
      await act(async () => {
        await mockContext.onRowClick('h1');
      });
      expect(mockUpdateFlyoutFullTree).toHaveBeenLastCalledWith('t1', mockTree, false, []);
    });

    it('passes an empty list and the message when the fetch fails', async () => {
      mockFetchTraceSpans.mockRejectedValue(new Error('boom'));
      render(<SpansDataTable />);
      await act(async () => {
        await mockContext.onRowClick('h1');
      });
      expect(mockUpdateFlyoutFullTree).toHaveBeenLastCalledWith('t1', undefined, false, [], 'boom');
    });
  });
});
