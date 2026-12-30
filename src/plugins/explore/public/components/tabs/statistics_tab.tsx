/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  CriteriaWithPagination,
  EuiBasicTable,
  EuiBasicTableColumn,
  EuiButtonIcon,
  EuiCodeBlock,
  RIGHT_ALIGNMENT,
} from '@elastic/eui';
import { createPortal } from 'react-dom';
import { useSelector } from 'react-redux';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { EXPLORE_ACTION_BAR_SLOT_ID } from './tabs';
import { ActionBar } from './action_bar/action_bar';
import { RootState } from '../../application/utils/state_management/store';
import { useTabResults } from '../../application/utils/hooks/use_tab_results';
import { QueryWarningsCallout } from '../data_table/query_warnings_callout';
import { RunningResultCallout } from '../streaming/running_result_callout';
import { useFlavorId } from '../../helpers/use_flavor_id';
import { ExploreFlavor } from '../../../common';
import { formatSpanDuration } from '../../application/pages/traces/trace_details/public/utils/helper_functions';
import {
  ColumnUnit,
  columnHeader,
  columnUnit,
  numberOf,
  orderColumns,
  queryHasSort,
  rankRows,
} from './trace_statistics';

const STATISTICS_PAGE_SIZE = 100;

const renderTraceValue = (unit: ColumnUnit) => (value: unknown) => {
  const number = numberOf(value);
  if (number === undefined) return <>{String(value ?? '')}</>;
  if (unit === 'percent') {
    return <span title={String(number)}>{`${Number(number.toFixed(2)).toLocaleString()}%`}</span>;
  }
  const nanos = unit === 'ms' ? number * 1e6 : number;
  const raw = unit === 'ms' ? `${number.toLocaleString()} ms` : `${number.toLocaleString()} ns`;
  return <span title={raw}>{formatSpanDuration(nanos)}</span>;
};

export const StatisticsTab = React.memo(() => {
  // Ids only: the details are rendered from the current row, whose values a streamed query updates.
  const [expandedIds, setExpandedIds] = useState<ReadonlySet<string>>(() => new Set());
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  const [pageIndex, setPageIndex] = useState(0);
  const { results } = useTabResults();
  const isTracesFlavor = useFlavorId() === ExploreFlavor.Traces;
  const queryText = useSelector((state: RootState) => state.query.query);

  useEffect(() => {
    setSlot(document.getElementById(EXPLORE_ACTION_BAR_SLOT_ID));
  }, []);

  const onTableChange = useCallback(({ page }: CriteriaWithPagination<Record<string, any>>) => {
    const { index } = page;
    setPageIndex(index);
  }, []);

  const toggleDetails = useCallback((item: { id: string }) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(item.id)) {
        next.delete(item.id);
      } else {
        next.add(item.id);
      }
      return next;
    });
  }, []);

  const columns = useMemo(() => {
    const cols: Array<EuiBasicTableColumn<Record<string, any>>> = [];
    if (results) {
      const schema = results.fieldSchema || [];

      const names = schema.map(({ name }) => name).filter(Boolean) as string[];
      // On the Traces page the stats are a trace view: group key first, plain names, durations
      // as durations.
      for (const name of isTracesFlavor ? orderColumns(names) : names) {
        const unit = isTracesFlavor ? columnUnit(name) : undefined;
        cols.push({
          name: isTracesFlavor ? columnHeader(name) : name,
          field: name,
          truncateText: true,
          ...(unit ? { render: renderTraceValue(unit) } : {}),
        });
      }
      cols.push({
        align: RIGHT_ALIGNMENT,
        width: '40px',
        isExpander: true,
        render: (item: any) => (
          <EuiButtonIcon
            onClick={(e: React.MouseEvent) => {
              e.stopPropagation();
              toggleDetails(item);
            }}
            aria-label={expandedIds.has(item.id) ? 'Collapse' : 'Expand'}
            iconType={expandedIds.has(item.id) ? 'arrowUp' : 'arrowDown'}
          />
        ),
      });
    }
    return cols;
  }, [expandedIds, isTracesFlavor, results, toggleDetails]);

  const rows = useMemo(() => {
    if (results) {
      const hits = results.hits?.hits || [];
      const schema = results.fieldSchema || [];

      const transformedData = hits.map((row, i) => {
        const transformedRow: Record<string, any> = {};
        transformedRow.id = i;
        for (const { name } of schema) {
          const source = row._source as Record<string, any>;
          if (name) {
            transformedRow[name] = source[name];
          }
        }
        return transformedRow;
      });
      // The worst offender first, unless the query orders its own rows.
      return isTracesFlavor
        ? rankRows(
            transformedData,
            orderColumns(schema.map(({ name }) => name).filter(Boolean) as string[]),
            queryHasSort(queryText)
          )
        : transformedData;
    }
    return [];
  }, [results, isTracesFlavor, queryText]);

  const itemIdToExpandedRowMap = useMemo(() => {
    const map: Record<string, JSX.Element> = {};
    for (const { id, ...rest } of rows) {
      if (expandedIds.has(id)) {
        map[id] = <EuiCodeBlock language="json">{JSON.stringify(rest, undefined, 2)}</EuiCodeBlock>;
      }
    }
    return map;
  }, [expandedIds, rows]);

  const pagination = useMemo(
    () => ({
      pageIndex,
      pageSize: STATISTICS_PAGE_SIZE,
      totalItemCount: rows.length,
      hidePerPageOptions: true,
    }),
    [pageIndex, rows.length]
  );

  const pageOfItems = useMemo(
    () =>
      rows.slice(
        pageIndex * STATISTICS_PAGE_SIZE,
        pageIndex * STATISTICS_PAGE_SIZE + STATISTICS_PAGE_SIZE
      ),
    [pageIndex, rows]
  );

  const getRowProps = useCallback(
    (item: { id: string }) => ({
      onClick: () => toggleDetails(item),
      style: { cursor: 'pointer' },
    }),
    [toggleDetails]
  );

  return (
    <div className="explore-statistic-tab tab-container">
      {slot && createPortal(<ActionBar />, slot)}
      {/* Traces show a small icon on the count line instead of this banner. */}
      {!isTracesFlavor && <QueryWarningsCallout warnings={results?.warnings ?? []} />}
      <RunningResultCallout />
      <EuiBasicTable
        className="exploreStatisticTable"
        items={pageOfItems}
        itemId="id"
        columns={columns}
        itemIdToExpandedRowMap={itemIdToExpandedRowMap}
        isExpandable={true}
        tableLayout="auto"
        cellProps={{ style: { whiteSpace: 'nowrap', maxWidth: '200px' } }}
        pagination={pagination}
        onChange={onTableChange}
        rowProps={getRowProps}
      />
    </div>
  );
});
