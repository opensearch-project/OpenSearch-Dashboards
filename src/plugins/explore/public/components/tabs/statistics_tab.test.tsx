/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { render, fireEvent, screen } from '@testing-library/react';
import { StatisticsTab } from './statistics_tab';
import { EXPLORE_ACTION_BAR_SLOT_ID } from './tabs';

const mockUseTabResults = jest.fn();
const mockUseFlavorId = jest.fn();
let mockQuery = 'source = t | stats count()';

jest.mock('react-redux', () => ({
  useSelector: (selector: (state: unknown) => unknown) => selector({ query: { query: mockQuery } }),
}));

jest.mock('../../helpers/use_flavor_id', () => ({
  useFlavorId: () => mockUseFlavorId(),
}));

jest.mock('./action_bar/action_bar', () => ({
  ActionBar: () => <div data-testid="mocked-action-bar" />,
}));

jest.mock('../../application/utils/hooks/use_tab_results', () => ({
  useTabResults: () => mockUseTabResults(),
}));

const createResults = (
  hits: Array<Record<string, any>> = [],
  fieldSchema: Array<{ name: string }> = []
) => ({
  hits: {
    hits: hits.map((source) => ({ _source: source })),
  },
  fieldSchema,
});

describe('StatisticsTab', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockUseTabResults.mockReturnValue({ results: null, status: undefined });
    mockUseFlavorId.mockReturnValue('logs');
    mockQuery = 'source = t | stats count()';
  });

  const renderWithSlot = (ui: React.ReactElement = <StatisticsTab />) => {
    return render(
      <div>
        <div id={EXPLORE_ACTION_BAR_SLOT_ID} />
        {ui}
      </div>
    );
  };

  it('renders the main container with correct class names', () => {
    const { container } = renderWithSlot();

    expect(container.querySelector('.explore-statistic-tab')).toBeInTheDocument();
    expect(container.querySelector('.tab-container')).toBeInTheDocument();
    expect(container.querySelector('.exploreStatisticTable')).toBeInTheDocument();
  });

  it('renders ActionBar into the portal slot', () => {
    const { container } = renderWithSlot();

    const slot = container.querySelector(`#${EXPLORE_ACTION_BAR_SLOT_ID}`);
    expect(slot).toBeInTheDocument();
    expect(slot!.querySelector('[data-testid="mocked-action-bar"]')).toBeInTheDocument();
  });

  it('renders a partial-result warning callout when the result carries warnings', () => {
    mockUseTabResults.mockReturnValue({
      results: {
        ...createResults([{ field: 'value1' }], [{ name: 'field' }]),
        warnings: [
          {
            type: 'PARTIAL_RESULT',
            message: 'Results are partial: 1 of 2 shards did not return data.',
            detail: 'Rows from the shards that did not respond are missing.',
          },
        ],
      },
    });

    renderWithSlot();

    expect(screen.getByTestId('queryWarningsCallout')).toBeInTheDocument();
    expect(
      screen.getByText('Results are partial: 1 of 2 shards did not return data.')
    ).toBeInTheDocument();
  });

  it('renders no warning callout when the result has no warnings', () => {
    mockUseTabResults.mockReturnValue({
      results: createResults([{ field: 'value1' }], [{ name: 'field' }]),
    });

    renderWithSlot();

    expect(screen.queryByTestId('queryWarningsCallout')).not.toBeInTheDocument();
  });

  it('renders columns from fieldSchema and row data from hits', () => {
    mockUseTabResults.mockReturnValue({
      results: createResults(
        [
          { city: 'Seattle', temp: 55 },
          { city: 'Portland', temp: 50 },
        ],
        [{ name: 'city' }, { name: 'temp' }]
      ),
    });

    renderWithSlot();

    expect(screen.getByText('Seattle')).toBeInTheDocument();
    expect(screen.getByText('Portland')).toBeInTheDocument();
    expect(screen.getByText('55')).toBeInTheDocument();
    expect(screen.getByText('50')).toBeInTheDocument();
  });

  it('skips schema entries with falsy name', () => {
    mockUseTabResults.mockReturnValue({
      results: createResults([{ valid: 'data' }], [{ name: 'valid' }, { name: '' }]),
    });

    renderWithSlot();

    // 'valid' should appear as both column header and cell value
    expect(screen.getAllByText('valid').length).toBeGreaterThanOrEqual(1);
    // 'data' should appear as cell value, confirming the valid column rendered
    expect(screen.getByText('data')).toBeInTheDocument();
  });

  it('expands a row to show JSON details on click', () => {
    mockUseTabResults.mockReturnValue({
      results: createResults([{ field: 'value1' }], [{ name: 'field' }]),
    });

    renderWithSlot();

    fireEvent.click(screen.getByLabelText('Expand'));

    expect(screen.getByLabelText('Collapse')).toBeInTheDocument();
    expect(screen.getByText(/"field": "value1"/)).toBeInTheDocument();
  });

  it('collapses an expanded row on second click', () => {
    mockUseTabResults.mockReturnValue({
      results: createResults([{ field: 'value1' }], [{ name: 'field' }]),
    });

    renderWithSlot();

    fireEvent.click(screen.getByLabelText('Expand'));
    expect(screen.getByLabelText('Collapse')).toBeInTheDocument();
    expect(screen.queryByText(/"field": "value1"/)).toBeInTheDocument();

    fireEvent.click(screen.getByLabelText('Collapse'));
    expect(screen.getByLabelText('Expand')).toBeInTheDocument();
    expect(screen.queryByText(/"field": "value1"/)).not.toBeInTheDocument();
  });

  it('excludes the synthetic id field from expanded JSON', () => {
    mockUseTabResults.mockReturnValue({
      results: createResults([{ name: 'Alice', age: 30 }], [{ name: 'name' }, { name: 'age' }]),
    });

    renderWithSlot();

    fireEvent.click(screen.getByLabelText('Expand'));

    expect(screen.getByText(/"name": "Alice"/)).toBeInTheDocument();
    expect(screen.queryByText(/"id":/)).not.toBeInTheDocument();
  });

  it('toggles expansion when clicking a row', () => {
    mockUseTabResults.mockReturnValue({
      results: createResults([{ field: 'value1' }], [{ name: 'field' }]),
    });

    renderWithSlot();

    // Click the row itself (not the expand button)
    fireEvent.click(screen.getByText('value1'));

    expect(screen.getByLabelText('Collapse')).toBeInTheDocument();
    expect(screen.getByText(/"field": "value1"/)).toBeInTheDocument();

    // Click again to collapse
    fireEvent.click(screen.getByText('value1'));

    expect(screen.getByLabelText('Expand')).toBeInTheDocument();
    expect(screen.queryByText(/"field": "value1"/)).not.toBeInTheDocument();
  });

  it('supports multiple rows expanded simultaneously', () => {
    mockUseTabResults.mockReturnValue({
      results: createResults([{ field: 'value1' }, { field: 'value2' }], [{ name: 'field' }]),
    });

    renderWithSlot();

    const expandButtons = screen.getAllByLabelText('Expand');
    fireEvent.click(expandButtons[0]);
    fireEvent.click(screen.getAllByLabelText('Expand')[0]);

    expect(screen.getAllByLabelText('Collapse')).toHaveLength(2);
  });

  describe('on the Traces page', () => {
    const tracesResults = (rows: Array<Record<string, unknown>>, names: string[]) =>
      createResults(
        rows,
        names.map((name) => ({ name }))
      );
    // The text of each body row's cells, without the column title a narrow table repeats in them.
    const cellTexts = (container: HTMLElement) =>
      Array.from(container.querySelectorAll('tbody tr')).map((tr) =>
        Array.from(tr.querySelectorAll('.euiTableCellContent__text')).map((el) => el.textContent)
      );

    beforeEach(() => mockUseFlavorId.mockReturnValue('traces'));

    it('shows an aggregate of durationInNanos as a duration', () => {
      mockUseTabResults.mockReturnValue({
        results: tracesResults(
          [{ 'percentile(durationInNanos, 95)': 1_920_000_000, 'count()': 1_920_000_000 }],
          ['percentile(durationInNanos, 95)', 'count()']
        ),
      });
      renderWithSlot();
      expect(screen.getByText('1.92 s')).toBeInTheDocument();
      // A count is not a duration, whatever field it counts.
      expect(screen.getByText('1920000000')).toBeInTheDocument();
    });

    it('does not read a count or distinct count of a duration as a time', () => {
      mockUseTabResults.mockReturnValue({
        results: tracesResults(
          [{ 'count(durationInNanos)': 5000000, 'distinct_count(durationInNanos)': 7000000 }],
          ['count(durationInNanos)', 'distinct_count(durationInNanos)']
        ),
      });
      renderWithSlot();
      expect(screen.getByText('5000000')).toBeInTheDocument();
      expect(screen.getByText('7000000')).toBeInTheDocument();
    });

    it('shows a measure that a profile names in milliseconds, and a percentage', () => {
      mockUseTabResults.mockReturnValue({
        results: tracesResults(
          [{ p95_latency_ms: 258.75, error_rate_pct: 12.3456 }],
          ['p95_latency_ms', 'error_rate_pct']
        ),
      });
      renderWithSlot();
      expect(screen.getByText('258.75 ms')).toBeInTheDocument();
      expect(screen.getByText('12.35%')).toBeInTheDocument();
    });

    it('falls back to the raw text for an empty, missing or non-numeric value', () => {
      mockUseTabResults.mockReturnValue({
        results: tracesResults(
          [
            { 'avg(durationInNanos)': null },
            { 'avg(durationInNanos)': '' },
            { 'avg(durationInNanos)': 'n/a' },
            { 'avg(durationInNanos)': Infinity },
          ],
          ['avg(durationInNanos)']
        ),
      });
      const { container } = renderWithSlot();
      expect(container.textContent).toContain('n/a');
      // A value that is no finite number is shown as it came, never as a time.
      expect(container.textContent).toContain('Infinity');
      expect(container.textContent).not.toMatch(/NaN|undefined|Infinity (ns|ms|s)/);
    });

    it('names the columns the way a person does, and puts the group key first', () => {
      mockUseTabResults.mockReturnValue({
        results: tracesResults(
          [{ 'count()': 3, 'resource.attributes.service.name': 'cart' }],
          ['count()', 'resource.attributes.service.name']
        ),
      });
      const { container } = renderWithSlot();
      const headers = Array.from(container.querySelectorAll('th')).map((th) => th.textContent);
      expect(headers.slice(0, 2)).toEqual(['Service', 'count()']);
    });

    it('puts the biggest first measure on top, and keeps the order a query sorts itself', () => {
      const rows = [
        { service: 'a', 'count()': 1 },
        { service: 'b', 'count()': 9 },
        { service: 'c', 'count()': 5 },
      ];
      mockUseTabResults.mockReturnValue({ results: tracesResults(rows, ['service', 'count()']) });
      const { container, unmount } = renderWithSlot();
      expect(cellTexts(container).map((row) => row[0])).toEqual(['b', 'c', 'a']);
      unmount();

      mockQuery = 'source = t | stats count() by service | sort service';
      const sorted = renderWithSlot();
      expect(cellTexts(sorted.container).map((row) => row[0])).toEqual(['a', 'b', 'c']);
    });

    it('leaves a Logs page statistics table as it was', () => {
      mockUseFlavorId.mockReturnValue('logs');
      mockUseTabResults.mockReturnValue({
        results: tracesResults(
          [{ 'avg(durationInNanos)': 1_920_000_000, 'resource.attributes.service.name': 'cart' }],
          ['avg(durationInNanos)', 'resource.attributes.service.name']
        ),
      });
      const { container } = renderWithSlot();
      expect(screen.queryByText('1.92 s')).not.toBeInTheDocument();
      const headers = Array.from(container.querySelectorAll('th')).map((th) => th.textContent);
      expect(headers.slice(0, 2)).toEqual([
        'avg(durationInNanos)',
        'resource.attributes.service.name',
      ]);
    });
  });

  // A streamed aggregation replaces its row's values while it runs, so an expanded row must show
  // the values on screen, not the ones it had when it was expanded.
  it('shows the current values in an expanded row after they change', () => {
    const tab = (renderKey: number) => (
      <div>
        <div id={EXPLORE_ACTION_BAR_SLOT_ID} />
        {/* A changed prop re-renders the memoised tab, as a new snapshot does through its hook. */}
        <StatisticsTab {...({ renderKey } as {})} />
      </div>
    );
    mockUseTabResults.mockReturnValue({
      results: createResults([{ sum: 938641603 }], [{ name: 'sum' }]),
    });
    const { rerender } = render(tab(1));
    fireEvent.click(screen.getByLabelText('Expand'));
    expect(screen.getByText(/"sum": 938641603/)).toBeInTheDocument();

    mockUseTabResults.mockReturnValue({
      results: createResults([{ sum: 2252427317 }], [{ name: 'sum' }]),
    });
    rerender(tab(2));

    expect(screen.getByText(/"sum": 2252427317/)).toBeInTheDocument();
    expect(screen.queryByText(/"sum": 938641603/)).not.toBeInTheDocument();
  });
});
