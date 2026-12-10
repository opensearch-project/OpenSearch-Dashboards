/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { QueryStatusFooter, QueryStatusFooterProps } from './query_status_footer';

const props = (extra: Partial<QueryStatusFooterProps> = {}): QueryStatusFooterProps => ({
  language: 'PPL',
  running: false,
  edited: false,
  canInspect: true,
  inspectOpen: false,
  onInspect: jest.fn(),
  ...extra,
});

describe('QueryStatusFooter', () => {
  it('says the language and that the query is up to date, with when it ran', () => {
    render(<QueryStatusFooter {...props({ ranAt: Date.now() - 12000 })} />);
    expect(screen.getByTestId('exploreQueryStatus')).toHaveTextContent('PPL');
    expect(screen.getByTestId('exploreQueryStatusText')).toHaveTextContent(
      /Up to date · ran .* ago/
    );
  });

  it('says Up to date alone when it is not known when the query ran', () => {
    render(<QueryStatusFooter {...props()} />);
    expect(screen.getByTestId('exploreQueryStatusText')).toHaveTextContent(/^Up to date$/);
  });

  it('says it was edited and not run, with nothing to click: the Update button is the way to run', () => {
    render(<QueryStatusFooter {...props({ edited: true, ranAt: Date.now() })} />);
    expect(screen.getByTestId('exploreQueryStatusText')).toHaveTextContent('Edited · not run');
    expect(screen.getByTestId('exploreQueryStatus')).toHaveTextContent('Edited · not run');
  });

  it('says it is running, even if it was also edited', () => {
    render(<QueryStatusFooter {...props({ running: true, edited: true })} />);
    expect(screen.getByTestId('exploreQueryStatusText')).toHaveTextContent('Running…');
    expect(screen.getByTestId('exploreQueryStatus')).not.toHaveTextContent('Edited · not run');
  });

  it('offers Inspect query, and reports a click', () => {
    const onInspect = jest.fn();
    render(<QueryStatusFooter {...props({ onInspect })} />);
    fireEvent.click(screen.getByTestId('exploreAnalyzeButton'));
    expect(onInspect).toHaveBeenCalled();
  });

  it('has no Inspect query when it is not offered (another language, AI prompts)', () => {
    render(<QueryStatusFooter {...props({ canInspect: false })} />);
    expect(screen.queryByTestId('exploreAnalyzeButton')).not.toBeInTheDocument();
    expect(screen.getByTestId('exploreQueryStatus')).toBeInTheDocument();
  });
});
