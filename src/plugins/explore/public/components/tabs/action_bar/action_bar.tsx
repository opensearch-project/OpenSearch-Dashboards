/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */
import { memo, useMemo } from 'react';
import { useObservable } from 'react-use';
import { of } from 'rxjs';
import { useSelector as useReduxSelector } from 'react-redux';
import { DiscoverResultsActionBar } from './results_action_bar/results_action_bar';
import { useStreamingStatus } from '../../streaming/use_streaming_status';
import { ExploreServices } from '../../../types';
import { useOpenSearchDashboards } from '../../../../../opensearch_dashboards_react/public';
import { useSelector } from '../../../application/legacy/discover/application/utils/state_management';
import {
  selectSavedSearch,
  selectActiveTabId,
} from '../../../application/utils/state_management/selectors';
import { useDatasetContext } from '../../../application/context';
import {
  ExploreFlavor,
  EXPLORE_LOGS_TAB_ID,
  EXPLORE_VISUALIZATION_TAB_ID,
} from '../../../../common';
import { useTabResults } from '../../../application/utils/hooks/use_tab_results';
import { useHistogramResults } from '../../../application/utils/hooks/use_histogram_results';
import { useBucketCountResults } from '../../../application/utils/hooks/use_bucket_count_results';
import { RootState } from '../../../application/utils/state_management/store';
import { defaultPrepareQueryString } from '../../../application/utils/state_management/actions/query_actions';
import { getPatternsDefaultMode } from '../../../application/utils/languages/ppl/aggregation_commands';
import {
  queryEndsWithHead,
  queryIsBucketCountable,
} from '../../../application/utils/state_management/actions/utils';

interface ActionBarProps {
  filteredRowsCount?: number;
}

/**
 * Logs tab component for displaying log entries
 * Uses legacy components from discover and handles all content states
 */
const ActionBarComponent = ({ filteredRowsCount }: ActionBarProps = {}) => {
  const { services } = useOpenSearchDashboards<ExploreServices>();
  const { dataset } = useDatasetContext();
  const { results } = useTabResults();
  const { results: histogramResults } = useHistogramResults();
  const { bucketCount } = useBucketCountResults();
  const query = useReduxSelector((state: RootState) => state.query);
  const activeTabId = useReduxSelector(selectActiveTabId);
  const { core, inspector, inspectorAdapters, slotRegistry } = services;
  const savedSearch = useSelector(selectSavedSearch);

  const sortedSlotItems$ = useMemo(() => {
    return slotRegistry?.getSortedItems$('resultsActionBar') ?? of([]);
  }, [slotRegistry]);
  const slotItems = useObservable(sortedSlotItems$, []);

  const compatibleSlotItems = useMemo(() => {
    const context = { dataSourceEngineType: dataset?.dataSourceRef?.type };
    return slotItems.filter((item) => !item.isCompatible || item.isCompatible(context));
  }, [slotItems, dataset?.dataSourceRef?.type]);

  const openInspector = () => {
    if (inspector) {
      inspector.open(inspectorAdapters, {
        title: savedSearch,
      });
    }
  };

  const rows = results?.hits?.hits || [];
  // For aggregation queries (stats/top/rare), use the bucket count from the dedicated count query
  // and show the histogram document total separately.
  // For head queries, hide the denominator entirely.
  const queryString = query.language === 'PPL' ? defaultPrepareQueryString(query) : '';
  const originalQueryString = typeof query.query === 'string' ? query.query : '';
  const hasHead = query.language === 'PPL' && queryEndsWithHead(queryString);
  // Only queries whose rendered rows are countable buckets get a bucket denominator from the
  // dedicated count query. This covers stats/top/rare/chart/timechart/transpose/xyseries and an
  // aggregating `patterns`; it excludes `timewrap` (post-plan pivot can't be probed) and
  // label-mode `patterns`, which fall back to the plain hits format.
  const isBucketCountable =
    query.language === 'PPL' &&
    queryIsBucketCountable(originalQueryString, {
      patternsDefaultMode: getPatternsDefaultMode(query),
    });
  const totalHits = hasHead ? undefined : histogramResults?.hits.total;
  // For aggregation queries, use the bucket count from the dedicated count query.
  // Only show bucket format on Statistics/Visualization tabs where rows are actual buckets.
  // On Logs tab, rows are documents (stripStatsFromQuery removes the aggregation clause).
  // When the count query hasn't returned or failed, degrade to the standard hits format.
  const isLogsTab = activeTabId === EXPLORE_LOGS_TAB_ID;
  const effectiveBucketCount = isBucketCountable && !isLogsTab ? bucketCount : undefined;
  // The total next to the badge comes from the histogram query, so its warnings count too.
  const warnings = useMemo(
    () => [...(results?.warnings ?? []), ...(histogramResults?.warnings ?? [])],
    [results?.warnings, histogramResults?.warnings]
  );
  const elapsedMs = results?.elapsedMs;
  // Keyed to the active tab's query, not the results query: the Statistics and Visualization tabs show
  // a different query's counts, and annotating those with the results query's progress would describe
  // the wrong query. A tab query that is not streamed yields no annotation.
  const tabCacheKey = useMemo(() => {
    try {
      const activeTab = services.tabRegistry?.getTab(activeTabId);
      return (activeTab?.prepareQuery || defaultPrepareQueryString)(query);
    } catch {
      return undefined;
    }
  }, [services, activeTabId, query]);
  const streaming = useStreamingStatus(tabCacheKey).streaming;

  return (
    <DiscoverResultsActionBar
      hits={totalHits}
      bucketCount={effectiveBucketCount}
      showResetButton={!!savedSearch}
      resetQuery={() => {
        core.application.navigateToApp('explore', {
          path: `${ExploreFlavor.Logs}#/view/${savedSearch}`,
        });
      }}
      rows={rows}
      elapsedMs={elapsedMs}
      streaming={streaming}
      dataset={dataset}
      inspectionHanlder={openInspector}
      extraActions={compatibleSlotItems}
      rowsCountOverride={filteredRowsCount}
      warnings={warnings}
      // Only Explore Logs keeps the "Partial" badge; the Visualization tab shows the bare icon.
      partialAsIcon={activeTabId === EXPLORE_VISUALIZATION_TAB_ID}
    />
  );
};

export const ActionBar = memo<ActionBarProps>(ActionBarComponent);
