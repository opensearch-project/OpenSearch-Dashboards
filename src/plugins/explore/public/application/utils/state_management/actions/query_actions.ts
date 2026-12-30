/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { createAsyncThunk } from '@reduxjs/toolkit';
import { i18n } from '@osd/i18n';
import moment from 'moment';
import semver from 'semver';
import { IUiSettingsClient } from 'opensearch-dashboards/public';
import { SearchResponse } from 'elasticsearch';
import { isEqual } from 'lodash';
import {
  IBucketDateHistogramAggConfig,
  Query,
  DataView,
  IndexPatternField,
  IDataFrame,
  getDataSourceEngineCapabilities,
} from '../../../../../../../../src/plugins/data/common';
import { QueryExecutionStatus, QueryProgress } from '../types';
import { setResults, clearResultsByKey, ISearchResult, IPrometheusSearchResult } from '../slices';
import {
  clearQueryStatusMapByKey,
  setHasUserInitiatedQuery,
  setFoldBuilderAfterRun,
  setIndividualQueryStatus,
  setIsSelectionStale,
} from '../slices/query_editor/query_editor_slice';
import { ExploreServices } from '../../../../types';
import {
  DataPublicPluginStart,
  indexPatterns as indexPatternUtils,
  search,
} from '../../../../../../data/public';
import {
  buildPointSeriesData,
  buildChartFromBreakdownSeries,
  createHistogramConfigs,
  getDimensions,
  Dimensions,
} from '../../../../components/chart/utils';
import { SAMPLE_SIZE_SETTING, ASYNC_QUERY_POLL_INTERVAL_SETTING } from '../../../../../common';
import { executeStreamingQuery, isStreamUnavailable } from './streaming_query_actions';
import {
  isCurrentStreamingRun,
  registerStreamingAbort,
  supersedeOtherStreamingQueries,
  unregisterStreamingAbort,
} from '../../streaming/streaming_abort_registry';
import { findDateHistogramAggId, isStreamingEligible } from '../../streaming/streaming_config';
import { enrichStreamingQuery } from '../../streaming/enrich_streaming_query';
import { RootState } from '../store';
import { getResponseInspectorStats } from '../../../../application/legacy/discover/opensearch_dashboards_services';
import { getFieldValueCounts } from '../../../../components/fields_selector/lib/field_calculator';
import {
  ChartData,
  DefaultDataProcessor,
  HistogramDataProcessor,
  ProcessedSearchResults,
} from '../../interfaces';
import { defaultPreparePplQuery, addPPLSourceClause } from '../../languages';
import {
  HistogramConfig,
  buildPPLHistogramQuery,
  buildSQLHistogramQuery,
  buildSQLTopBreakdownQuery,
  processRawResultsForHistogram,
  createHistogramConfigWithInterval,
  queryHasRunningAggregation,
  queryIsAggregation,
  queryIsBucketCountable,
} from './utils';
import {
  ensurePatternsDefaultMode,
  getPatternsDefaultMode,
  patternsDefaultModeNeedsFetch,
} from '../../languages/ppl/aggregation_commands';
import { getCurrentFlavor } from '../../../../helpers/get_flavor_from_app_id';
import { hasFieldValue } from '../../../../utils/has_field_value';
import { ExploreFlavor } from '../../../../../common';
import { TRACES_CHART_BAR_TARGET } from '../constants';
import { createTraceAggregationConfig } from './trace_aggregation_builder';
import {
  abortAllTraceQueries,
  supersedeAllTraceQueries,
  prepareTraceCacheKeys,
  executeRequestCountQuery,
  executeErrorCountQuery,
  executeLatencyQuery,
} from './trace_query_actions';
import { getSourceTypeRegistry } from '../../../../services/source_type_registry';
import { datasetRequiresExplicitRun } from '../../requires_explicit_run';

// Module-level storage for abort controllers keyed by cacheKey
const activeQueryAbortControllers = new Map<string, AbortController>();

// Numbers each `executeQueries` run, giving it a status key of its own.
let executeQueriesRunCount = 0;

// Helper function to abort all active queries
// Backend cancellation is handled automatically via AbortSignal in search strategies
export const abortAllActiveQueries = () => {
  activeQueryAbortControllers.forEach((controller) => {
    // This triggers the abort signal, which in turn:
    // Cancels frontend HTTP requests immediately
    controller.abort();
  });
  activeQueryAbortControllers.clear();
  abortAllTraceQueries();
};

// The same selection: a dataset's id names it (e.g. the source's selection).
const isSameDataset = (a: Query['dataset'], b: Query['dataset']) =>
  a?.id === b?.id && a?.type === b?.type;

// Runs stopped by `supersedeAllActiveQueries`: they settle without reporting anything.
const supersededQueryAbortControllers = new WeakSet<AbortController>();

/**
 * Stops every query in flight because what they were run for is being replaced: a new run, a new
 * search, or another dataset. Aborting reaches the search strategy (and a source's interceptor,
 * which cancels the query server-side), as Stop does.
 *
 * Unlike Stop (`abortAllActiveQueries`), the stopped runs publish nothing, not even their
 * cancellation: the caller clears or replaces the results and statuses, and a late status from a
 * stopped run would land on its replacement's (an UNINITIALIZED key keeps the overall status from
 * settling as READY).
 */
export const supersedeAllActiveQueries = () => {
  activeQueryAbortControllers.forEach((controller) =>
    supersededQueryAbortControllers.add(controller)
  );
  supersedeAllTraceQueries();
  abortAllActiveQueries();
  // The caller clears the status map, so the keys returned here need no clearing of their own.
  supersedeOtherStreamingQueries([]);
};

/**
 * Default query preparation for tabs
 */
export const defaultPrepareQueryString = (query: Query): string => {
  switch (query.language) {
    case 'PPL':
      return defaultPreparePplQuery(query).query;
    case 'SQL':
    case 'PROMQL':
      return query.query as string;
    default:
      // Languages registered source types list are used as typed.
      if (getSourceTypeRegistry().getLanguageSettings(query.language)) {
        return query.query as string;
      }
      throw new Error(
        `defaultPrepareQueryString encountered unhandled language: ${query.language}`
      );
  }
};

/**
 * Checks if query execution should be skipped for the given query.
 * This provides a centralized place to add language-specific skip conditions.
 */
export const shouldSkipQueryExecution = (query: Query): boolean => {
  switch (query.language) {
    // PPL is absent on purpose: `defaultPreparePplQuery` fills a blank editor in
    // with `source = <table>`, so an empty PPL query is still runnable.
    case 'PROMQL':
    case 'SQL':
      const queryValue = query.query;
      return typeof queryValue !== 'string' || !queryValue.trim();
    default:
      return false;
  }
};

/**
 * Prepare cache key for histogram queries (with optional breakdown flag)
 */
export const prepareHistogramCacheKey = (query: Query, hasBreakdown?: boolean): string => {
  return hasBreakdown
    ? `histogram:breakdown:${defaultPrepareQueryString(query)}`
    : `histogram:${defaultPrepareQueryString(query)}`;
};

/**
 * Prepare cache key for bucket count queries (used for aggregation queries)
 */
export const prepareBucketCountCacheKey = (query: Query): string => {
  return `bucketCount:${prepareBucketCountQueryString(query)}`;
};

/**
 * Prepare the bucket count query string by appending | stats count() to the original query.
 * This returns a single row with the total number of aggregation buckets.
 */
export const prepareBucketCountQueryString = (query: Query): string => {
  const withSource = addPPLSourceClause(query);
  return `${withSource.query} | stats count() as bucket_count`;
};

/**
 * Default results processor for tabs
 * Processes raw hits to calculate field counts and optionally includes histogram data
 * Also updates topQueryValues for string fields to improve autocomplete performance
 */
export const defaultResultsProcessor: DefaultDataProcessor = (
  rawResults: ISearchResult,
  dataset: DataView
): ProcessedSearchResults => {
  // Mapped field names can collide with Object.prototype members.
  const fieldCounts: Record<string, number> = Object.create(null);
  // Counts only occurrences that carry an actual value. Tabular responses (e.g. PPL)
  // include every field of the schema on every row, with null for the ones a document
  // doesn't populate, so fieldCounts alone can't tell a populated field from an empty
  // one. Kept separate from fieldCounts because the fields sidebar relies on the
  // latter's "present in the response" meaning.
  const nonEmptyFieldCounts: Record<string, number> = Object.create(null);
  if (rawResults.hits && rawResults.hits.hits && dataset) {
    const flattenedHits: Array<Record<string, unknown>> = [];
    for (const hit of rawResults.hits.hits) {
      const flattened = dataset.flattenHit(hit);
      flattenedHits.push(flattened);
      for (const fieldName of Object.keys(flattened)) {
        fieldCounts[fieldName] = (fieldCounts[fieldName] || 0) + 1;
        if (hasFieldValue(flattened[fieldName])) {
          nonEmptyFieldCounts[fieldName] = (nonEmptyFieldCounts[fieldName] || 0) + 1;
        }
      }
    }

    // Update topAggValues for valid fields when we have search results
    updateFieldTopQueryValues(rawResults.hits.hits, dataset, flattenedHits, nonEmptyFieldCounts);
  }

  const result: ProcessedSearchResults = {
    hits: rawResults.hits,
    fieldCounts,
    nonEmptyFieldCounts,
    dataset,
    elapsedMs: rawResults.elapsedMs,
  };

  // Add histogram data if requested and available
  if (rawResults.aggregations && dataset) {
    result.chartData = transformAggregationToChartData(rawResults, dataset);
    result.bucketInterval = { interval: 'auto', scale: 1 };
  }

  return result;
};

/**
 * Updates topAggValues for string fields based on search results
 * This removes the cold start issue in autocomplete
 */
const updateFieldTopQueryValues = (
  hits: ISearchResult['hits']['hits'],
  dataset: DataView,
  flattenedHits: Array<Record<string, unknown>>,
  nonEmptyFieldCounts: Record<string, number>
): void => {
  if (!hits.length || !dataset) return;

  // Get string fields that don't already have topQueryValues
  const stringFields = dataset.fields.filter(
    (field) =>
      nonEmptyFieldCounts[field.name] > 0 &&
      field.isSuggestionAvailable() &&
      !field.subType &&
      !field.spec?.suggestions?.topValues
  );

  const fieldUpdates: Array<{ field: IndexPatternField; topValues: string[] }> = [];

  // Gather field values for all fields first
  stringFields.forEach((field) => {
    try {
      const result = getFieldValueCounts({
        hits,
        flattenedHits,
        field: field as any,
        dataSet: dataset, // DataView extends IndexPattern
        count: 5,
        grouped: false,
      });

      // Extract top values from the result buckets
      if (result.buckets && result.buckets.length > 0) {
        const topValues = result.buckets.map((bucket) => String(bucket.value));
        fieldUpdates.push({ field, topValues });
      }
    } catch {
      // Silently continue on field processing errors
    }
  });

  // Batch update all fields in the IndexPattern
  if (fieldUpdates.length > 0) {
    fieldUpdates.forEach(({ field, topValues }) => {
      // Update the IndexPattern field
      const indexPatternField = dataset.fields.getByName(field.name);
      if (indexPatternField) {
        const indexPatternFieldWithSuggestions = indexPatternField;
        if (!indexPatternFieldWithSuggestions.spec.suggestions) {
          indexPatternFieldWithSuggestions.spec.suggestions = {};
        }
        indexPatternFieldWithSuggestions.spec.suggestions.topValues = topValues;
      }
    });
  }
};

export const histogramResultsProcessor: HistogramDataProcessor = (
  rawResults: ISearchResult,
  dataset: DataView,
  data: DataPublicPluginStart,
  interval: string,
  uiSettings: IUiSettingsClient
): ProcessedSearchResults => {
  const result = defaultResultsProcessor(rawResults, dataset);

  data.dataViews.saveToCache(dataset.id!, dataset); // Updating the cache

  const histogramConfigs = dataset.timeFieldName
    ? createHistogramConfigs(dataset, interval, data, uiSettings)
    : undefined;

  if (histogramConfigs) {
    const bucketAggConfig = histogramConfigs.aggs[1] as IBucketDateHistogramAggConfig;
    const tabifiedData = search.tabifyAggResponse(histogramConfigs, rawResults);
    const dimensions = getDimensions(histogramConfigs, data);

    result.bucketInterval = bucketAggConfig.buckets?.getInterval();

    // Check if we have a breakdown series response
    if ((rawResults as any).breakdownSeries && dimensions) {
      result.chartData = buildChartFromBreakdownSeries(
        (rawResults as any).breakdownSeries,
        dimensions as Dimensions
      ) as ChartData;
    } else if (dimensions) {
      // @ts-ignore tabifiedData is compatible but due to the way it is typed typescript complains
      result.chartData = buildPointSeriesData(tabifiedData, dimensions);
    }
  }

  return result;
};

/**
 * Resolves streaming configuration for the current query, or undefined to use the standard
 * single-shot path. The histogram entry is present only when the dataset has a time field and the
 * histogram config yields a date histogram.
 */
const getStreamingConfig = async (
  state: RootState,
  services: ExploreServices,
  getState: () => RootState
): Promise<
  | {
      tableQuery: string;
      histogram?: { cacheKey: string; aggId: string; queryString: string };
    }
  | undefined
> => {
  try {
    const query = state.query;
    const engineType = query.dataset?.dataSource?.engineType ?? query.dataset?.dataSource?.type;
    if (
      !isStreamingEligible(services, {
        language: query.language,
        engineType,
        datasetType: query.dataset?.type,
      })
    ) {
      return undefined;
    }
    // Metrics shows only the Visualization tab, which would chart a partial table as complete.
    if ((await getCurrentFlavor(services)) === ExploreFlavor.Metrics) return undefined;

    const timeFieldName = query.dataset?.timeFieldName;
    const timeRange = services.data.query.timefilter.timefilter.getTime();
    const baseQuery = defaultPrepareQueryString(query);

    // The streaming path bypasses the interceptor, so apply the same enrichment here.
    const tableQuery = enrichStreamingQuery({
      queryString: baseQuery,
      timeFieldName,
      timeRange,
      engineType,
      // Resolved by executeQueries before this runs.
      patternsDefaultMode: getPatternsDefaultMode(query),
    });

    if (!timeFieldName || !query.dataset?.id) {
      return { tableQuery };
    }

    const dataView = await services.data.dataViews.get(
      query.dataset.id,
      query.dataset.type !== 'INDEX_PATTERN'
    );
    if (!dataView) return { tableQuery };

    const histogramConfig = createHistogramConfigWithInterval(
      dataView,
      state.legacy?.interval ?? 'auto',
      services,
      getState
    );
    const aggId = findDateHistogramAggId(histogramConfig?.aggs as Record<string, unknown>);
    if (!aggId || !histogramConfig?.finalInterval) return { tableQuery };

    // A breakdown histogram is a multi-series `timechart ... by <field>`, which the single-series
    // snapshot mapping (one bucket + one count column) cannot read: it would collapse every series
    // into one wrong count. Leave the histogram to the synchronous path until streamed breakdown
    // series are supported; the table still streams.
    if (state.queryEditor.breakdownField) return { tableQuery };

    return {
      tableQuery,
      histogram: {
        // No breakdown on this path (handled above), so the plain histogram cache key.
        cacheKey: prepareHistogramCacheKey(query),
        aggId,
        // The aggregation itself, so it runs as its own streaming job.
        queryString: buildPPLHistogramQuery(
          enrichStreamingQuery({
            queryString: baseQuery,
            timeFieldName,
            timeRange,
            engineType,
            skipDefaultSort: true,
          }),
          histogramConfig
        ),
      },
    };
  } catch (error) {
    // Streaming is an enhancement, never a prerequisite: returning undefined falls back to the
    // standard single-shot path so a failure here can never stop a query from running. Logged
    // because the fallback is otherwise indistinguishable from streaming simply being disabled.
    // eslint-disable-next-line no-console
    console.warn('[STREAMING] Falling back to the non-streaming path:', error);
    return undefined;
  }
};

/**
 * The streaming query for a tab's aggregation, or undefined to run it on the standard path. Only a
 * query whose running result the engine reports is streamed: every other aggregation arrives whole
 * either way, and the standard path cancels it on the cluster when stopped, which releasing an
 * async job does not (opensearch-project/sql#6004).
 */
const getStreamingTabQuery = (
  state: RootState,
  services: ExploreServices,
  flavorId: ExploreFlavor | null,
  tabQueryString: string
): string | undefined => {
  try {
    const query = state.query;
    const engineType = query.dataset?.dataSource?.engineType ?? query.dataset?.dataSource?.type;
    if (
      flavorId === ExploreFlavor.Metrics ||
      !queryHasRunningAggregation(tabQueryString) ||
      !isStreamingEligible(services, {
        language: query.language,
        engineType,
        datasetType: query.dataset?.type,
      })
    ) {
      return undefined;
    }
    return enrichStreamingQuery({
      queryString: tabQueryString,
      timeFieldName: query.dataset?.timeFieldName,
      timeRange: services.data.query.timefilter.timefilter.getTime(),
      engineType,
      skipDefaultSort: true,
    });
  } catch (error) {
    // eslint-disable-next-line no-console
    console.warn('[STREAMING] Running the tab query on the non-streaming path:', error);
    return undefined;
  }
};

/**
 * Enhanced executeQueries orchestrator - executes queries independently without blocking.
 *
 * A dataset type can require an explicit Run (DatasetTypeConfig meta.requiresExplicitRun): code
 * that dispatches this on its own (not for a user's Run or time range update) must check
 * `datasetRequiresExplicitRun` first, see `../../requires_explicit_run`.
 */
export const executeQueries = createAsyncThunk<
  void,
  { services: ExploreServices },
  { state: RootState }
>('query/executeQueries', async ({ services }, { getState, dispatch }) => {
  if (!services) {
    return;
  }

  // The cache keys below come from the stripped query, and whether a `patterns` without `mode=` is
  // stripped depends on the cluster's default mode, so resolve it first. Awaited only when it must
  // fetch (a `patterns` without `mode=`, once per data source; Run and page load already have, in
  // tab detection). The wait is registered like a query, so Stop and a newer run's supersede reach
  // it; a run stopped or replaced meanwhile (the query changed) ends here and sends nothing.
  const queryBeforeWait = getState().query;
  if (patternsDefaultModeNeedsFetch(queryBeforeWait)) {
    const waitKey = `executeQueries:${++executeQueriesRunCount}:patternsMode`;
    const waitController = new AbortController();
    activeQueryAbortControllers.set(waitKey, waitController);
    try {
      await ensurePatternsDefaultMode(services.http, queryBeforeWait);
    } finally {
      if (activeQueryAbortControllers.get(waitKey) === waitController) {
        activeQueryAbortControllers.delete(waitKey);
      }
    }
    if (waitController.signal.aborted || !isEqual(getState().query, queryBeforeWait)) {
      return;
    }
  }

  // Read after the wait: the setup from here up to the run's abort registration below stays
  // synchronous, so Stop takes effect from the moment the run starts.
  const state = getState();
  const query = state.query;
  const activeTabId = state.ui.activeTabId;
  const results = state.results;

  // The results about to load are for the current selection (see the dataset change middleware).
  if (state.queryEditor.isSelectionStale) {
    dispatch(setIsSelectionStale(false));
  }
  const patternsDefaultMode = getPatternsDefaultMode(query);

  const defaultCacheKey = defaultPrepareQueryString(query);
  // Use separate cache keys for data table and histogram
  const dataTableCacheKey = defaultCacheKey;
  const breakdownField = state.queryEditor.breakdownField;
  const histogramCacheKey = prepareHistogramCacheKey(query, !!breakdownField);
  const queryString = defaultPrepareQueryString(query);

  // Check what needs execution for core queries
  // If results exist but query status is UNINITIALIZED (after cancel), we need to re-execute
  const dataTableQueryStatus = state.queryEditor.queryStatusMap[dataTableCacheKey];
  const histogramQueryStatus = state.queryEditor.queryStatusMap[histogramCacheKey];
  // Early exit if query should be skipped
  if (shouldSkipQueryExecution(query)) {
    dispatch(setFoldBuilderAfterRun(false));
    return;
  }

  const needsDataTableQuery =
    !results[dataTableCacheKey] ||
    dataTableQueryStatus?.status === QueryExecutionStatus.UNINITIALIZED;
  // The histogram query is built in PPL, so languages that cannot run it opt out (PROMQL, and
  // source-type languages unless their source declares support).
  const needsHistogramQuery =
    getSourceTypeRegistry().supportsHistogram(query.language, query.dataset) &&
    (!results[histogramCacheKey] ||
      histogramQueryStatus?.status === QueryExecutionStatus.UNINITIALIZED);
  // Stop is offered while a user-initiated query runs, and every path through here is one: a page
  // load, a time-range or dataset change, an interval change, as well as the editor's Run. Setting
  // it only in `onEditorRun` left those other paths running a cancellable query with no way to
  // cancel it. Cleared by `overall_status_middleware` when the queries settle.
  const isUserInitiated = needsDataTableQuery || needsHistogramQuery;
  if (isUserInitiated) {
    dispatch(setHasUserInitiatedQuery(true));
  } else if (
    !Object.values(state.queryEditor.queryStatusMap).some(
      (status) => status?.status === QueryExecutionStatus.LOADING
    )
  ) {
    // Nothing runs and nothing is under way, so there is no run for the builder to fold after.
    // (A second call that finds the run already going must leave it armed.)
    dispatch(setFoldBuilderAfterRun(false));
  }

  // The run itself counts as a query until its tab queries are dispatched. They start only once
  // the data table settles, so without this the overall status settles in between and Stop turns
  // back into Run while they are still to come. Stop aborts the run like any other query.
  const runKey = `executeQueries:${++executeQueriesRunCount}`;
  const runController = new AbortController();
  if (isUserInitiated) {
    activeQueryAbortControllers.set(runKey, runController);
    // Stopped runs stop counting at once, not only when the await they are parked on resolves.
    runController.signal.addEventListener(
      'abort',
      () => dispatch(clearQueryStatusMapByKey(runKey)),
      {
        once: true,
      }
    );
    dispatch(
      setIndividualQueryStatus({
        cacheKey: runKey,
        status: {
          status: QueryExecutionStatus.LOADING,
          startTime: Date.now(),
          elapsedMs: undefined,
          error: undefined,
        },
      })
    );
  }

  const tabPromises = [];
  let tablePromises: Promise<unknown> = Promise.resolve();
  try {
    const promises = [];
    // Set when the histogram is streamed as its own job, so the synchronous one is not also run.
    let streamedHistogram = false;
    let streamingTable = false;
    let reportFirstRows: () => void = () => undefined;
    const firstRows = new Promise<void>((resolve) => (reportFirstRows = resolve));
    // Execute query without aggregations
    if (needsDataTableQuery) {
      // An earlier query's streams run under other keys, so registering this run replaces nothing.
      for (const supersededKey of supersedeOtherStreamingQueries([
        dataTableCacheKey,
        histogramCacheKey,
        prepareHistogramCacheKey(query),
      ])) {
        dispatch(clearQueryStatusMapByKey(supersededKey));
      }
      // Streaming replaces the single-shot data-table fetch when enabled.
      const streamingConfig = await getStreamingConfig(state, services, getState);
      if (runController.signal.aborted) {
        return;
      }
      if (streamingConfig) {
        // Identifies this run so a superseded one cannot publish over, or unregister, its successor.
        const tableToken = {};
        // Register before dispatch so the token owns the key when executeStreamingQuery's synchronous
        // LOADING claim runs isCurrentStreamingRun(); registering after would let that claim be skipped
        // while a prior run for the same key still holds the token. The real abort is patched in once
        // the thunk returns the promise.
        let abortTable: () => void = () => undefined;
        registerStreamingAbort(dataTableCacheKey, () => abortTable(), tableToken);
        streamingTable = true;
        const run = dispatch(
          executeStreamingQuery({
            services,
            cacheKey: dataTableCacheKey,
            queryString: streamingConfig.tableQuery,
            indexName: query.dataset?.title,
            dataSourceId: query.dataset?.dataSource?.id,
            isCurrent: () => isCurrentStreamingRun(dataTableCacheKey, tableToken),
            onFirstRows: () => reportFirstRows(),
          })
        );
        abortTable = () => run.abort();
        run
          .finally(() => unregisterStreamingAbort(dataTableCacheKey, tableToken))
          .catch(() => undefined);
        // An engine without the async PPL API only fails at submit, with nothing rendered, so the
        // query is re-run on the standard path.
        promises.push(
          run.then((outcome) =>
            isStreamUnavailable(outcome)
              ? dispatch(
                  executeDataTableQuery({
                    services,
                    cacheKey: dataTableCacheKey,
                    queryString,
                  })
                )
              : outcome
          )
        );

        // Stream the histogram as its own job, so its counts come from the engine and no raw rows are
        // transferred to compute them. In practice the chart arrives whole and later than the table:
        // the engine publishes on an output-row threshold, which for an aggregation means buckets, and
        // a histogram sized for a bar target never has enough of them to cross it.
        if (streamingConfig.histogram && needsHistogramQuery) {
          const histogramKey = streamingConfig.histogram.cacheKey;
          const histogramToken = {};
          // Register before dispatch, as with the table run above, so the LOADING claim's
          // isCurrentStreamingRun() sees this token rather than a prior run's.
          let abortHistogram: () => void = () => undefined;
          registerStreamingAbort(histogramKey, () => abortHistogram(), histogramToken);
          const histogramRun = dispatch(
            executeStreamingQuery({
              services,
              cacheKey: histogramKey,
              queryString: streamingConfig.histogram.queryString,
              indexName: query.dataset?.title,
              dataSourceId: query.dataset?.dataSource?.id,
              asHistogram: { aggId: streamingConfig.histogram.aggId },
              isCurrent: () => isCurrentStreamingRun(histogramKey, histogramToken),
            })
          );
          abortHistogram = () => histogramRun.abort();
          // If submit fails the chart has nothing, so run the standard histogram query instead.
          // Not awaited, so the chain is terminated here rather than left floating.
          histogramRun
            .then((outcome) => {
              if (isStreamUnavailable(outcome)) {
                dispatch(
                  executeHistogramQuery({
                    services,
                    cacheKey: histogramCacheKey,
                    queryString,
                    interval: state.legacy?.interval,
                  })
                );
              }
            })
            .catch(() => undefined)
            .finally(() => unregisterStreamingAbort(histogramKey, histogramToken));
          streamedHistogram = true;
        }
      } else {
        promises.push(
          dispatch(
            executeDataTableQuery({
              services,
              cacheKey: dataTableCacheKey,
              queryString,
            })
          )
        );
      }
    }

    // Execute histogram query in background (non-blocking)
    if (needsHistogramQuery && !streamedHistogram) {
      const interval = state.legacy?.interval;
      dispatch(
        executeHistogramQuery({
          services,
          cacheKey: histogramCacheKey,
          queryString,
          interval,
        })
      );
    }

    // Execute bucket count query for aggregation queries (non-blocking)
    // This appends | stats count() to get the true total bucket count. Gated on
    // queryIsBucketCountable: `timewrap` and label-mode `patterns` are skipped because a count probe
    // can't reproduce their rendered bucket count.
    const originalQueryString = typeof query.query === 'string' ? query.query : '';
    if (
      query.language === 'PPL' &&
      queryIsBucketCountable(originalQueryString, { patternsDefaultMode })
    ) {
      const bucketCountCacheKey = prepareBucketCountCacheKey(query);
      const bucketCountQueryStatus = state.queryEditor.queryStatusMap[bucketCountCacheKey];
      const needsBucketCountQuery =
        !bucketCountQueryStatus ||
        bucketCountQueryStatus?.status === QueryExecutionStatus.UNINITIALIZED;
      if (needsBucketCountQuery) {
        dispatch(
          executeBucketCountQuery({
            services,
            cacheKey: bucketCountCacheKey,
            queryString: prepareBucketCountQueryString(query),
          })
        );
      }
    }

    // Traces and tab queries read the table's first rows, not the whole stream.
    tablePromises = Promise.all(promises);
    await (streamingTable ? Promise.race([firstRows, tablePromises]) : tablePromises);
    if (runController.signal.aborted) {
      return;
    }

    // After main queries complete, check if we should execute trace aggregation queries
    const flavorId = await getCurrentFlavor(services);

    if (flavorId === ExploreFlavor.Traces) {
      // Get the latest results from state after the data table query has completed
      const latestState = getState();
      const dataTableResults = latestState.results[dataTableCacheKey];

      // Only execute RED metrics queries if we have table results with data
      if (dataTableResults && dataTableResults.hasResults) {
        const dataset = query.dataset
          ? await services.data.dataViews.get(
              query.dataset.id,
              query.dataset.type !== 'INDEX_PATTERN'
            )
          : await services.data.dataViews.getDefault();

        if (dataset?.timeFieldName && !runController.signal.aborted) {
          const rawInterval = latestState.legacy?.interval || 'auto';

          const histogramConfig = createHistogramConfigWithInterval(
            dataset,
            rawInterval,
            services,
            getState,
            TRACES_CHART_BAR_TARGET
          );
          const calculatedInterval = histogramConfig?.finalInterval || '5m';

          const { requestCacheKey, errorCacheKey, latencyCacheKey } = prepareTraceCacheKeys(query);

          const baseQuery = defaultPrepareQueryString(query);

          const config = createTraceAggregationConfig(
            dataset.timeFieldName,
            calculatedInterval,
            breakdownField
          );

          // Execute all 3 RED metrics queries in background (non-blocking)
          // These are histogram queries that shouldn't block tab queries
          dispatch(
            executeRequestCountQuery({
              services,
              cacheKey: requestCacheKey,
              baseQuery,
              config,
            })
          );
          dispatch(
            executeErrorCountQuery({
              services,
              cacheKey: errorCacheKey,
              baseQuery,
              config,
            })
          );
          dispatch(
            executeLatencyQuery({
              services,
              cacheKey: latencyCacheKey,
              baseQuery,
              config,
            })
          );
        }
      }
    }

    if (runController.signal.aborted) {
      return;
    }

    // Handle tab queries as before (keeping existing tab logic)
    const visualizationTab = services.tabRegistry.getTab('explore_visualization_tab');
    let visualizationTabPrepareQuery = defaultPrepareQueryString;
    if (visualizationTab?.prepareQuery) {
      const prepareQuery = visualizationTab.prepareQuery;
      visualizationTabPrepareQuery = (queryParam: Query): string => {
        return prepareQuery(queryParam);
      };
    }
    const visualizationTabCacheKey = visualizationTabPrepareQuery(query);

    let activeTabCacheKey = defaultCacheKey;
    if (activeTabId && activeTabId !== '') {
      const activeTab = services.tabRegistry.getTab(activeTabId);
      let activeTabPrepareQuery = defaultPrepareQueryString;
      if (activeTab?.prepareQuery) {
        const prepareQuery = activeTab.prepareQuery;
        activeTabPrepareQuery = (queryParam: Query): string => {
          return prepareQuery(queryParam);
        };
      }
      activeTabCacheKey = activeTabPrepareQuery(query);
    }

    // Check what needs execution. An empty key means that tab's `prepareQuery`
    // cannot build a query yet, so there is nothing to run.
    const needsVisualizationTabQuery =
      !!visualizationTabCacheKey &&
      visualizationTabCacheKey !== defaultCacheKey &&
      !results[visualizationTabCacheKey];
    const needsActiveTabQuery =
      !!activeTabCacheKey &&
      activeTabCacheKey !== visualizationTabCacheKey &&
      activeTabCacheKey !== defaultCacheKey &&
      !results[activeTabCacheKey];

    // For tabs, the cache key IS the query string. Dispatched synchronously either way, so the tab
    // reports LOADING before the run's own status is cleared below.
    const runTabQuery = (cacheKey: string) => {
      const standard = () =>
        dispatch(executeTabQuery({ services, cacheKey, queryString: cacheKey }));
      const streamingQuery = getStreamingTabQuery(state, services, flavorId, cacheKey);
      if (!streamingQuery) return standard();

      const token = {};
      let abortTab: () => void = () => undefined;
      registerStreamingAbort(cacheKey, () => abortTab(), token);
      const run = dispatch(
        executeStreamingQuery({
          services,
          cacheKey,
          queryString: streamingQuery,
          indexName: query.dataset?.title,
          dataSourceId: query.dataset?.dataSource?.id,
          runningResult: true,
          isCurrent: () => isCurrentStreamingRun(cacheKey, token),
        })
      );
      abortTab = () => run.abort();
      return run
        .finally(() => unregisterStreamingAbort(cacheKey, token))
        .then((outcome) => (isStreamUnavailable(outcome) ? standard() : outcome));
    };

    // Execute visualization tab query independently
    if (needsVisualizationTabQuery) {
      tabPromises.push(runTabQuery(visualizationTabCacheKey));
    }

    // Execute active tab query if needed and different from default and visualization tab
    if (needsActiveTabQuery) {
      tabPromises.push(runTabQuery(activeTabCacheKey));
    }
  } finally {
    // Each tab query now counts as LOADING under its own key, so the run's status can go. That
    // holds because executeTabQuery reports LOADING before its first await (see its tests).
    if (isUserInitiated) {
      if (activeQueryAbortControllers.get(runKey) === runController) {
        activeQueryAbortControllers.delete(runKey);
      }
      dispatch(clearQueryStatusMapByKey(runKey));
    }
  }

  // Wait for all tab queries to complete
  await Promise.all([...tabPromises, tablePromises]);
});

/**
 * Shared query execution logic - handles all common functionality
 */
const executeQueryBase = async (
  params: {
    services: ExploreServices;
    cacheKey: string;
    queryString: string;
    includeHistogram: boolean;
    interval?: string;
    avoidDispatchingError?: (error: any, cacheKey: string) => boolean;
    isHistogramQuery?: boolean;
  },
  thunkAPI: {
    getState: () => RootState;
    dispatch: any;
  }
) => {
  const {
    services,
    cacheKey,
    queryString,
    includeHistogram,
    interval,
    avoidDispatchingError,
    isHistogramQuery,
  } = params;
  const { getState, dispatch } = thunkAPI;

  if (!services) {
    return;
  }

  const query = getState().query;

  const queryStartTime = Date.now();
  let abortController: AbortController | undefined;
  let partialRowsShown = false;
  // A superseded run must leave the key's results, status and controller to whatever replaced it:
  // a newer run for the same key (which replaces this run's controller), or a new search or another
  // dataset (`supersedeAllActiveQueries`, whose caller clears the statuses).
  const isSuperseded = () => {
    if (abortController === undefined) return false;
    if (supersededQueryAbortControllers.has(abortController)) return true;
    const current = activeQueryAbortControllers.get(cacheKey);
    return current !== undefined && current !== abortController;
  };
  // The page shows another dataset than this run's, and nothing superseded the run. Keys don't
  // name the dataset (results are kept by query text across a refined selection), so its rows
  // would show as the new selection's: the run settles as stopped instead (no rows, the key back
  // to UNINITIALIZED), as a run stopped for a refined selection does. It must still settle when its
  // own LOADING status is still there: a key left LOADING would keep the page loading, and
  // auto-refresh would skip every tick.
  const isForAnotherDataset = () => !isSameDataset(getState().query.dataset, query.dataset);
  // The key's status is still this run's: the statuses weren't cleared or replaced since it started
  // (a cleared map, e.g. a state replaced by browser history, is the new page's to fill).
  const ownsStatus = () =>
    getState().queryEditor.queryStatusMap[cacheKey]?.startTime === queryStartTime;
  // A run replaced by a newer run of its key no longer owns the key's controller.
  const releaseController = () => {
    if (abortController && activeQueryAbortControllers.get(cacheKey) === abortController) {
      activeQueryAbortControllers.delete(cacheKey);
    }
  };

  try {
    dispatch(
      setIndividualQueryStatus({
        cacheKey,
        status: {
          status: QueryExecutionStatus.LOADING,
          startTime: queryStartTime,
          elapsedMs: undefined,
          error: undefined,
        },
      })
    );

    // Abort any existing query with the same cacheKey (prevents duplicate queries)
    const existingController = activeQueryAbortControllers.get(cacheKey);
    if (existingController) {
      existingController.abort();
    }

    // Don't auto-abort other queries - let them complete unless explicitly cancelled
    // This prevents data loading issues when multiple queries are running concurrently

    abortController = new AbortController();

    // Store controller by cacheKey for individual query abort
    activeQueryAbortControllers.set(cacheKey, abortController);

    // Only ensure default data view exists if no dataset is selected
    // When a dataset is already selected (normal case), this check is redundant
    // as DatasetSelect component already handles default selection during initialization
    if (!query.dataset) {
      await services.data.dataViews.ensureDefaultDataView();
    }

    const dataView = query.dataset
      ? await services.data.dataViews.get(query.dataset.id, query.dataset.type !== 'INDEX_PATTERN')
      : await services.data.dataViews.getDefault();
    if (!dataView) {
      throw new Error('Dataset not found for query execution');
    }

    const dataset = await services.data.dataViews.convertToDataset(dataView);

    // Create histogram config once for use in both query building and result processing
    let histogramConfig: HistogramConfig | null = null;
    if (isHistogramQuery) {
      histogramConfig = createHistogramConfigWithInterval(dataView, interval, services, getState);
    }

    // Some engines (e.g. legacy Elasticsearch / Open Distro) have no `span()`/`timechart`
    // time-bucketing in the PPL `stats` by-clause, so the histogram query fails to parse. Skip
    // building it for those engines and run the plain query instead (the histogram chart just won't
    // populate).
    const datasetEngineType = dataset?.dataSource?.engineType ?? dataset?.dataSource?.type;
    const engineCapabilities = getDataSourceEngineCapabilities(datasetEngineType);
    const supportsPplSpan = engineCapabilities.supportsPplSpan;
    // The bucket functions the SQL histogram is built on only exist from a certain version. Fail
    // open the way isLanguageSupportedForDataset does: an unparseable or absent version counts as
    // supported, so only a version we can read and that is below the minimum turns the chart off.
    const minBucketVersion = engineCapabilities.minSqlBucketFunctionVersion;
    const coercedVersion = semver.coerce(dataset?.dataSource?.version);
    const supportsSqlBucketFunctions =
      engineCapabilities.supportsSqlBucketFunctions &&
      (!minBucketVersion ||
        !coercedVersion ||
        semver.satisfies(coercedVersion.version, `>=${minBucketVersion}`));

    let effectiveQuery = queryString;
    let effectiveHistogramConfig = histogramConfig;
    // A source's own builder replaces Explore's, built-in language ids included.
    const sourceHistogramBuilder = isHistogramQuery
      ? getSourceTypeRegistry().getHistogramQueryBuilder(query.language, query.dataset)
      : undefined;
    if (sourceHistogramBuilder) {
      // Without a histogram config (no time field, or it can't be bucketed) the source gets no
      // histogram. Falling through to the PPL/SQL branches would send its query as one.
      const sourceHistogramQuery =
        histogramConfig &&
        sourceHistogramBuilder(queryString, {
          interval: histogramConfig.finalInterval,
          timeFieldName: histogramConfig.timeFieldName,
          breakdownField: histogramConfig.breakdownField,
        });
      // No histogram for this query: send nothing and settle the key with no results. Settling it
      // through setIndividualQueryStatus lets the overall status leave LOADING, which a run of only
      // the histogram (an interval or breakdown change) would otherwise never do.
      if (!sourceHistogramQuery) {
        // A newer run of this key aborted this one: the key is that run's to settle.
        if (isSuperseded()) {
          return;
        }
        activeQueryAbortControllers.delete(cacheKey);
        // Stopped (Stop) while it was being built, or the page moved to another dataset.
        const stopped = abortController.signal.aborted || isForAnotherDataset();
        if (stopped && !ownsStatus()) return;
        dispatch(
          setIndividualQueryStatus({
            cacheKey,
            status: stopped
              ? {
                  status: QueryExecutionStatus.UNINITIALIZED,
                  startTime: undefined,
                  elapsedMs: undefined,
                  error: undefined,
                }
              : {
                  status: QueryExecutionStatus.NO_RESULTS,
                  startTime: queryStartTime,
                  elapsedMs: Date.now() - queryStartTime,
                  error: undefined,
                },
          })
        );
        return;
      }
      effectiveQuery = sourceHistogramQuery;
    } else if (query.language === 'PPL' && histogramConfig && isHistogramQuery && supportsPplSpan) {
      effectiveQuery = buildPPLHistogramQuery(queryString, histogramConfig);
    } else if (
      query.language === 'SQL' &&
      histogramConfig &&
      isHistogramQuery &&
      supportsSqlBucketFunctions
    ) {
      let sqlHistogramConfig = histogramConfig;
      let breakdownValues: Array<string | number> | undefined;
      // Pass 1 finds the top-N breakdown values; pass 2 buckets by them. A run stopped meanwhile
      // sends neither (the main fetch below settles it).
      if (histogramConfig.breakdownField && !abortController.signal.aborted) {
        try {
          const topBreakdownQuery = buildSQLTopBreakdownQuery(queryString, histogramConfig);
          const topBreakdownSource = await createSearchSourceWithQuery(
            { ...query, dataset, query: topBreakdownQuery },
            dataView,
            services
          );
          const topBreakdownResults = await topBreakdownSource.fetch({
            abortSignal: abortController.signal,
          });
          breakdownValues = (topBreakdownResults.hits?.hits || [])
            .map((hit: any) => hit._source?.breakdown)
            .filter((value: any) => value !== undefined && value !== null);
        } catch (e) {
          breakdownValues = undefined;
        }
        // Without the top-N list every distinct value becomes its own series,
        // so fall back to a plain histogram rather than an unbounded one.
        if (!breakdownValues || breakdownValues.length === 0) {
          breakdownValues = undefined;
          sqlHistogramConfig = { ...histogramConfig, breakdownField: undefined };
        }
      }
      effectiveHistogramConfig = sqlHistogramConfig;
      effectiveQuery = buildSQLHistogramQuery(queryString, sqlHistogramConfig, breakdownValues);
    }

    services.inspectorAdapters.requests.reset();

    const title = i18n.translate('explore.discover.inspectorRequestDataTitle', {
      defaultMessage: 'data',
    });
    const description = i18n.translate('explore.discover.inspectorRequestDescription', {
      defaultMessage: 'This request queries OpenSearch to fetch the data for the search.',
    });
    const inspectorRequest = services.inspectorAdapters.requests.start(title, { description });

    const preparedQueryObject = {
      ...query,
      dataset,
      query: effectiveQuery,
    };

    let searchSource;
    // TODO: Following split queries change, we can move away from creating search source with includeHistogram
    if (includeHistogram) {
      // Histogram-specific: Get interval and create with aggregations
      const state = getState();
      const effectiveInterval = interval || state.legacy?.interval || 'auto';
      searchSource = await createSearchSourceWithQuery(preparedQueryObject, dataView, services, {
        includeHistogram: true,
        customInterval: effectiveInterval,
      });
    } else {
      // Tab-specific: Create without aggregations
      searchSource = await createSearchSourceWithQuery(preparedQueryObject, dataView, services, {});
    }

    if ((services as any).getRequestInspectorStats && inspectorRequest) {
      inspectorRequest.stats((services as any).getRequestInspectorStats(searchSource));
    }

    if (inspectorRequest) {
      searchSource.getSearchRequestBody().then((body: object) => {
        inspectorRequest.json(body);
      });
    }

    const languageConfig = services.data.query.queryString
      .getLanguageService()
      .getLanguage(query.language);

    // Async sources that return rows while still running hand them to `onPartialResults` on
    // each poll. Only row views stream them: an aggregation's running values reorder as the
    // scan proceeds, so aggregation views wait for the final result.
    const streamsPartialRows =
      !isHistogramQuery &&
      !queryIsAggregation(queryString, {
        patternsDefaultMode: getPatternsDefaultMode(getState().query),
        // A query of an explicit-Run source can start with a command (`stats count(*) by level`).
        leadingCommand: datasetRequiresExplicitRun(services.data.query.queryString, query.dataset),
      });

    const onPartialResults = (partialResults: SearchResponse<any>, dataFrame: IDataFrame) => {
      // Drop partials once this run is cancelled (a newer run of the key aborts it), replaced, or a
      // newer query cleared its key; writing them would bring the key back and keep the page loading.
      if (
        abortController?.signal.aborted ||
        isSuperseded() ||
        !getState().queryEditor.queryStatusMap[cacheKey]
      ) {
        return;
      }
      // The page moved to another dataset: stop the query, which then settles as stopped.
      if (isForAnotherDataset()) {
        abortController?.abort();
        return;
      }
      partialRowsShown = true;

      dispatch(
        setResults({
          cacheKey,
          results: {
            ...partialResults,
            // The inspector's timer stops only when the request finishes.
            elapsedMs: Date.now() - queryStartTime,
            fieldSchema: dataFrame.schema,
          } as ISearchResult,
        })
      );

      const { recordsMatched, recordsScanned } = dataFrame.meta?.progress ?? {};
      const progress: QueryProgress = { recordsMatched, recordsScanned };
      dispatch(
        setIndividualQueryStatus({
          cacheKey,
          status: {
            status: QueryExecutionStatus.LOADING,
            startTime: queryStartTime,
            elapsedMs: undefined,
            error: undefined,
            progress,
          },
        })
      );
    };

    // Stopped or superseded while the query was being built (e.g. while its data view loaded):
    // don't send it. An interceptor that overrides `search()` skips the base class's
    // already-aborted check (PPLSearchInterceptor does), so a source's interceptor can start a
    // server-side job before the signal stops anything. The catch below settles this run as
    // stopped, or leaves the key to whatever superseded it.
    if (abortController.signal.aborted) {
      throw Object.assign(new Error('The query was stopped before it was sent'), {
        name: 'AbortError',
      });
    }

    // `onPartialResults` and `pollInterval` only matter to polling sources.
    const rawResults = await searchSource.fetch({
      abortSignal: abortController.signal,
      withLongNumeralsSupport: await services.uiSettings.get('data:withLongNumerals'),
      ...(languageConfig?.fields?.formatter ? { formatter: languageConfig.fields.formatter } : {}),
      ...(streamsPartialRows && { onPartialResults }),
      pollInterval: services.uiSettings.get(ASYNC_QUERY_POLL_INTERVAL_SETTING),
    });

    if (isSuperseded()) {
      releaseController();
      return;
    }
    // Stopped for a refined selection but answered anyway, or the page moved to another dataset
    // meanwhile: the rows are the previous selection's, so the run settles as stopped instead.
    if (isForAnotherDataset()) {
      throw Object.assign(new Error('The query was stopped for another dataset'), {
        name: 'AbortError',
      });
    }

    // Add response stats to inspector
    inspectorRequest
      .stats(getResponseInspectorStats(rawResults, searchSource))
      .ok({ json: rawResults });

    // Store RAW results in cache
    let rawResultsWithMeta: ISearchResult | IPrometheusSearchResult = {
      ...rawResults,
      elapsedMs: inspectorRequest.getTime()!,
      fieldSchema: searchSource.getDataFrame()?.schema,
      profile: searchSource.getDataFrame()?.meta?.profile,
      frameMeta: searchSource.getDataFrame()?.meta,
      warnings: searchSource.getDataFrame()?.meta?.warnings,
    };

    if (isHistogramQuery && effectiveHistogramConfig) {
      rawResultsWithMeta = processRawResultsForHistogram(
        effectiveQuery,
        rawResultsWithMeta,
        effectiveHistogramConfig,
        // A source's own query returns HISTOGRAM_RESULT_COLUMNS, not Explore's SQL shape.
        !sourceHistogramBuilder && query.language === 'SQL'
      );
    }

    dispatch(setResults({ cacheKey, results: rawResultsWithMeta }));

    // The paths that return the raw response untouched never set hits.total,
    // so fall back to the row count rather than reporting NO_RESULTS.
    const hasResults = isHistogramQuery
      ? (rawResultsWithMeta.hits?.total || 0) > 0 ||
        (rawResultsWithMeta.hits?.hits?.length || 0) > 0
      : (rawResults.hits?.hits?.length || 0) > 0;

    dispatch(
      setIndividualQueryStatus({
        cacheKey,
        status: {
          status: hasResults ? QueryExecutionStatus.READY : QueryExecutionStatus.NO_RESULTS,
          startTime: queryStartTime,
          elapsedMs: inspectorRequest.getTime()!,
          error: undefined,
        },
      })
    );

    // Clean up completed query from active controllers
    activeQueryAbortControllers.delete(cacheKey);

    return rawResultsWithMeta;
  } catch (error: any) {
    // Replaced, or for a dataset the page no longer shows with statuses that are no longer its own.
    if (isSuperseded() || (isForAnotherDataset() && !ownsStatus())) {
      releaseController();
      return;
    }

    // Partial rows from a run that didn't finish aren't results.
    if (partialRowsShown) {
      dispatch(clearResultsByKey(cacheKey));
    }

    // Clean up aborted/failed query from active controllers
    activeQueryAbortControllers.delete(cacheKey);

    // Handle abort errors - reset query status to initial state. A run that failed after the page
    // moved to another dataset settles the same way: its error is about the previous selection.
    if ((error instanceof Error && error.name === 'AbortError') || isForAnotherDataset()) {
      dispatch(
        setIndividualQueryStatus({
          cacheKey,
          status: {
            status: QueryExecutionStatus.UNINITIALIZED,
            startTime: undefined,
            elapsedMs: undefined,
            error: undefined,
          },
        })
      );
      return;
    }

    let parsedError;
    try {
      parsedError = JSON.parse(error.body.message);
    } catch (parseError) {
      parsedError = {
        error: {
          reason: error.body?.message || error.message || 'Unknown Error',
          details: error.body?.error || error.message || 'An error occurred',
          type: error.name,
        },
      };
    }

    // if there is no avoidDispatchingError function, dispatch Error.
    // if there is that function, and it returns false, dispatch Error
    if (
      !avoidDispatchingError ||
      (avoidDispatchingError && !avoidDispatchingError(parsedError, cacheKey))
    ) {
      dispatch(
        setIndividualQueryStatus({
          cacheKey,
          status: {
            status: QueryExecutionStatus.ERROR,
            startTime: queryStartTime,
            elapsedMs: undefined,
            error: {
              error: error.body?.error || 'Unknown Error',
              message: {
                details: parsedError?.error?.details || 'Unknown Error',
                reason: parsedError?.error?.reason || 'Unknown Error',
                type: parsedError?.error?.type,
              },
              statusCode: error.body?.statusCode,
              originalErrorMessage: error.body?.message,
            },
          },
        })
      );
    }

    throw error;
  }
};

/**
 * Helper function to create SearchSource with common configuration
 */
export const createSearchSourceWithQuery = async (
  preparedQuery: any,
  dataView: DataView,
  services: ExploreServices,
  options: {
    includeHistogram?: boolean;
    customInterval?: string;
    sizeParam?: number;
  } = {}
) => {
  const { includeHistogram = false, customInterval, sizeParam } = options;
  const { uiSettings, data } = services;
  const size = sizeParam || uiSettings.get(SAMPLE_SIZE_SETTING);
  const filters = data.query.filterManager.getFilters();
  // Create new SearchSource for this query
  const searchSource = await services.data.search.searchSource.create();

  const timeRangeSearchSource = await data.search.searchSource.create();
  const { isDefault } = indexPatternUtils;
  if (isDefault(dataView)) {
    const timefilter = data.query.timefilter.timefilter;

    timeRangeSearchSource.setField('filter', () => {
      return timefilter.createFilter(dataView);
    });
  }

  searchSource.setParent(timeRangeSearchSource);
  const queryStringWithExecutedQuery = {
    ...data.query.queryString.getQuery(),
    query: preparedQuery.query,
    // When query profiling is enabled, ask the engine to profile this query so the response
    // reports whether it ran on the complex worker pool (see results.profile.isComplex). PPL-only:
    // only PPL runs on that pool, and this factory is shared, so sending the field on other
    // languages (e.g. SQL) is meaningless and can affect engine selection on some backends.
    ...(services.queryProfilingEnabled && preparedQuery.language === 'PPL'
      ? { profile: true }
      : {}),
  };

  searchSource.setFields({
    index: dataView,
    size,
    query: queryStringWithExecutedQuery || null,
    highlightAll: true,
    version: true,
    filter: filters,
  });

  if (!includeHistogram || !dataView.timeFieldName || !customInterval) {
    return searchSource;
  }

  // Add histogram aggregations if requested and time-based
  // @ts-expect-error TS2554 TODO(ts-error): fixme
  const histogramConfigs = createHistogramConfigs(dataView, customInterval, services.data);
  if (histogramConfigs) {
    searchSource.setField('aggs', histogramConfigs.toDsl());
  }

  return searchSource;
};

/**
 * Execute histogram query with aggregations (pure query execution)
 */
export const executeHistogramQuery = createAsyncThunk<
  any,
  {
    services: ExploreServices;
    cacheKey: string;
    queryString: string;
    interval?: string;
  },
  { state: RootState }
>('query/executeHistogramQuery', async (params, thunkAPI) => {
  const { queryString } = params;
  return executeQueryBase(
    {
      ...params,
      includeHistogram: false,
      queryString,
      isHistogramQuery: true,
    },
    thunkAPI
  );
});

/**
 * Execute tab query without aggregations (pure query execution)
 */
export const executeTabQuery = createAsyncThunk<
  any,
  {
    services: ExploreServices;
    cacheKey: string;
    queryString: string;
  },
  { state: RootState }
>('query/executeTabQuery', async (params, thunkAPI) => {
  const { services } = params;
  const { getState } = thunkAPI;

  // A tab whose `prepareQuery` cannot yet build a query returns an empty string
  // (see the patterns tab in `register_tabs`). Executing that would send an empty
  // query to the backend and cache the response under an empty key, so skip it and
  // leave the tab uninitialized until the tab can produce a real query.
  //
  // Gated on cacheKey alone: most callers pass the same value for both, but the
  // BRAIN retry in `register_tabs` deliberately passes a queryString that differs
  // from its cacheKey, and that path should keep running.
  if (!params.cacheKey) {
    return;
  }

  /**
   * below activeTabCustomQueryErrorHandler logic to be removed when datasets
   * contain information about query engine versions
   */
  let activeTabCustomQueryErrorHandler;
  const activeTabId = getState().ui.activeTabId;
  if (activeTabId) {
    const activeTab = services.tabRegistry.getTab(activeTabId);
    if (activeTab?.handleQueryError) {
      activeTabCustomQueryErrorHandler = activeTab.handleQueryError;
    }
  }

  const queryBaseResult = executeQueryBase(
    {
      ...params,
      includeHistogram: false, // Tab-specific flag
      interval: undefined, // Tabs don't need intervals
      avoidDispatchingError: activeTabCustomQueryErrorHandler,
    },
    thunkAPI
  );

  return queryBaseResult;
});

/**
 * Execute bucket count query for aggregation queries.
 * Appends | stats count() to get the total number of buckets without fetch_size limiting.
 * Returns a single row with the count value.
 *
 * Errors are silently suppressed because this is a supplementary query — if it fails
 * (e.g. unsupported syntax, bad field), the table and histogram should still render
 * normally. On failure, a terminal NO_RESULTS status is dispatched so the query status
 * doesn't get stuck at LOADING.
 */
export const executeBucketCountQuery = createAsyncThunk<
  any,
  {
    services: ExploreServices;
    cacheKey: string;
    queryString: string;
  },
  { state: RootState }
>('query/executeBucketCountQuery', async (params, thunkAPI) => {
  const { dispatch } = thunkAPI;
  const { cacheKey } = params;
  try {
    return await executeQueryBase(
      {
        ...params,
        includeHistogram: false,
        interval: undefined,
        avoidDispatchingError: () => true,
      },
      thunkAPI
    );
  } catch {
    // Silently swallow — this is a supplementary query. Dispatch a terminal status
    // so the query doesn't stay stuck at LOADING in queryStatusMap.
    dispatch(
      setIndividualQueryStatus({
        cacheKey,
        status: {
          status: QueryExecutionStatus.NO_RESULTS,
          startTime: undefined,
          elapsedMs: undefined,
          error: undefined,
        },
      })
    );
    return undefined;
  }
});

/**
 * Execute data table query without aggregations
 */
export const executeDataTableQuery = createAsyncThunk<
  any,
  {
    services: ExploreServices;
    cacheKey: string;
    queryString: string;
  },
  { state: RootState }
>('query/executeDataTableQuery', async (params, thunkAPI) => {
  return executeQueryBase(
    {
      ...params,
      includeHistogram: false, // Data table doesn't need histogram
      interval: undefined, // Data table doesn't need intervals
    },
    thunkAPI
  );
});

/**
 * Helper function to transform aggregation results into chart data
 */
function transformAggregationToChartData(results: any, indexPattern: any): ChartData | undefined {
  if (!results.aggregations || !results.aggregations.histogram) {
    return undefined;
  }

  const buckets = results.aggregations.histogram.buckets;

  // Calculate interval from buckets
  let intervalMs = 0;
  if (buckets.length > 1) {
    intervalMs = buckets[1].key - buckets[0].key;
  }

  // Create interval duration
  const interval = moment.duration(intervalMs);

  // Get min/max from buckets
  const minTime = buckets.length > 0 ? moment(buckets[0].key) : moment();
  const maxTime = buckets.length > 0 ? moment(buckets[buckets.length - 1].key) : moment();

  // Create chart data structure that matches Discover's Chart interface
  return {
    values: buckets.map((bucket: any) => ({
      x: bucket.key,
      y: bucket.doc_count,
    })),
    xAxisOrderedValues: buckets.map((bucket: any) => bucket.key),
    xAxisFormat: { id: 'date', params: { pattern: 'YYYY-MM-DD HH:mm' } },
    xAxisLabel: indexPattern.timeFieldName || 'Time',
    yAxisLabel: 'Count',
    ordered: {
      date: true,
      interval,
      intervalOpenSearchUnit: 'ms',
      intervalOpenSearchValue: intervalMs,
      min: minTime,
      max: maxTime,
    },
  };
}
