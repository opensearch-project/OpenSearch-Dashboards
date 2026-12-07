/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { CollapsedSummary } from './collapsed_summary';

const summary = { where: 'Service = flagd', show: 'Spans' };

describe('CollapsedSummary', () => {
  it('says what narrows the results and what they show', () => {
    render(<CollapsedSummary summary={summary} onExpand={jest.fn()} />);
    expect(screen.getByTestId('pplBuilderSummaryWhere')).toHaveTextContent('Service = flagd');
    expect(screen.getByTestId('pplBuilderSummaryShow')).toHaveTextContent('Spans');
  });

  it('opens the builder when any part of it is clicked, not through a button', () => {
    const onExpand = jest.fn();
    render(<CollapsedSummary summary={summary} onExpand={onExpand} />);
    fireEvent.click(screen.getByTestId('pplBuilderSummaryWhere'));
    fireEvent.click(screen.getByTestId('pplBuilderSummaryShow'));
    fireEvent.click(screen.getByTestId('pplBuilderCollapsed'));
    expect(onExpand).toHaveBeenCalledTimes(3);
    expect(screen.queryByRole('button', { name: /^Edit query$/ })).not.toBeInTheDocument();
  });

  it('opens from the keyboard too, and is described for assistive technology', () => {
    const onExpand = jest.fn();
    render(<CollapsedSummary summary={summary} onExpand={onExpand} />);
    const box = screen.getByRole('button');
    expect(box).toHaveAttribute('aria-expanded', 'false');
    expect(box).toHaveAccessibleName('Edit query: Service = flagd. Spans');
    fireEvent.keyDown(box, { key: 'Enter' });
    fireEvent.keyDown(box, { key: ' ' });
    fireEvent.keyDown(box, { key: 'a' });
    expect(onExpand).toHaveBeenCalledTimes(2);
  });
});
