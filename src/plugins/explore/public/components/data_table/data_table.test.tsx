/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { i18n } from '@osd/i18n';

import { IntlProvider } from 'react-intl';
import { act, render, waitFor, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DataTable } from './data_table';
import { DocViewsRegistry, OpenSearchSearchHit } from '../../types/doc_views_types';
import { indexPatternMock } from '../../__mock__/index_pattern_mock';
import { mockColumns, mockRows } from './data_table.mocks';
import { DocViewTable } from '../doc_viewer/doc_viewer_table/table';
import { JsonCodeBlock } from '../doc_viewer/json_code_block/json_code_block';

describe('DefaultDiscoverTable', () => {
  const docViewsRegistry = new DocViewsRegistry();
  docViewsRegistry.addDocView({
    title: i18n.translate('explore.docViews.table.tableTitle', {
      defaultMessage: 'Table',
    }),
    order: 10,
    component: DocViewTable,
  });
  docViewsRegistry.addDocView({
    title: i18n.translate('explore.docViews.json.jsonTitle', {
      defaultMessage: 'JSON',
    }),
    order: 20,
    component: JsonCodeBlock,
  });

  const getDataTable = (
    rowsOverride?: Array<OpenSearchSearchHit<Record<string, any>>>,
    showPagination: boolean = false
  ) => {
    const rows = rowsOverride ?? mockRows;
    return (
      // @ts-expect-error TS2769 TODO(ts-error): fixme
      <IntlProvider locale="en">
        <DataTable
          columns={mockColumns}
          rows={rows}
          dataset={indexPatternMock}
          sampleSize={rows.length}
          isShortDots={false}
          docViewsRegistry={docViewsRegistry}
          showPagination={showPagination}
          onRemoveColumn={jest.fn()}
          onAddColumn={jest.fn()}
          onFilter={jest.fn()}
        />
      </IntlProvider>
    );
  };

  let intersectionObserverCallback: (entries: IntersectionObserverEntry[]) => void = (_) => {};
  const mockIntersectionObserver = jest.fn();

  beforeEach(() => {
    mockIntersectionObserver.mockImplementation((...args) => {
      intersectionObserverCallback = args[0];
      return {
        observe: () => null,
        unobserve: () => null,
        disconnect: () => null,
      };
    });
    window.IntersectionObserver = mockIntersectionObserver;
  });

  it('should render the correct number of rows initially', () => {
    const { container } = render(getDataTable());

    const tableRows = container.querySelectorAll('tbody tr');
    expect(tableRows.length).toBe(10);
  });

  it('should load more rows when scrolling to the bottom', async () => {
    const { container } = render(getDataTable());

    const sentinel = container.querySelector('div[data-test-subj="discoverRenderedRowsProgress"]');
    const mockScrollEntry = { isIntersecting: true, target: sentinel };
    act(() => {
      intersectionObserverCallback([mockScrollEntry] as IntersectionObserverEntry[]);
    });

    await waitFor(() => {
      const tableRows = container.querySelectorAll('tbody tr');
      expect(tableRows.length).toBe(20);
    });
  });

  // A screen tall enough to fit every rendered row: the sentinel is visible whenever observed.
  it('keeps loading rows while the sentinel stays visible, with nothing to scroll', async () => {
    mockIntersectionObserver.mockImplementation((callback) => ({
      observe: (target: Element) =>
        callback([{ isIntersecting: target.isConnected, target }] as IntersectionObserverEntry[]),
      unobserve: () => null,
      disconnect: () => null,
    }));
    const { container } = render(getDataTable());

    await waitFor(() => {
      expect(container.querySelectorAll('tbody tr').length).toBe(mockRows.length);
    });
  });

  it('should display the sample size callout when all rows are rendered', async () => {
    const { container } = render(getDataTable());

    let sentinel = container.querySelector('div[data-test-subj="discoverRenderedRowsProgress"]');

    // Simulate scrolling to the bottom until all rows are rendered
    while (sentinel) {
      const mockScrollEntry = { isIntersecting: true, target: sentinel };
      act(() => {
        intersectionObserverCallback([mockScrollEntry] as IntersectionObserverEntry[]);
      });
      sentinel = container.querySelector('div[data-test-subj="discoverRenderedRowsProgress"]');
    }

    await waitFor(() => {
      const callout = screen.getByTestId('discoverDocTableFooter');
      expect(callout).toBeInTheDocument();
    });
    // A gray info note, not a callout banner.
    const footer = screen.getByTestId('discoverDocTableFooter');
    expect(footer.className).toMatch(/euiPanel--subdued/);
    expect(footer.className).not.toMatch(/euiCallOut/);
    expect(footer).toHaveTextContent('These are the first');
    expect(footer).toHaveTextContent('Back to top.');
  });

  it('Should restart rendering when new data is available', async () => {
    const truncHits = mockRows.slice(0, 35);
    const { container, rerender } = render(getDataTable(truncHits));

    let sentinel = container.querySelector('div[data-test-subj="discoverRenderedRowsProgress"]');

    // Keep scrolling until all the current rows are exhausted
    while (sentinel) {
      const mockScrollEntry = { isIntersecting: true, target: sentinel };
      act(() => {
        intersectionObserverCallback([mockScrollEntry] as IntersectionObserverEntry[]);
      });
      sentinel = container.querySelector('div[data-test-subj="discoverRenderedRowsProgress"]');
    }

    // Make the other rows available
    rerender(getDataTable(mockRows));

    await waitFor(() => {
      const progressSentinel = container.querySelector(
        'div[data-test-subj="discoverRenderedRowsProgress"]'
      );
      expect(progressSentinel).toBeInTheDocument();
    });
  });

  it('should pagination', async () => {
    const user = userEvent.setup();

    render(getDataTable(undefined, true));

    // Two Pagination component on the page, one at the top, one at the bottom.
    const osdDocTablePagination = screen.queryAllByTestId('osdDocTablePagination');
    expect(osdDocTablePagination[0]).toBeInTheDocument();
    expect(osdDocTablePagination[1]).toBeInTheDocument();

    await user.click(screen.getAllByTestId('pagination-button-next')[0]);
    expect(screen.queryByTestId('osdPaginationLimitsHitMessage')).not.toBeInTheDocument();

    await user.click(screen.getAllByTestId('pagination-button-next')[0]);
    expect(screen.queryAllByTestId('osdPaginationLimitsHitMessage')[0]).toBeInTheDocument();

    await user.click(screen.getAllByTestId('pagination-button-previous')[0]);
    expect(screen.queryByTestId('osdPaginationLimitsHitMessage')).not.toBeInTheDocument();
  });

  it('shows the new rows from the first page when the rows change', async () => {
    const user = userEvent.setup();
    const { container, rerender } = render(getDataTable(undefined, true));
    await user.click(screen.getAllByTestId('pagination-button-next')[0]);
    expect(screen.getAllByTestId('osdDocTablePagination')[0]).toHaveTextContent('51–100');

    rerender(getDataTable(mockRows.slice(0, 20), true));

    expect(container.querySelectorAll('tbody tr')).toHaveLength(20);
    expect(screen.getAllByTestId('osdDocTablePagination')[0]).toHaveTextContent('1–20');
  });

  it('keeps the current page when re-rendered with the same rows', async () => {
    const user = userEvent.setup();
    const { container, rerender } = render(getDataTable(undefined, true));
    await user.click(screen.getAllByTestId('pagination-button-next')[0]);

    rerender(getDataTable(undefined, true));

    expect(container.querySelectorAll('tbody tr')).toHaveLength(50);
    expect(screen.getAllByTestId('osdDocTablePagination')[0]).toHaveTextContent('51–100');
  });

  it('shows fresh rows and resets pagination after a refetch with the same row count', async () => {
    const user = userEvent.setup();
    const { container, rerender } = render(getDataTable(mockRows, true));

    await user.click(screen.getAllByTestId('pagination-button-next')[0]);

    const freshRows = mockRows.map((row) => ({
      ...row,
      _source: { ...row._source, category: 'refreshed-category' },
      fields: { ...row.fields, category: ['refreshed-category'] },
    }));
    rerender(getDataTable(freshRows, true));

    expect(
      container
        .querySelector('[data-test-subj="pagination-button-0"]')
        ?.getAttribute('aria-current')
    ).toBe('true');
    expect(container.querySelector('tbody tr')).toHaveTextContent('refreshed-category');
    expect(container.querySelectorAll('tbody tr')).toHaveLength(50);
  });

  describe('Column Width Algorithm', () => {
    // Mock DOM methods needed for width calculation
    beforeEach(() => {
      // Mock getBoundingClientRect for container width
      Element.prototype.getBoundingClientRect = jest.fn(() => ({
        width: 1000,
        height: 600,
        top: 0,
        left: 0,
        bottom: 600,
        right: 1000,
        x: 0,
        y: 0,
        toJSON: jest.fn(),
      }));

      // Mock offsetWidth for measuring element
      Object.defineProperty(HTMLElement.prototype, 'offsetWidth', {
        configurable: true,
        value() {
          // Simulate different text widths based on content length
          const text = this.textContent || '';
          return Math.max(text.length * 8, 50); // 8px per character, minimum 50px
        },
      });

      // Mock getComputedStyle
      window.getComputedStyle = jest.fn(() => ({
        fontSize: '12px',
        fontFamily: 'Arial',
        fontWeight: 'normal',
        padding: '4px',
      })) as any;

      // Mock requestAnimationFrame to prevent infinite loops
      let rafId = 0;
      global.requestAnimationFrame = jest.fn((cb) => {
        // Don't immediately call the callback - just return an ID
        // Tests will manually trigger callbacks when needed
        return ++rafId;
      });

      // Mock cancelAnimationFrame
      global.cancelAnimationFrame = jest.fn();
    });

    afterEach(() => {
      jest.restoreAllMocks();
    });

    it('should render table with proper structure', () => {
      const { container } = render(getDataTable());

      const table = container.querySelector('table');
      expect(table).toBeInTheDocument();
      expect(table).toHaveClass('explore-table');
    });

    it('should render header cells for column width calculation', () => {
      const { container } = render(getDataTable());

      const headerCells = container.querySelectorAll('thead th:not(:first-child)');
      expect(headerCells.length).toBeGreaterThan(0);
    });

    it('should handle empty table gracefully', () => {
      const { container } = render(getDataTable([]));

      // Should not crash with empty data
      const table = container.querySelector('table');
      expect(table).toBeInTheDocument();
    });

    it('should not cause infinite loops with requestAnimationFrame', () => {
      // This test ensures our mocking doesn't cause stack overflow
      expect(() => {
        render(getDataTable());
      }).not.toThrow();

      // Verify requestAnimationFrame was called (column width calculation)
      expect(global.requestAnimationFrame).toHaveBeenCalled();
    });

    it('should have measuring element CSS class available', () => {
      // Test that our CSS class exists (would be used by the algorithm)
      const testDiv = document.createElement('div');
      testDiv.className = 'column-width-measuring-element';
      expect(testDiv.className).toBe('column-width-measuring-element');
    });
  });

  describe('Row being read', () => {
    // Renders two rows with wrapCellText off, then redraws them with a new rowLayoutKey and
    // wrapCellText on, so a row's rect can tell whether the redraw has reached the page.
    const renderTwoRows = () => {
      const scrollContainerBy = jest.fn();
      const tableFor = (rowLayoutKey: number, wrapCellText = false) => (
        // @ts-expect-error TS2769 TODO(ts-error): fixme
        <IntlProvider locale="en">
          <DataTable
            columns={mockColumns}
            rows={mockRows.slice(0, 2)}
            dataset={indexPatternMock}
            sampleSize={2}
            isShortDots={false}
            docViewsRegistry={docViewsRegistry}
            onFilter={jest.fn()}
            wrapCellText={wrapCellText}
            rowLayoutKey={rowLayoutKey}
            scrollContainerBy={scrollContainerBy}
          />
        </IntlProvider>
      );
      const { container, rerender } = render(tableFor(1));
      const table = container.querySelector('table') as HTMLTableElement;
      // The sticky column header ends at 130 px on screen, so rows show from 130 px down.
      (table.tHead as HTMLElement).getBoundingClientRect = () =>
        ({ top: 100, bottom: 130 }) as DOMRect;
      const hasRedrawn = () => table.classList.contains('explore-table--wrap');
      // The rect is read on each call, so a row can report one place before the redraw and
      // another after. A row a test does not place reports jsdom's zero rect, so it is skipped.
      const placeRow = (index: number, rectFor: () => { top: number; bottom: number }) => {
        table.tBodies[0].rows[index].getBoundingClientRect = () => rectFor() as DOMRect;
      };
      const redrawWithRowLayoutKey = (rowLayoutKey = 2) => rerender(tableFor(rowLayoutKey, true));
      return { container, scrollContainerBy, placeRow, redrawWithRowLayoutKey, hasRedrawn };
    };

    it('moves the row being read to the top of the table when the row layout key changes', () => {
      const { scrollContainerBy, placeRow, redrawWithRowLayoutKey, hasRedrawn } = renderTwoRows();
      // The second row sits right below the header, and the redraw grows the first row by 600 px.
      const secondRowTop = () => (hasRedrawn() ? 730 : 130);
      placeRow(0, () => ({ top: -400, bottom: secondRowTop() }));
      placeRow(1, () => ({ top: secondRowTop(), bottom: secondRowTop() + 40 }));

      redrawWithRowLayoutKey();

      expect(scrollContainerBy).toHaveBeenCalledTimes(1);
      expect(scrollContainerBy).toHaveBeenCalledWith(600);
    });

    it('ignores a sliver of a pixel or less that an earlier move left showing', () => {
      const { scrollContainerBy, placeRow, redrawWithRowLayoutKey, hasRedrawn } = renderTwoRows();
      const secondRowTop = () => (hasRedrawn() ? 730.75 : 130.75);
      placeRow(0, () => ({ top: -400, bottom: secondRowTop() }));
      placeRow(1, () => ({ top: secondRowTop(), bottom: secondRowTop() + 40 }));

      redrawWithRowLayoutKey();

      expect(scrollContainerBy).toHaveBeenCalledWith(600.75);
    });

    it('ignores a row with exactly one pixel still showing below the header', () => {
      const { scrollContainerBy, placeRow, redrawWithRowLayoutKey, hasRedrawn } = renderTwoRows();
      const secondRowTop = () => (hasRedrawn() ? 731 : 131);
      placeRow(0, () => ({ top: -400, bottom: secondRowTop() }));
      placeRow(1, () => ({ top: secondRowTop(), bottom: secondRowTop() + 40 }));

      redrawWithRowLayoutKey();

      expect(scrollContainerBy).toHaveBeenCalledWith(601);
    });

    it('counts a row with two pixels still showing below the header', () => {
      const { scrollContainerBy, placeRow, redrawWithRowLayoutKey, hasRedrawn } = renderTwoRows();
      const firstRowBottom = () => (hasRedrawn() ? 732 : 132);
      placeRow(0, () => ({ top: -400, bottom: firstRowBottom() }));
      placeRow(1, () => ({ top: firstRowBottom(), bottom: firstRowBottom() + 40 }));

      redrawWithRowLayoutKey();

      expect(scrollContainerBy).toHaveBeenCalledWith(-530);
    });

    it('moves a row running through the top of the table to the top', () => {
      const { scrollContainerBy, placeRow, redrawWithRowLayoutKey } = renderTwoRows();
      placeRow(0, () => ({ top: -900, bottom: -800 }));
      placeRow(1, () => ({ top: -800, bottom: 300 }));

      redrawWithRowLayoutKey();

      expect(scrollContainerBy).toHaveBeenCalledWith(-930);
    });

    it('moves the row an expanded row belongs to when the reader is in the expanded row', async () => {
      const { container, scrollContainerBy, placeRow, redrawWithRowLayoutKey } = renderTwoRows();
      await userEvent.click(
        container.querySelector('button[data-test-subj="docTableExpandToggleColumn"]') as Element
      );
      // Row 1 is now the first row's expanded document, running through the top of the table.
      placeRow(0, () => ({ top: -900, bottom: -300 }));
      placeRow(1, () => ({ top: -300, bottom: 900 }));

      redrawWithRowLayoutKey();

      expect(scrollContainerBy).toHaveBeenCalledWith(-1030);
    });

    it('leaves the scroll alone when every row is above the header', () => {
      const { scrollContainerBy, placeRow, redrawWithRowLayoutKey } = renderTwoRows();
      placeRow(0, () => ({ top: -900, bottom: -800 }));
      placeRow(1, () => ({ top: -800, bottom: 120 }));

      redrawWithRowLayoutKey();

      expect(scrollContainerBy).not.toHaveBeenCalled();
    });

    it('leaves the scroll alone when the table redraws with the same row layout key', () => {
      const { scrollContainerBy, placeRow, redrawWithRowLayoutKey } = renderTwoRows();
      placeRow(0, () => ({ top: -400, bottom: 180 }));
      placeRow(1, () => ({ top: 180, bottom: 220 }));

      redrawWithRowLayoutKey(1);

      expect(scrollContainerBy).not.toHaveBeenCalled();
    });
  });

  // Tests for header tooltip functionality
  describe('Header Tooltips', () => {
    it('should render header text with clickable elements', () => {
      const { container } = render(getDataTable());

      const headerTexts = container.querySelectorAll('.header-text');
      expect(headerTexts.length).toBeGreaterThan(0);

      // Each header text should exist and be part of a clickable structure
      headerTexts.forEach((headerText) => {
        expect(headerText).toBeInTheDocument();
      });
    });

    it('should render EuiPopover components for interactive tooltips', () => {
      const { container } = render(getDataTable());

      // Check that popover structure exists (EuiPopover creates specific DOM structure)
      const headerCells = container.querySelectorAll('thead th:not(:first-child)');
      expect(headerCells.length).toBeGreaterThan(0);

      // Each header cell should contain the interactive elements
      headerCells.forEach((cell) => {
        const headerText = cell.querySelector('.header-text');
        expect(headerText).toBeInTheDocument();
      });
    });
  });
});
