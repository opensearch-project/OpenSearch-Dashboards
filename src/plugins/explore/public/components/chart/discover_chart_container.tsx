/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import './discover_chart_container.scss';
import { useMemo } from 'react';
import { EuiLoadingChart } from '@elastic/eui';
import { useSelector } from 'react-redux';
import { ExploreFlavor } from '../../../common';
import { ExploreServices } from '../../types';
import { useOpenSearchDashboards } from '../../../../opensearch_dashboards_react/public';
import { ExploreLogsChart } from './explore_logs_chart';
import { useDatasetContext } from '../../application/context/dataset_context/dataset_context';
import {
  defaultPrepareQueryString,
  histogramResultsProcessor,
  prepareHistogramCacheKey,
  prepareRowHistogramCacheKey,
} from '../../application/utils/state_management/actions/query_actions';
import { prepareTraceCacheKeys } from '../../application/utils/state_management/actions/trace_query_actions';
import { RootState } from '../../application/utils/state_management/store';
import { selectShowHistogram } from '../../application/utils/state_management/selectors';
import { resultsCache } from '../../application/utils/state_management/slices';
import { Chart, createHistogramConfigs } from './utils';
import { useFlavorId } from '../../helpers/use_flavor_id';
import { processTraceAggregationResults } from '../../application/utils/state_management/actions/processors/trace_aggregation_processor';
import { ExploreTracesChart } from './explore_traces_chart';
import {
  ProcessedSearchResults,
  TracesChartProcessedResults,
} from '../../application/utils/interfaces';
import { TRACES_CHART_BAR_TARGET } from '../../application/utils/state_management/constants';
import { QueryExecutionStatus } from '../../application/utils/state_management/types';

/**
 * Height the rendered chart settles at, per flavor, measured at 1600x1000. Reserved while the
 * histogram query is in flight so the results below do not get pushed down when it arrives.
 *
 * An aggregation publishes nothing until it completes, so the chart can be seconds behind a table
 * that is already showing rows — without this the table visibly jumps when it lands.
 */
const RESERVED_CHART_HEIGHT: Record<string, number> = { logs: 137, traces: 147 };
const DEFAULT_RESERVED_CHART_HEIGHT = 137;

export const DiscoverChartContainer = () => {
  const { services } = useOpenSearchDashboards<ExploreServices>();
  const { uiSettings, data } = services;
  const flavorId = useFlavorId();

  const { interval } = useSelector((state: RootState) => state.legacy);
  const query = useSelector((state: RootState) => state.query);
  const breakdownField = useSelector((state: RootState) => state.queryEditor.breakdownField);
  const queryStatusMap = useSelector((state: RootState) => state.queryEditor.queryStatusMap);
  const showHistogram = useSelector(selectShowHistogram);

  // Get dataset early since it's needed for cache key calculations
  const { dataset } = useDatasetContext();

  const breakdownCacheKey = useMemo(() => {
    return breakdownField ? prepareHistogramCacheKey(query, true) : undefined;
  }, [query, breakdownField]);

  const standardCacheKey = useMemo(() => {
    return prepareHistogramCacheKey(query, false);
  }, [query]);

  const hasBreakdownError = useMemo(() => {
    if (!breakdownCacheKey) return false;
    const breakdownStatus = queryStatusMap[breakdownCacheKey];
    const standardStatus = queryStatusMap[standardCacheKey];

    return breakdownStatus?.error && !standardStatus?.error;
  }, [breakdownCacheKey, standardCacheKey, queryStatusMap]);

  // A streamed table counts its own rows into a histogram, so the chart grows with them while it
  // runs. Once the stream finishes, the histogram query's buckets replace the counted ones; after
  // Stop the counted ones stay, describing the rows shown.
  const rowCacheKey = useMemo(
    () => prepareRowHistogramCacheKey(query, interval),
    [query, interval]
  );
  const hasRowHistogram = useSelector(
    (state: RootState) =>
      !!state.results[rowCacheKey] ||
      state.queryEditor.queryStatusMap[rowCacheKey]?.status === QueryExecutionStatus.LOADING
  );
  const streamFinished = useSelector((state: RootState) => {
    const streaming = state.queryEditor.queryStatusMap[defaultPrepareQueryString(query)]?.streaming;
    return !!streaming && !streaming.isPolling && !streaming.aborted;
  });
  const hasStandardHistogram = useSelector((state: RootState) => !!state.results[standardCacheKey]);
  const showRowHistogram = hasRowHistogram && !(streamFinished && hasStandardHistogram);

  const cacheKey = useMemo(() => {
    if (!breakdownField && showRowHistogram) {
      return rowCacheKey;
    }
    if (hasBreakdownError || !breakdownCacheKey) {
      return standardCacheKey;
    }
    return breakdownCacheKey;
  }, [
    breakdownField,
    showRowHistogram,
    rowCacheKey,
    hasBreakdownError,
    breakdownCacheKey,
    standardCacheKey,
  ]);

  const rawResultsMetadata = useSelector((state: RootState) =>
    cacheKey ? state.results[cacheKey] : null
  );
  const rawResults = rawResultsMetadata ? (resultsCache.get(cacheKey) ?? null) : null;

  const actualInterval = useMemo(() => {
    if (flavorId === ExploreFlavor.Traces && dataset && services?.data && interval) {
      const histogramConfigs = createHistogramConfigs(
        dataset,
        interval,
        services.data,
        services.uiSettings,
        breakdownField,
        TRACES_CHART_BAR_TARGET
      );
      // Extract interval from configs if available
      const bucketAggConfig = histogramConfigs?.aggs?.[1] as any;
      const finalInterval = bucketAggConfig?.buckets?.getInterval()?.expression;
      return finalInterval || interval || 'auto';
    }
    return interval || 'auto';
  }, [flavorId, dataset, services, interval, breakdownField]);

  const { requestCacheKey, errorCacheKey, latencyCacheKey } = useMemo(() => {
    if (flavorId !== ExploreFlavor.Traces || !dataset || !services?.data) {
      return { requestCacheKey: null, errorCacheKey: null, latencyCacheKey: null };
    }
    // Cache keys use base query only (like Logs) - interval changes overwrite results
    return prepareTraceCacheKeys(query);
  }, [flavorId, query, dataset, services]);

  const requestResultsMetadata = useSelector((state: RootState) =>
    requestCacheKey ? state.results[requestCacheKey] : null
  );
  const errorResultsMetadata = useSelector((state: RootState) =>
    errorCacheKey ? state.results[errorCacheKey] : null
  );
  const latencyResultsMetadata = useSelector((state: RootState) =>
    latencyCacheKey ? state.results[latencyCacheKey] : null
  );
  const requestResults = requestResultsMetadata
    ? (resultsCache.get(requestCacheKey!) ?? null)
    : null;
  const errorResults = errorResultsMetadata ? (resultsCache.get(errorCacheKey!) ?? null) : null;
  const latencyResults = latencyResultsMetadata
    ? (resultsCache.get(latencyCacheKey!) ?? null)
    : null;

  // Get error states for each trace query
  const requestError = requestCacheKey ? queryStatusMap[requestCacheKey]?.error : null;
  const errorQueryError = errorCacheKey ? queryStatusMap[errorCacheKey]?.error : null;
  const latencyError = latencyCacheKey ? queryStatusMap[latencyCacheKey]?.error : null;

  const isTimeBased = useMemo(() => {
    return dataset ? dataset.isTimeBased() : false;
  }, [dataset]);

  const processedResults = useMemo<
    ProcessedSearchResults | TracesChartProcessedResults | null
  >(() => {
    if (flavorId === ExploreFlavor.Traces) {
      if (!requestResults || !dataset) {
        return null;
      }
      return processTraceAggregationResults({
        requestAggResults: requestResults,
        errorAggResults: errorResults,
        latencyAggResults: latencyResults,
        dataset,
        interval: actualInterval,
        timeField: dataset.timeFieldName || 'endTime',
        dataPlugin: data,
        rawInterval: interval,
        uiSettings,
      });
    }

    if (!rawResults || !dataset) {
      return null;
    }
    return histogramResultsProcessor(rawResults, dataset, data, interval, uiSettings);
  }, [
    rawResults,
    requestResults,
    errorResults,
    latencyResults,
    dataset,
    flavorId,
    data,
    actualInterval,
    interval,
    uiSettings,
  ]);

  // Whether the query feeding this chart is still running: the streamed table counting its rows, or
  // the histogram query, which is dispatched fire-and-forget. Either way the chart has no data for a
  // while after the results below it do.
  const isChartLoading =
    flavorId === ExploreFlavor.Traces
      ? [requestCacheKey, errorCacheKey, latencyCacheKey].some(
          (key) => key && queryStatusMap[key]?.status === QueryExecutionStatus.LOADING
        )
      : !!cacheKey && queryStatusMap[cacheKey]?.status === QueryExecutionStatus.LOADING;

  /** Reserved space while the chart's query runs, so the results below it do not shift. */
  const pendingChart = () =>
    isChartLoading ? (
      <div
        className="dscCanvas__chart dscCanvas__chartPlaceholder"
        style={{ height: RESERVED_CHART_HEIGHT[flavorId ?? ''] ?? DEFAULT_RESERVED_CHART_HEIGHT }}
        data-test-subj="dscChartLoadingPlaceholder"
      >
        <EuiLoadingChart size="l" />
      </div>
    ) : null;

  // A non-time-based query has no histogram at all, so there is nothing to render or reserve.
  if (!isTimeBased) {
    return null;
  }

  if (!processedResults) {
    return pendingChart();
  }

  const hasChartData =
    flavorId === ExploreFlavor.Traces
      ? !!(processedResults as TracesChartProcessedResults).requestChartData
      : !!processedResults.hits.total && !!(processedResults as ProcessedSearchResults).chartData;

  if (!hasChartData) {
    return pendingChart();
  }

  return (
    <div className="dscCanvas__chart">
      {flavorId === ExploreFlavor.Logs && (
        <ExploreLogsChart
          bucketInterval={processedResults.bucketInterval}
          chartData={(processedResults as ProcessedSearchResults).chartData as Chart}
          config={uiSettings}
          data={data}
          services={services}
          showHistogram={showHistogram}
          warnings={rawResults?.warnings}
        />
      )}
      {flavorId === ExploreFlavor.Traces && (
        <ExploreTracesChart
          bucketInterval={processedResults.bucketInterval}
          requestChartData={
            (processedResults as TracesChartProcessedResults).requestChartData as Chart
          }
          errorChartData={(processedResults as TracesChartProcessedResults).errorChartData as Chart}
          latencyChartData={
            (processedResults as TracesChartProcessedResults).latencyChartData as Chart
          }
          requestWarnings={requestResults?.warnings}
          errorWarnings={errorResults?.warnings}
          latencyWarnings={latencyResults?.warnings}
          requestError={requestError}
          errorQueryError={errorQueryError}
          latencyError={latencyError}
          timeFieldName={dataset?.timeFieldName || 'endTime'}
          config={uiSettings}
          data={data}
          services={services}
          showHistogram={showHistogram}
        />
      )}
    </div>
  );
};
