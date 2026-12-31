/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { trimEnd } from 'lodash';
import { v4 as uuidv4 } from 'uuid';
import { from, Observable } from 'rxjs';
import { first, switchMap } from 'rxjs/operators';
import {
  formatTimePickerDate,
  getDataSourceEngineCapabilities,
  getPPLSourceTimeFieldChecker,
  canAppendPPLDefaultSort,
  getPPLTimeFilterTargets,
  isPPLMultiDatasetQuery,
  maskPPLBracketsAndStrings,
  PPLPatternsMode,
  Query,
  TimeBounds,
  UI_SETTINGS,
} from '../../../data/common';
import {
  DataPublicPluginStart,
  IndexPatternsContract,
  IOpenSearchDashboardsSearchRequest,
  IOpenSearchDashboardsSearchResponse,
  ISearchOptions,
  patternsModeCache,
  SearchInterceptor,
  SearchInterceptorDeps,
} from '../../../data/public';
import {
  API,
  DATASET,
  EnhancedFetchContext,
  fetch,
  isPPLSearchQuery,
  QueryAggConfig,
  queryEndsWithHead,
  SEARCH_STRATEGY,
} from '../../common';
import { QueryEnhancementsPluginStartDependencies } from '../types';
import { IUiSettingsClient } from '../../../../core/public';
import { PPLFilterUtils } from './filters';
import {
  hasPPLIntervalMacros,
  interpolatePPLIntervalMacros,
  resolveAutoPPLInterval,
} from './ppl_interval_macros';

export const DEFAULT_PPL_ASYNC_HEAD_SIZE = 10000;

export class PPLSearchInterceptor extends SearchInterceptor {
  private static readonly filterManagerSupportedAppNames = ['dashboards'];

  protected queryService!: DataPublicPluginStart['query'];
  protected aggsService!: DataPublicPluginStart['search']['aggs'];
  private uiSettings!: IUiSettingsClient;
  private indexPatterns!: IndexPatternsContract;

  constructor(deps: SearchInterceptorDeps) {
    super(deps);

    deps.startServices.then(([coreStart, depsStart]) => {
      this.queryService = (depsStart as QueryEnhancementsPluginStartDependencies).data.query;
      this.aggsService = (depsStart as QueryEnhancementsPluginStartDependencies).data.search.aggs;
      this.uiSettings = coreStart.uiSettings;
      this.indexPatterns = (
        depsStart as QueryEnhancementsPluginStartDependencies
      ).data.indexPatterns;
    });
  }

  protected runSearch(
    request: IOpenSearchDashboardsSearchRequest,
    signal?: AbortSignal,
    strategy?: string
  ): Observable<IOpenSearchDashboardsSearchResponse> {
    const { id, ...searchRequest } = request;
    const isAsync = strategy === SEARCH_STRATEGY.PPL_ASYNC;
    const context: EnhancedFetchContext = {
      http: this.deps.http,
      path: trimEnd(`${API.SEARCH}/${strategy}`),
      signal,
      body: {
        pollQueryResultsParams: request.params?.pollQueryResultsParams,
        timeRange: request.params?.body?.timeRange,
        ...(!isAsync && { queryId: uuidv4() }),
        // Only the plain PPL strategy honors a requested row limit; async and custom strategies
        // do not implement it.
        ...(strategy === SEARCH_STRATEGY.PPL &&
          request.params?.body?.fetchSize && { fetchSize: request.params.body.fetchSize }),
      },
    };

    return from(this.buildQuery(request)).pipe(
      switchMap(async (query) => ({
        query,
        patternsDefaultMode: await this.resolvePatternsDefaultMode(query),
      })),
      switchMap(({ query, patternsDefaultMode }) =>
        fetch(
          context,
          this.appendDefaultSort(query, patternsDefaultMode),
          this.getAggConfig(searchRequest, query)
        )
      )
    );
  }

  public search(request: IOpenSearchDashboardsSearchRequest, options: ISearchOptions) {
    const dataset = this.getQuery(request).dataset;
    const datasetType = dataset?.type;
    let strategy = datasetType === DATASET.S3 ? SEARCH_STRATEGY.PPL_ASYNC : SEARCH_STRATEGY.PPL;

    if (datasetType) {
      const datasetTypeConfig = this.queryService.queryString
        .getDatasetService()
        .getType(datasetType);
      strategy = datasetTypeConfig?.getSearchOptions?.(dataset).strategy ?? strategy;

      if (
        dataset?.timeFieldName &&
        datasetTypeConfig?.languageOverrides?.PPL?.hideDatePicker === false
      ) {
        // If hideDatePicker is false, pass time filters to search strategy to insert them.
        request.params = {
          ...request.params,
          body: {
            ...request.params.body,
            timeRange: this.queryService.timefilter.timefilter.getTime(),
          },
        };
      }
    }

    return this.runSearch(request, options.abortSignal, strategy);
  }

  private getQuery(request: IOpenSearchDashboardsSearchRequest): Query {
    // Use query from request if available, otherwise fall back to queryStringManager
    return request.params?.body?.query?.queries?.[0] || this.queryService.queryString.getQuery();
  }

  /**
   * Replaces `$__interval` with actual time interval.
   * This implementation follows the interval Explore's histogram uses for "Auto"  over the request's time range (else the global one)
   * so `span(@timestamp, $__interval)` follows the time picker. Left as is when the range can't be read.
   *
   * A user-defined dashboard variable named `__interval` wins: callers interpolate variables before
   * the search, and an unknown variable keeps its placeholder, so only an undefined `$__interval` is still here.
   */
  private interpolateIntervalVar(query: Query, request: IOpenSearchDashboardsSearchRequest): Query {
    if (typeof query.query !== 'string' || !hasPPLIntervalMacros(query.query)) return query;
    const timeRange =
      request.params?.body?.timeRange ?? this.queryService.timefilter.timefilter.getTime();
    const interval = resolveAutoPPLInterval(timeRange, this.uiSettings);
    return interval
      ? { ...query, query: interpolatePPLIntervalMacros(query.query, interval) }
      : query;
  }

  private async buildQuery(request: IOpenSearchDashboardsSearchRequest, options?: any) {
    const query = this.interpolateIntervalVar(this.getQuery(request), request);
    // Only append filters if query is running search command (e.g. not describe command). A
    // multisearch or union query reads datasets of its own, so the time filter goes into each of
    // them instead (see PPLFilterUtils.insertWhereCommand).
    const isSearch = isPPLSearchQuery(query);
    const isMultiDataset =
      !isSearch && typeof query.query === 'string' && isPPLMultiDatasetQuery(query.query);
    if (!isSearch && !isMultiDataset) return query;
    const queryString = query.query as string;

    const whereCommands: string[] = [];

    const skipFilters = request.params?.body?.skipFilters;

    const appId = await this.application.currentAppId$.pipe(first()).toPromise();
    if (
      // Dashboard filters stay limited to search queries, as before.
      isSearch &&
      !skipFilters &&
      appId &&
      PPLSearchInterceptor.filterManagerSupportedAppNames.includes(appId)
    ) {
      const filters = this.queryService.filterManager.getFilters();
      const index = request.params?.index
        ? this.indexPatterns.getByTitle(request.params.index, true)
        : undefined;

      const whereCommand = PPLFilterUtils.convertFiltersToWhereClause(
        filters,
        index,
        this.uiSettings.get(UI_SETTINGS.COURIER_IGNORE_FILTER_IF_FIELD_NOT_IN_INDEX)
      );
      whereCommands.push(whereCommand);
    }

    const datasetService = this.queryService.queryString.getDatasetService();
    const dataset = query.dataset;

    // Check if skipTimeFilter is set in the search request fields
    const skipTimeFilter = request.params?.body?.skipTimeFilter;

    // Resolved even when skipTimeFilter is set: appendDefaultSort reads the cached answer, and a
    // time sort on a source without the field fails just like the filter would. For multisearch
    // and union the same question is asked per dataset, and only the datasets that lack the field
    // are left unfiltered.
    const sourceLacksTimeField = isSearch ? await this.sourceLacksTimeField(query) : false;
    const datasetsLackingTimeField = isMultiDataset
      ? await this.datasetsLackingTimeField(query)
      : new Set<string>();

    let timeBounds: TimeBounds | undefined;
    let timeClause: string | undefined;

    if (
      dataset &&
      dataset.timeFieldName &&
      !skipTimeFilter && // Skip time filters if skipTimeFilter is true
      // Skip the time filter only when source= names an index that lacks the dataset's time field
      // (e.g. a lookup); filtering on it would fail with `field not found`. Another index that has
      // the field (logs-b on dataset logs-a, an alias, a remote cluster) keeps the date picker.
      !sourceLacksTimeField &&
      // Skip adding time filters if hideDatePicker is false. Let search strategy insert time filters.
      datasetService.getType(dataset.type)?.languageOverrides?.PPL?.hideDatePicker !== false
    ) {
      // Prefer an explicit time range passed and fall back to the global timefilter.
      const timeRange =
        request.params?.body?.timeRange ?? this.queryService.timefilter.timefilter.getTime();
      // One call for both: a relative range such as `now-15m` resolves to a different millisecond on
      // every parse, so asking twice would let the clause and the hint describe different windows.
      const { clause, bounds } = PPLFilterUtils.getTimeFilter(
        dataset.timeFieldName,
        timeRange,
        dataset.dataSource?.engineType ?? dataset.dataSource?.type
      );
      timeClause = clause;
      whereCommands.push(clause);
      // The same window out of band, so the engine can skip indices that cannot hold data in it. A
      // hint only -- the clause above still filters, and the engine narrows just the outermost
      // source, which is the one this clause constrains. Off switch because skipping indices narrows
      // the merged mapping too, so a field only the skipped indices map stops resolving. Whether the
      // cluster acts on them is its own call, via plugins.query.pruning.enabled -- on by default
      // from 3.9; a cluster older than that has no such setting and ignores these fields outright.
      // Not sent for multisearch or union: their datasets are not the outermost source, so the
      // engine does not narrow them, and the clause in each dataset does the filtering.
      if (
        isSearch &&
        (this.uiSettings?.get(UI_SETTINGS.QUERY_ENHANCEMENTS_INDEX_PRUNING, true) ?? true)
      ) {
        timeBounds = bounds;
      }
    }
    const queryWithFilters = isMultiDataset
      ? timeClause
        ? PPLFilterUtils.insertWhereCommand(queryString, timeClause, (target) =>
            datasetsLackingTimeField.has(target)
          )
        : queryString
      : whereCommands.reduce(
          (current, whereCommand) => PPLFilterUtils.insertWhereCommand(current, whereCommand),
          queryString
        );

    const finalQuery =
      query.dataset?.type === DATASET.S3 && !queryEndsWithHead(queryWithFilters)
        ? `${queryWithFilters} | head ${DEFAULT_PPL_ASYNC_HEAD_SIZE}`
        : queryWithFilters;

    return {
      ...query,
      query: finalQuery,
      ...(timeBounds && {
        time_field: timeBounds.timeField,
        start_time: timeBounds.start,
        end_time: timeBounds.end,
      }),
    };
  }

  /**
   * Whether the query's `source=` names an index that lacks the dataset's time field. Shared with
   * Explore's non-time-series detection via the data plugin, so both reach the same verdict for a
   * query. Resolves false (apply the time filter) when it cannot tell, including when the index
   * patterns service is not available yet.
   */
  private async sourceLacksTimeField(query: Query): Promise<boolean> {
    if (!this.indexPatterns || !query.dataset?.timeFieldName) return false;
    return getPPLSourceTimeFieldChecker(this.indexPatterns).sourceLacksTimeField(
      typeof query.query === 'string' ? query.query : '',
      query.dataset
    );
  }

  /**
   * The cluster's default `patterns` mode for the query's data source. Only fetched (once per data
   * source) when the query has a `patterns` command without an explicit `mode=`; undefined when
   * unknown.
   */
  private resolvePatternsDefaultMode(query: Query): Promise<PPLPatternsMode | undefined> {
    if (!isPPLSearchQuery(query)) {
      return Promise.resolve(undefined);
    }
    return patternsModeCache.ensure(
      this.deps.http,
      maskPPLBracketsAndStrings(query.query),
      query.dataset?.dataSource?.id
    );
  }

  /**
   * The datasets of a multisearch or union query (as returned by `getPPLTimeFilterTargets`) whose
   * `source=` lacks the dataset's time field, so that only they skip the time filter. Same lookup
   * and caching as {@link sourceLacksTimeField}, but also for a name the dataset pattern covers;
   * an unknown answer applies the filter.
   */
  private async datasetsLackingTimeField(query: Query): Promise<Set<string>> {
    const lacking = new Set<string>();
    if (!this.indexPatterns || !query.dataset?.timeFieldName || typeof query.query !== 'string') {
      return lacking;
    }
    const checker = getPPLSourceTimeFieldChecker(this.indexPatterns);
    const targets = getPPLTimeFilterTargets(query.query);
    // Each dataset names its own index, so ask even when the dataset pattern covers the name: a
    // lookup index under the same pattern still lacks the time field.
    const answers = await Promise.all(
      targets.map((target) =>
        checker.sourceLacksTimeField(target, query.dataset, { checkCoveredSource: true })
      )
    );
    targets.forEach((target, i) => {
      if (answers[i]) lacking.add(target);
    });
    return lacking;
  }

  /**
   * Appends a default descending sort on the time field to match legacy Discover behavior,
   * unless the query already sorts, aggregates, projects specific fields, or limits results.
   * Applied only to the results query, not to the histogram aggregation query.
   */
  private appendDefaultSort(query: Query, patternsDefaultMode?: PPLPatternsMode): Query {
    if (
      !isPPLSearchQuery(query) ||
      !query.dataset?.timeFieldName ||
      // Don't sort on the dataset time field when the source lacks it. buildQuery has already
      // resolved this for the same source, so the synchronous cached answer is available; an
      // unknown answer (failed lookup) keeps the sort, matching the filter's apply-on-error.
      (this.indexPatterns &&
        getPPLSourceTimeFieldChecker(this.indexPatterns).peek(
          typeof query.query === 'string' ? query.query : '',
          query.dataset
        ) === true) ||
      !canAppendPPLDefaultSort(query.query, { patternsDefaultMode })
    ) {
      return query;
    }

    return {
      ...query,
      query: `${query.query} | sort - \`${query.dataset.timeFieldName}\``,
    };
  }

  // PPL aggregations are not in use for the histogram anymore
  private getAggConfig(request: IOpenSearchDashboardsSearchRequest, query: Query) {
    const { aggs } = request.params.body;
    if (!aggs || !query.dataset || !query.dataset.timeFieldName) return;

    // Some engines (e.g. legacy Elasticsearch / Open Distro) have no `span()` grouping expression in
    // the PPL `stats` by-clause, so the histogram aggregation query fails to parse. Skip emitting the
    // agg config for those engines; the main query still runs.
    const engineType = query.dataset.dataSource?.engineType ?? query.dataset.dataSource?.type;
    if (!getDataSourceEngineCapabilities(engineType).supportsPplSpan) return;

    const aggsConfig: QueryAggConfig = {};
    const { fromDate, toDate } = formatTimePickerDate(
      this.queryService.timefilter.timefilter.getTime(),
      'YYYY-MM-DD HH:mm:ss.SSS'
    );
    Object.entries(aggs as Record<number, any>).forEach(([key, value]) => {
      const aggTypeKeys = Object.keys(value);
      if (aggTypeKeys.length === 0) {
        return aggsConfig;
      }
      const aggTypeKey = aggTypeKeys[0];
      if (aggTypeKey === 'date_histogram') {
        aggsConfig[aggTypeKey] = {
          ...value[aggTypeKey],
        };
        aggsConfig.qs = {
          [key]: `${query.query} | stats count() by span(${query.dataset!.timeFieldName}, ${
            value[aggTypeKey].fixed_interval ??
            value[aggTypeKey].calendar_interval ??
            this.aggsService.calculateAutoTimeExpression({
              from: fromDate,
              to: toDate,
              mode: 'absolute',
            })
          })`,
        };
      }
    });

    return aggsConfig;
  }
}
