/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { AnalyzeResultPane } from './analyze_result_pane';
import type { AnalyzeQuery } from './use_analyze_query';

jest.mock('../../../../data/public', () => ({
  PPLAnalyzePanel: ({
    analyzeResult,
    onClose,
  }: {
    analyzeResult: unknown;
    onClose: () => void;
  }) => (
    <div data-test-subj="analyzePanel" data-result={JSON.stringify(analyzeResult)}>
      <button data-test-subj="analyzePanelClose" onClick={onClose} />
    </div>
  ),
}));

const analyze = (extra: Partial<AnalyzeQuery> = {}) =>
  ({
    enabled: true,
    isOpen: true,
    isLoading: false,
    isShown: true,
    result: { total: 1 },
    close: jest.fn(),
    ...extra,
  }) as unknown as AnalyzeQuery;

describe('AnalyzeResultPane', () => {
  it('shows a spinner and the running message while the analysis runs', () => {
    render(<AnalyzeResultPane {...analyze({ isLoading: true, result: undefined })} />);
    expect(screen.getByText('Running query analysis…')).toBeInTheDocument();
    expect(screen.queryByTestId('analyzePanel')).not.toBeInTheDocument();
  });

  it('cancels the analysis from the spinner', () => {
    const close = jest.fn();
    render(<AnalyzeResultPane {...analyze({ isLoading: true, result: undefined, close })} />);
    fireEvent.click(screen.getByTestId('analyzeCancelButton'));
    expect(close).toHaveBeenCalledTimes(1);
  });

  it('shows the analysis once it is in, and closes it from the panel', () => {
    const close = jest.fn();
    render(<AnalyzeResultPane {...analyze({ close })} />);
    expect(screen.getByTestId('analyzePanel')).toHaveAttribute('data-result', '{"total":1}');
    expect(screen.queryByTestId('analyzeCancelButton')).not.toBeInTheDocument();
    fireEvent.click(screen.getByTestId('analyzePanelClose'));
    expect(close).toHaveBeenCalledTimes(1);
  });
});
