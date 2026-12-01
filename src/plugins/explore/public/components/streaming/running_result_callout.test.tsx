/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { render, screen } from '@testing-library/react';
import { RunningResultCallout } from './running_result_callout';

let mockStatus: unknown;
jest.mock('../../application/utils/hooks/use_tab_results', () => ({
  useTabResults: () => ({ results: null, status: mockStatus }),
}));

const CALLOUT = 'exploreRunningResultCallout';

describe('RunningResultCallout', () => {
  it('marks the values while the tab query streams', () => {
    mockStatus = {
      status: 'loading',
      streaming: { isPolling: true, rowsFetched: 1, runningResult: true },
    };
    render(<RunningResultCallout />);

    expect(screen.getByTestId(CALLOUT)).toHaveTextContent('these values change');
  });

  it.each([
    [
      'before the first row',
      { status: 'loading', streaming: { isPolling: true, rowsFetched: 0, runningResult: true } },
    ],
    [
      'once finished',
      { status: 'ready', streaming: { isPolling: false, rowsFetched: 1, runningResult: true } },
    ],
    // A plain query's tab reads the streamed logs rows, which are final rows.
    [
      'for streamed log rows',
      { status: 'loading', streaming: { isPolling: true, rowsFetched: 1 } },
    ],
    ['for a query on the standard path', { status: 'loading' }],
    ['without a status', undefined],
  ])('shows nothing %s', (_, status) => {
    mockStatus = status;
    render(<RunningResultCallout />);

    expect(screen.queryByTestId(CALLOUT)).not.toBeInTheDocument();
  });
});
