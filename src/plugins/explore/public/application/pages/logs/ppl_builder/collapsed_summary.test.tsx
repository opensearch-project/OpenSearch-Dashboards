/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { CollapsedSummary } from './collapsed_summary';
import { QuerySummary } from './describe_query';

const summary = (extra: Partial<QuerySummary> = {}): QuerySummary => ({
  where: 'Service = flagd',
  show: 'Spans',
  chips: [{ kind: 'filter', text: 'Service = flagd', field: 'Service', value: 'flagd' }],
  metrics: [],
  groups: [],
  sorted: '',
  ...extra,
});

const render1 = (s: QuerySummary, onExpand = jest.fn()) =>
  render(<CollapsedSummary summary={s} everything="All spans" onExpand={onExpand} />);

describe('CollapsedSummary', () => {
  it('says what narrows the results as chips: a filter on one value is its field and the value', () => {
    render1(summary());
    const where = screen.getByTestId('pplBuilderSummaryWhere');
    expect(where).toHaveTextContent('Serviceflagd');
    expect(where.querySelector('strong')).toHaveTextContent('flagd');
    // Nothing is aggregated, so nothing follows the conditions.
    expect(screen.queryByTestId('pplBuilderSummaryShow')).not.toBeInTheDocument();
  });

  it('marks a quick filter with its bolt, and says all of them when nothing narrows', () => {
    const { rerender } = render1(summary({ chips: [{ kind: 'quick', text: 'Failed requests' }] }));
    expect(screen.getByTestId('pplBuilderSummaryWhere')).toHaveTextContent('Failed requests');
    expect(
      screen.getByTestId('pplBuilderSummaryWhere').querySelector('svg, [data-euiicon-type]')
    ).not.toBeNull();
    rerender(
      <CollapsedSummary
        summary={summary({ chips: [] })}
        everything="All spans"
        onExpand={jest.fn()}
      />
    );
    expect(screen.getByTestId('pplBuilderSummaryWhere')).toHaveTextContent('All spans');
  });

  it('follows the conditions with the aggregation, "by" its groups, and the sort', () => {
    render1(
      summary({
        metrics: ['p95 latency'],
        groups: ['Service'],
        sorted: 'sorted by p95 latency, highest first',
      })
    );
    const show = screen.getByTestId('pplBuilderSummaryShow');
    expect(show).toHaveTextContent('p95 latency');
    expect(show).toHaveTextContent('by');
    expect(show).toHaveTextContent('Service');
    expect(show).toHaveTextContent('sorted by p95 latency, highest first');
  });

  it('opens the builder when any part of it is clicked, not through a button', () => {
    const onExpand = jest.fn();
    render1(summary({ metrics: ['Count'] }), onExpand);
    fireEvent.click(screen.getByTestId('pplBuilderSummaryWhere'));
    fireEvent.click(screen.getByTestId('pplBuilderSummaryShow'));
    fireEvent.click(screen.getByTestId('pplBuilderCollapsed'));
    expect(onExpand).toHaveBeenCalledTimes(3);
    expect(screen.queryByRole('button', { name: /^Edit query$/ })).not.toBeInTheDocument();
  });

  it('opens from the keyboard too, and is described for assistive technology', () => {
    const onExpand = jest.fn();
    render1(summary(), onExpand);
    const box = screen.getByRole('button');
    expect(box).toHaveAttribute('aria-expanded', 'false');
    expect(box).toHaveAccessibleName('Edit query: Service = flagd. Spans');
    fireEvent.keyDown(box, { key: 'Enter' });
    fireEvent.keyDown(box, { key: ' ' });
    fireEvent.keyDown(box, { key: 'a' });
    expect(onExpand).toHaveBeenCalledTimes(2);
  });
});
