/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import { TraceDetailsView } from './trace_details_view';
import { resetDismissedQueryWarnings } from '../../data_table/query_warnings_callout';

const warning = {
  type: 'PARTIAL_RESULT',
  message: 'Results are partial: 1 of 4 shards did not return data.',
  detail: '_shards: total 4, successful 3, skipped 0, failed 0',
};

const mockFetchTraceSpans = jest.fn();
const mockServices = {
  data: {
    query: {
      queryString: {
        getQuery: () => ({
          dataset: { id: 'd', title: 'spans', type: 'INDEX_PATTERN', timeFieldName: 'endTime' },
        }),
      },
    },
  },
  chrome: {},
};

jest.mock('../../../../../opensearch_dashboards_react/public', () => ({
  useOpenSearchDashboards: () => ({ services: mockServices }),
}));
jest.mock('../../../application/context', () => ({
  useDatasetContext: () => ({ dataset: undefined }),
}));
jest.mock(
  '../../../application/pages/traces/trace_details/public/traces/span_detail_panel',
  () => ({ SpanDetailPanel: () => <div data-test-subj="mockSpanDetailPanel" /> })
);
jest.mock('../../../application/pages/traces/trace_details/server/ppl_request_trace', () => ({
  TracePPLService: jest.fn().mockImplementation(() => ({
    fetchTraceSpans: (...args: unknown[]) => mockFetchTraceSpans(...args),
  })),
}));
jest.mock(
  '../../../application/pages/traces/trace_details/public/traces/ppl_to_trace_hits',
  // No spans, so the panel (not under test) is not rendered; the warning line is.
  () => ({ transformPPLDataToTraceHits: () => [] })
);
jest.mock(
  '../../../application/pages/traces/trace_details/public/traces/generate_color_map',
  () => ({ generateColorMap: () => ({}) })
);
jest.mock('../../data_table/table_cell/trace_utils/trace_utils', () => ({
  navigateToTraceDetailsWithSpan: jest.fn(),
}));

const hit = { _source: { traceId: 'trace-1', spanId: 's1' } };
const frame = (warnings: unknown[]) => ({ type: 'data_frame', body: { meta: { warnings } } });

describe('TraceDetailsView warnings', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    resetDismissedQueryWarnings('exploreDocViewerTrace');
    window.location.hash = '#/explore/traces';
  });

  it('shows the line when the span fetch came back partial', async () => {
    mockFetchTraceSpans.mockResolvedValue(frame([warning]));
    render(<TraceDetailsView {...({ hit } as any)} />);
    expect(await screen.findByTestId('queryWarningsCallout')).toBeInTheDocument();
  });

  it('shows no line for a complete fetch', async () => {
    mockFetchTraceSpans.mockResolvedValue(frame([]));
    render(<TraceDetailsView {...({ hit } as any)} />);
    await screen.findByText('No trace data available');
    expect(screen.queryByTestId('queryWarningsCallout')).not.toBeInTheDocument();
  });

  it('drops the warnings when a refetch fails, instead of keeping the last ones', async () => {
    mockFetchTraceSpans.mockResolvedValueOnce(frame([warning]));
    const consoleSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
    const { rerender } = render(<TraceDetailsView {...({ hit } as any)} />);
    expect(await screen.findByTestId('queryWarningsCallout')).toBeInTheDocument();

    mockFetchTraceSpans.mockRejectedValueOnce(new Error('down'));
    rerender(<TraceDetailsView {...({ hit: { _source: { traceId: 'trace-2' } } } as any)} />);
    await waitFor(() =>
      expect(screen.queryByTestId('queryWarningsCallout')).not.toBeInTheDocument()
    );
    consoleSpy.mockRestore();
  });
});
