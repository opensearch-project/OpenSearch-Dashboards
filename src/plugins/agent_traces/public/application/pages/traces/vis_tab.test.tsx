/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { render, screen } from '@testing-library/react';
import { VisTab } from './vis_tab';
import { resetDismissedQueryWarnings } from '../../../../../explore/public';

const mockUseTabResults = jest.fn();
jest.mock('../../utils/hooks/use_tab_results', () => ({
  useTabResults: () => mockUseTabResults(),
}));
jest.mock('../../../components/visualizations/visualization_container', () => ({
  VisualizationContainer: () => <div data-test-subj="mockVisualization" />,
}));
jest.mock('../../../components/tabs/action_bar/action_bar', () => ({
  ActionBar: () => <div data-test-subj="mockActionBar" />,
}));

const warning = {
  type: 'PARTIAL_RESULT',
  message: 'Results are partial: 1 of 4 shards did not return data.',
  detail: '_shards: total 4, successful 3, skipped 0, failed 0',
};

describe('VisTab', () => {
  beforeEach(() => resetDismissedQueryWarnings());

  it('shows the partial-result line above the visualization', () => {
    mockUseTabResults.mockReturnValue({ results: { warnings: [warning] } });
    render(<VisTab />);
    expect(screen.getByTestId('queryWarningsCallout')).toBeInTheDocument();
    expect(screen.getByTestId('mockVisualization')).toBeInTheDocument();
  });

  it('shows no line for a complete result', () => {
    mockUseTabResults.mockReturnValue({ results: {} });
    render(<VisTab />);
    expect(screen.queryByTestId('queryWarningsCallout')).not.toBeInTheDocument();
  });
});
