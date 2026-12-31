/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import './discover_chart_container.scss';
import { useMemo } from 'react';
import { EuiLoadingChart } from '@elastic/eui';
import { i18n } from '@osd/i18n';
import { useSelector } from 'react-redux';
import { ExploreFlavor } from '../../../common';
import { ExploreServices } from '../../types';
import { useOpenSearchDashboards } from '../../../../opensearch_dashboards_react/public';
import { ExploreLogsChart } from './explore_logs_chart';
import { useDatasetContext } from '../../application/context/dataset_context/dataset_context';
import {
  histogramResultsProcessor,
  prepareHistogramCacheKey,
  prepareRowHistogramCacheKey,
} from '../../application/utils/state_management/actions/query_actions';
import { prepareTraceCacheKeys } from '../../application/utils/state_management/actions/trace_query_actions';
import { RootState } from '../../application/utils/state_management/store';
import { selectShowHistogram } from '../../application/utils/state_management/selectors';
import { resultsCache } from '../../application/utils/state_management/slices';
import { Chart, createHistogramConfigs, splitHitsByResultSet } from './utils';
import { getColors } from '../visualizations/theme/default_colors';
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

/** `#rrggbb` at the given opacity, so the hits outside the result set read as the same data, faded. */
const fade = (hex: string, alpha: number): string => {
  const match = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  if (!match) return hex;
  const [r, g, b] = match.slice(1).map((channel) => parseInt(channel, 16));
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
};

const resultSetLabels = () => {
  const color = getColors().categories[0];
  return {
    resultSet: {
      id: 'resultSet',
      name: i18n.translate('explore.discover.histogram.resultSetSeries', {
        defaultMessage: 'In results',
      }),
      color,
    },
    otherHits: {
      id: 'otherHits',
      name: i18n.translate('explore.discover.histogram.otherHitsSeries', {
        defaultMessage: 'Other hits',
      }),
      color: fade(color, 0.35),
    },
  };
};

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

  // A streamed table counts its own rows into a histogram. The chart stacks those counts, the result
  // set, under the rest of the histogram query's hits, so it shows which part of the hits the table
  // holds, while the stream runs, after it finishes and after Stop.
  const rowCacheKey = useMemo(
    () => prepareRowHistogramCacheKey(query, interval),
    [query, interval]
  );
  const hasRowHistogram = useSelector(
    (state: RootState) =>
      !!state.results[rowCacheKey] ||
      state.queryEditor.queryStatusMap[rowCacheKey]?.status === QueryExecutionStatus.LOADING
  );
  const splitResultSet = !breakdownField && hasRowHistogram;

  const cacheKey = useMemo(() => {
    if (splitResultSet) {
      return rowCacheKey;
    }
    if (hasBreakdownError || !breakdownCacheKey) {
      return standardCacheKey;
    }
    return breakdownCacheKey;
  }, [splitResultSet, rowCacheKey, hasBreakdownError, breakdownCacheKey, standardCacheKey]);

  const rawResultsMetadata = useSelector((state: RootState) =>
    cacheKey ? state.results[cacheKey] : null
  );
  const rawResults = rawResultsMetadata ? (resultsCache.get(cacheKey) ?? null) : null;

  const hitsCacheKey = splitResultSet ? standardCacheKey : undefined;
  const hitsResultsMetadata = useSelector((state: RootState) =>
    hitsCacheKey ? state.results[hitsCacheKey] : null
  );
  const hitsResults =
    hitsCacheKey && hitsResultsMetadata ? (resultsCache.get(hitsCacheKey) ?? null) : null;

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

    if (!dataset) {
      return null;
    }
    if (!splitResultSet) {
      return rawResults
        ? histogramResultsProcessor(rawResults, dataset, data, interval, uiSettings)
        : null;
    }

    const rows = rawResults
      ? histogramResultsProcessor(rawResults, dataset, data, interval, uiSettings)
      : undefined;
    const hits = hitsResults
      ? histogramResultsProcessor(hitsResults, dataset, data, interval, uiSettings)
      : undefined;
    const base = hits ?? rows;
    if (!base) {
      return null;
    }
    return {
      ...base,
      chartData: splitHitsByResultSet(
        rows?.chartData as Chart | undefined,
        hits?.chartData as Chart | undefined,
        resultSetLabels()
      ) as ProcessedSearchResults['chartData'],
    };
  }, [
    splitResultSet,
    rawResults,
    hitsResults,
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
