/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import './data_table.scss';

import React, { useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  EuiFlexGroup,
  EuiFlexItem,
  EuiIcon,
  EuiPanel,
  EuiProgress,
  EuiSmallButtonEmpty,
  EuiText,
} from '@elastic/eui';
import { FormattedMessage } from '@osd/i18n/react';
import { IndexPattern, DataView as Dataset } from 'src/plugins/data/public';
import { TableHeader } from './table_header/table_header';
import {
  DocViewFilterFn,
  DocViewsRegistry,
  OpenSearchSearchHit,
} from '../../types/doc_views_types';
import { TableRow } from './table_row/table_row';
import { EXPANDED_ROW_DETAILS_CELL_TEST_SUBJ } from './table_row/expanded_table_row/expanded_table_row';
import { LegacyDisplayedColumn } from '../../helpers/data_table_helper';
import { Pagination } from './pagination/pagination';
import { useIncrementalRender } from '../../helpers/use_incremental_render';
import { useOpenSearchDashboards } from '../../../../opensearch_dashboards_react/public';
import { ExploreServices } from '../../types';
import { toListTimePattern } from './list_time_format';

export interface DataTableProps {
  columns: LegacyDisplayedColumn[];
  hits?: number;
  rows: Array<OpenSearchSearchHit<Record<string, any>>>;
  dataset: IndexPattern | Dataset;
  sampleSize: number;
  isShortDots: boolean;
  showPagination?: boolean;
  docViewsRegistry: DocViewsRegistry;
  onRemoveColumn?: (column: string) => void;
  onAddColumn?: (column: string) => void;
  onFilter: DocViewFilterFn;
  onClose?: () => void;
  scrollToTop?: () => void;
  expandedTableHeader?: string;
  wrapCellText?: boolean;
  /**
   * A value whose change can resize every row, such as Show as JSON format. When it changes, the
   * row being read moves to the top of the table, under the column header, through
   * scrollContainerBy. It is compared by identity, so pass a memoised value. It is not a React
   * key, so no row remounts.
   */
  rowLayoutKey?: unknown;
  /** Scrolls the element the table scrolls in by this many pixels. */
  scrollContainerBy?: (pixels: number) => void;
}

// ToDo: These would need to be read from an upcoming config panel
const PAGINATED_PAGE_SIZE = 50;
const INFINITE_SCROLLED_PAGE_SIZE = 10;
// How far to queue unrendered rows ahead of time during infinite scrolling
const DESIRED_ROWS_LOOKAHEAD = 5 * INFINITE_SCROLLED_PAGE_SIZE;

// The row the reader is on, the first one still showing below the column header. A sliver of a
// pixel or less does not count, since moving a row to the top on an earlier change can leave one
// behind. An expanded row, the one ExpandedTableRow draws with its details cell, counts as the row
// it expands, so that row stays in view above its details.
const rowBeingRead = (thead: HTMLElement | null, tbody: HTMLElement | null) => {
  if (!thead || !tbody) return undefined;
  const cutoff = thead.getBoundingClientRect().bottom + 1;
  const row = Array.from(tbody.children).find(
    (candidate) => candidate.getBoundingClientRect().bottom > cutoff
  );
  const detailsCell = row?.querySelector(
    `:scope > [data-test-subj="${EXPANDED_ROW_DETAILS_CELL_TEST_SUBJ}"]`
  );
  return (detailsCell && row?.previousElementSibling) || row;
};

const DataTableUI = ({
  columns,
  hits,
  rows,
  dataset,
  sampleSize,
  isShortDots,
  docViewsRegistry,
  showPagination,
  onRemoveColumn,
  onAddColumn,
  onFilter,
  onClose,
  scrollToTop,
  expandedTableHeader,
  wrapCellText,
  rowLayoutKey,
  scrollContainerBy,
}: DataTableProps) => {
  const columnNames = columns.map((column) => column.name);
  const { services } = useOpenSearchDashboards<ExploreServices>();
  // The list shows the time field to the second (see list_time_format.ts);
  // computed once for the table rather than per row.
  const timeColumnPattern = useMemo(
    () => toListTimePattern(services?.uiSettings?.get('dateFormat')),
    [services?.uiSettings]
  );

  /* INFINITE_SCROLLED_PAGE_SIZE:
   * Infinitely scrolling, a page of 10 rows is shown and then 4 pages are lazy-loaded for a total of 5 pages.
   *   * The lazy-loading is mindful of the performance by monitoring the fps of the browser.
   *   * A sentinel element attached to the bottom of the table loads the next batch when scrolled into view.
   *
   * PAGINATED_PAGE_SIZE
   * Paginated, the view is broken into pages of 50 rows.
   *   * The displayed rows are derived from `rows` and the active page.
   */
  const { count: renderedRowCount, sentinelRef } = useIncrementalRender({
    total: rows.length,
    pageSize: INFINITE_SCROLLED_PAGE_SIZE,
    lookahead: DESIRED_ROWS_LOOKAHEAD,
    enabled: !showPagination,
  });

  // Page management when using a paginated table. The page is remembered together with the rows
  // it was chosen for, so new results start again from the first page.
  const [pageSelection, setPageSelection] = useState({ rows, page: 0 });
  const activePage = pageSelection.rows === rows ? pageSelection.page : 0;
  const pageCount = Math.ceil(rows.length / PAGINATED_PAGE_SIZE);
  const startRow = activePage * PAGINATED_PAGE_SIZE;
  const endRow = Math.min(rows.length, startRow + PAGINATED_PAGE_SIZE);
  const displayedRows = rows.slice(startRow, endRow);
  const goToPage = (pageNumber: number) => {
    setPageSelection({ rows, page: pageNumber });
  };

  // A new rowLayoutKey can change the height of every row, so the row being read is found before
  // the rows redraw and moved to the top of the table after, before the browser paints. It is
  // found during render, since that is the last point this component can still see the old layout.
  const theadRef = useRef<HTMLTableSectionElement>(null);
  const tbodyRef = useRef<HTMLTableSectionElement>(null);
  const previousRowLayoutKeyRef = useRef(rowLayoutKey);
  const rowToMoveToTopRef = useRef<Element>();
  if (previousRowLayoutKeyRef.current !== rowLayoutKey) {
    previousRowLayoutKeyRef.current = rowLayoutKey;
    rowToMoveToTopRef.current = rowBeingRead(theadRef.current, tbodyRef.current);
  }
  useLayoutEffect(() => {
    const row = rowToMoveToTopRef.current;
    rowToMoveToTopRef.current = undefined;
    if (!row?.isConnected || !theadRef.current) return;
    scrollContainerBy?.(
      row.getBoundingClientRect().top - theadRef.current.getBoundingClientRect().bottom
    );
  }, [rowLayoutKey, scrollContainerBy]);

  return (
    <div className="explore-table-container">
      {showPagination ? (
        <Pagination
          pageCount={pageCount}
          activePage={activePage}
          goToPage={goToPage}
          startItem={startRow + 1}
          endItem={endRow}
          totalItems={hits}
          sampleSize={sampleSize}
        />
      ) : null}
      <table
        data-test-subj="docTable"
        className={`explore-table table${wrapCellText ? ' explore-table--wrap' : ''}`}
      >
        <thead ref={theadRef}>
          <TableHeader displayedColumns={columns} onRemoveColumn={onRemoveColumn} />
        </thead>
        <tbody ref={tbodyRef}>
          {(showPagination ? displayedRows : rows.slice(0, renderedRowCount)).map(
            (row, index: number) => {
              return (
                <TableRow
                  key={row._id ?? `row-${index}`}
                  row={row}
                  index={index}
                  columns={columnNames}
                  dataset={dataset}
                  onAddColumn={onAddColumn}
                  onRemoveColumn={onRemoveColumn}
                  onFilter={onFilter}
                  onClose={onClose}
                  isShortDots={isShortDots}
                  docViewsRegistry={docViewsRegistry}
                  expandedTableHeader={expandedTableHeader}
                  wrapCellText={wrapCellText}
                  timeColumnPattern={timeColumnPattern}
                />
              );
            }
          )}
        </tbody>
      </table>
      {!showPagination && renderedRowCount < rows.length && (
        <div ref={sentinelRef}>
          <EuiProgress
            size="xs"
            color="accent"
            data-test-subj="discoverRenderedRowsProgress"
            style={{
              // Add a little margin if we aren't rendering the truncation callout below, to make
              // the progress bar render better when it's not present
              marginBottom: rows.length !== sampleSize ? '5px' : '0',
            }}
          />
        </div>
      )}
      {!showPagination && rows.length === sampleSize && (
        // A quiet gray info note at the end of the results, not a blue callout
        // banner: it tells the user how many rows are loaded, it isn't an alert.
        <EuiPanel
          color="subdued"
          hasBorder={false}
          hasShadow={false}
          paddingSize="s"
          borderRadius="m"
          className="exploreTable__footer"
          data-test-subj="discoverDocTableFooter"
        >
          <EuiFlexGroup gutterSize="s" alignItems="center" responsive={false} wrap>
            <EuiFlexItem grow={false}>
              <EuiIcon type="iInCircle" color="subdued" aria-hidden="true" />
            </EuiFlexItem>
            <EuiFlexItem grow={false}>
              <EuiText size="s" color="subdued">
                <FormattedMessage
                  id="explore.howToSeeOtherMatchingDocumentsDescription"
                  defaultMessage="These are the first {sampleSize} documents matching
              your search, refine your search to see others."
                  values={{ sampleSize }}
                />
              </EuiText>
            </EuiFlexItem>
            <EuiFlexItem grow={false}>
              <EuiSmallButtonEmpty onClick={scrollToTop} flush="left">
                <FormattedMessage id="explore.backToTopLinkText" defaultMessage="Back to top." />
              </EuiSmallButtonEmpty>
            </EuiFlexItem>
          </EuiFlexGroup>
        </EuiPanel>
      )}
      {showPagination ? (
        <Pagination
          pageCount={pageCount}
          activePage={activePage}
          goToPage={goToPage}
          startItem={startRow + 1}
          endItem={endRow}
          totalItems={hits}
          sampleSize={sampleSize}
        />
      ) : null}
    </div>
  );
};

export const DataTable = React.memo(DataTableUI);
