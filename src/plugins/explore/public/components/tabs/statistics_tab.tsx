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
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { EXPLORE_ACTION_BAR_SLOT_ID } from './tabs';
import { ActionBar } from './action_bar/action_bar';
import { useTabResults } from '../../application/utils/hooks/use_tab_results';
import { QueryWarningsCallout } from '../data_table/query_warnings_callout';
import { RunningResultCallout } from '../streaming/running_result_callout';
import { useFlavorId } from '../../helpers/use_flavor_id';
import { ExploreFlavor } from '../../../common';
import { formatSpanDuration } from '../../application/pages/traces/trace_details/public/utils/helper_functions';

const STATISTICS_PAGE_SIZE = 100;

// A span's duration is stored in nanoseconds, and so is any aggregate of it
// (`avg(durationInNanos)`, `percentile(durationInNanos, 95)`).
const isDurationNanosColumn = (name: string) => name.includes('durationInNanos');

const renderDuration = (value: unknown) => {
  const nanos = typeof value === 'number' ? value : Number(value);
  return value === null || value === undefined || value === '' || !Number.isFinite(nanos) ? (
    <>{String(value ?? '')}</>
  ) : (
    <span title={`${nanos.toLocaleString()} ns`}>{formatSpanDuration(nanos)}</span>
  );
};

export const StatisticsTab = React.memo(() => {
  // Ids only: the details are rendered from the current row, whose values a streamed query updates.
  const [expandedIds, setExpandedIds] = useState<ReadonlySet<string>>(() => new Set());
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  const [pageIndex, setPageIndex] = useState(0);
  const { results } = useTabResults();
  const isTracesFlavor = useFlavorId() === ExploreFlavor.Traces;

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

      for (const { name } of schema) {
        if (name) {
          cols.push({
            name,
            field: name,
            truncateText: true,
            ...(isTracesFlavor && isDurationNanosColumn(name) ? { render: renderDuration } : {}),
          });
        }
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
      return transformedData;
    }
    return [];
  }, [results]);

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
      <QueryWarningsCallout warnings={results?.warnings ?? []} />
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
