/*
 * SPDX-License-Identifier: Apache-2.0
 *
 * The OpenSearch Contributors require contributions made to
 * this file be licensed under the Apache-2.0 license or a
 * compatible open source license.
 *
 * Any modifications Copyright OpenSearch Contributors. See
 * GitHub history for details.
 */

/*
 * Licensed to Elasticsearch B.V. under one or more contributor
 * license agreements. See the NOTICE file distributed with
 * this work for additional information regarding copyright
 * ownership. Elasticsearch B.V. licenses this file to you under
 * the Apache License, Version 2.0 (the "License"); you may
 * not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *    http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing,
 * software distributed under the License is distributed on an
 * "AS IS" BASIS, WITHOUT WARRANTIES OR CONDITIONS OF ANY
 * KIND, either express or implied.  See the License for the
 * specific language governing permissions and limitations
 * under the License.
 */

import { Plugin, CoreSetup, CoreStart, PluginInitializerContext } from 'src/core/public';
import { BehaviorSubject } from 'rxjs';
import { ISearchSetup, ISearchStart, SearchEnhancements } from './types';

import { handleResponse } from './fetch';
import {
  IOpenSearchSearchRequest,
  IOpenSearchSearchResponse,
  IOpenSearchDashboardsSearchRequest,
  IOpenSearchDashboardsSearchResponse,
  ISearchGeneric,
  ISearchOptions,
  SearchSourceService,
  SearchSourceDependencies,
} from '../../common/search';
import { getCallMsearch } from './legacy';
import { AggsService, AggsStartDependencies } from './aggs';
import { IndexPatternsContract } from '../index_patterns/index_patterns';
import { ISearchInterceptor, SearchInterceptor } from './search_interceptor';
import { SearchUsageCollector, createUsageCollector } from './collectors';
import { UsageCollectionSetup } from '../../../usage_collection/public';
import { opensearchdsl, opensearchRawResponse } from './expressions';
import { ExpressionsSetup } from '../../../expressions/public';
import { ConfigSchema } from '../../config';
import {
  SHARD_DELAY_AGG_NAME,
  getShardDelayBucketAgg,
} from '../../common/search/aggs/buckets/shard_delay';
import { aggShardDelay } from '../../common/search/aggs/buckets/shard_delay_fn';
import {
  DataFrameService,
  IDataFrame,
  IDataFrameResponse,
  createDataFrameCache,
} from '../../common/data_frames';
import { getQueryService, getSavedObjects } from '../services';
import { UI_SETTINGS } from '../../common';

/** @internal */
export interface SearchServiceSetupDependencies {
  expressions: ExpressionsSetup;
  usageCollection?: UsageCollectionSetup;
}

/** @internal */
export interface SearchServiceStartDependencies {
  fieldFormats: AggsStartDependencies['fieldFormats'];
  indexPatterns: IndexPatternsContract;
}

export class SearchService implements Plugin<ISearchSetup, ISearchStart> {
  private readonly aggsService = new AggsService();
  private readonly searchSourceService = new SearchSourceService();
  private readonly dfCache = createDataFrameCache();
  private searchInterceptor!: ISearchInterceptor;
  private defaultSearchInterceptor!: ISearchInterceptor;
  private usageCollector?: SearchUsageCollector;
  private dataFrame$ = new BehaviorSubject<IDataFrame | undefined>(undefined);

  constructor(private initializerContext: PluginInitializerContext<ConfigSchema>) {}

  public setup(
    { http, getStartServices, notifications, uiSettings }: CoreSetup,
    { expressions, usageCollection }: SearchServiceSetupDependencies
  ): ISearchSetup {
    this.usageCollector = createUsageCollector(getStartServices, usageCollection);

    /**
     * A global object that intercepts all searches and provides convenience methods for cancelling
     * all pending search requests, as well as getting the number of pending search requests.
     */
    this.searchInterceptor = new SearchInterceptor({
      toasts: notifications.toasts,
      http,
      uiSettings,
      startServices: getStartServices(),
      usageCollector: this.usageCollector!,
    });
    this.defaultSearchInterceptor = this.searchInterceptor;

    expressions.registerFunction(opensearchdsl);
    expressions.registerType(opensearchRawResponse);

    const aggs = this.aggsService.setup({
      registerFunction: expressions.registerFunction,
      uiSettings,
    });

    if (this.initializerContext.config.get().search.aggs.shardDelay.enabled) {
      aggs.types.registerBucket(SHARD_DELAY_AGG_NAME, getShardDelayBucketAgg);
      expressions.registerFunction(aggShardDelay);
    }

    const dfService: DataFrameService = {
      get: () => {
        const df = this.dfCache.get();
        this.dataFrame$.next(df);
        return df;
      },
      set: (dataFrame: IDataFrame) => {
        this.dfCache.set(dataFrame);
      },
      clear: () => {
        if (this.dfCache.get() === undefined) return;
        this.dfCache.clear();
        this.dataFrame$.next(undefined);
      },
      df$: this.dataFrame$,
    };

    return {
      aggs,
      usageCollector: this.usageCollector!,
      __enhance: (enhancements: SearchEnhancements) => {
        this.searchInterceptor = enhancements.searchInterceptor;
      },
      getDefaultSearchInterceptor: () => this.defaultSearchInterceptor,
      df: dfService,
    };
  }

  // Get language id from the request if available. QueryStringManager returns
  // the global language id, which won't work in dashboard with different
  // visualizations.
  private getLanguageId(request: Parameters<ISearchStart['search']>[0]): string | undefined {
    if (request.params?.body?.query?.queries?.[0]?.language)
      return request.params.body.query.queries[0].language;
    if (request.params?.body?.query?.bool) return 'kuery';
  }

  public start(
    { application, http, notifications, uiSettings }: CoreStart,
    { fieldFormats, indexPatterns }: SearchServiceStartDependencies
  ): ISearchStart {
    const search = ((request, options) => {
      const isEnhancedEnabled = uiSettings.get(UI_SETTINGS.QUERY_ENHANCEMENTS_ENABLED);
      if (isEnhancedEnabled && !options?.strategy) {
        const queryStringManager = getQueryService().queryString;
        const languageService = queryStringManager.getLanguageService();
        const appLanguage = queryStringManager.getQuery().language;
        const language = this.getLanguageId(request) || appLanguage;
        const languageConfig = languageService.getLanguage(language);
        // The field overrides (whether fields can be filtered, sorted or visualized) apply to the
        // whole app, so they follow the app's query language. A request in another language, such
        // as a dashboard panel's, uses that language's search but leaves them alone; otherwise the
        // last panel to search would decide which fields every panel and the dashboard's filter
        // editor can use.
        languageService.setUiOverridesByUserQueryLanguage(appLanguage);

        if (languageConfig) {
          return languageConfig.search.search(request, options);
        }
      }

      return this.defaultSearchInterceptor.search(request, options);
    }) as ISearchGeneric;

    const loadingCount$ = new BehaviorSubject(0);
    http.addLoadingCountSource(loadingCount$);
    const dfService: DataFrameService = {
      get: () => {
        const df = this.dfCache.get();
        this.dataFrame$.next(df);
        return df;
      },
      set: (dataFrame: IDataFrame) => {
        this.dfCache.set(dataFrame);
      },
      clear: () => {
        if (this.dfCache.get() === undefined) return;
        this.dfCache.clear();
        this.dataFrame$.next(undefined);
      },
      df$: this.dataFrame$,
    };

    const searchSourceDependencies: SearchSourceDependencies = {
      getConfig: uiSettings.get.bind(uiSettings),
      search: <
        SearchStrategyRequest extends IOpenSearchDashboardsSearchRequest = IOpenSearchSearchRequest,
        SearchStrategyResponse extends IOpenSearchDashboardsSearchResponse | IDataFrameResponse =
          IOpenSearchSearchResponse,
      >(
        request: SearchStrategyRequest,
        options: ISearchOptions
      ) => {
        return search(request, options).toPromise() as Promise<SearchStrategyResponse>;
      },
      onResponse: handleResponse,
      legacy: {
        callMsearch: getCallMsearch({ http }),
        loadingCount$,
      },
      df: dfService,
      // Centralized hook so `createSearchSource` can prime the index-pattern cache
      // for non-INDEX_PATTERN datasets (INDEXES, S3, Prometheus, etc.) that have no
      // backing saved object. Used by Discover, the Explore embeddable factory, and
      // any other consumer of `searchSource.create()`.
      hydrateDataset: async (dataset) => {
        const datasetService = getQueryService().queryString.getDatasetService();
        await datasetService.cacheDataset(dataset, {
          uiSettings,
          savedObjects: getSavedObjects(),
          notifications,
          http,
          // `data` is only used by cacheDataset's non-default branch (dataViews.create);
          // the default path we hit here doesn't need it, so omit to avoid a
          // circular reference through DataPublicPluginStart.
        } as any);
      },
    };

    return {
      aggs: this.aggsService.start({ fieldFormats, uiSettings }),
      search,
      showError: (e: Error) => {
        this.searchInterceptor.showError(e);
      },
      searchSource: this.searchSourceService.start(indexPatterns, searchSourceDependencies),
      __enhance: (enhancements: SearchEnhancements) => {
        this.searchInterceptor = enhancements.searchInterceptor;
      },
      getDefaultSearchInterceptor: () => this.defaultSearchInterceptor,
      df: dfService,
    };
  }

  public stop() {
    this.aggsService.stop();
    this.searchSourceService.stop();
  }
}
