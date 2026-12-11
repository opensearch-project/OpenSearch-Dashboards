/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { render, screen } from '@testing-library/react';
import { TabQueryWarnings } from './tab_query_warnings';
import { resetDismissedQueryWarnings } from '../data_table/query_warnings_callout';

const mockUseTabResults = jest.fn();
jest.mock('../../application/utils/hooks/use_tab_results', () => ({
  useTabResults: () => mockUseTabResults(),
}));

const warning = {
  type: 'PARTIAL_RESULT',
  message: 'Results are partial: 1 of 4 shards did not return data.',
  detail: '_shards: total 4, successful 3, skipped 0, failed 0',
};

describe('TabQueryWarnings', () => {
  beforeEach(() => resetDismissedQueryWarnings());

  it('shows the active tab results partial-result warning', () => {
    mockUseTabResults.mockReturnValue({ results: { warnings: [warning] } });
    render(<TabQueryWarnings />);
    expect(screen.getByTestId('queryWarningsCallout')).toBeInTheDocument();
  });

  it('shows nothing for a complete result or no result yet', () => {
    mockUseTabResults.mockReturnValue({ results: { warnings: undefined } });
    const { rerender } = render(<TabQueryWarnings />);
    expect(screen.queryByTestId('queryWarningsCallout')).not.toBeInTheDocument();

    mockUseTabResults.mockReturnValue({ results: undefined });
    rerender(<TabQueryWarnings />);
    expect(screen.queryByTestId('queryWarningsCallout')).not.toBeInTheDocument();
  });
});
