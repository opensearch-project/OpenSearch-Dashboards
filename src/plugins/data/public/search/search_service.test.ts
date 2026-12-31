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

import { of } from 'rxjs';
import { coreMock } from '../../../../core/public/mocks';
import { CoreSetup, CoreStart } from '../../../../core/public';

import { SearchService, SearchServiceSetupDependencies } from './search_service';
import {
  DataStorage,
  IndexPatternField,
  IOpenSearchDashboardsSearchRequest,
  setOverrides as setFieldOverrides,
  UI_SETTINGS,
} from '../../common';
import { LanguageService } from '../query/query_string/language_service';
import { setQueryService } from '../services';
import { ISearchStart } from './types';

describe('Search service', () => {
  let searchService: SearchService;
  let mockCoreSetup: MockedKeys<CoreSetup>;
  let mockCoreStart: MockedKeys<CoreStart>;
  const initializerContext = coreMock.createPluginInitializerContext();
  initializerContext.config.get = jest.fn().mockReturnValue({
    search: { aggs: { shardDelay: { enabled: false } } },
  });

  beforeEach(() => {
    mockCoreSetup = coreMock.createSetup();
    mockCoreStart = coreMock.createStart();
    searchService = new SearchService(initializerContext);
  });

  describe('setup()', () => {
    it('exposes proper contract', async () => {
      const setup = searchService.setup(mockCoreSetup, {
        packageInfo: { version: '8' },
        expressions: { registerFunction: jest.fn(), registerType: jest.fn() },
      } as unknown as SearchServiceSetupDependencies);
      expect(setup).toHaveProperty('aggs');
      expect(setup).toHaveProperty('usageCollector');
      expect(setup).toHaveProperty('__enhance');
    });
  });

  describe('start()', () => {
    it('exposes proper contract', async () => {
      const start = searchService.start(mockCoreStart, {
        fieldFormats: {},
        indexPatterns: {},
      } as any);
      expect(start).toHaveProperty('aggs');
      expect(start).toHaveProperty('search');
      expect(start).toHaveProperty('searchSource');
    });
  });

  describe('getLanguageId', () => {
    const getLanguageId = (request: IOpenSearchDashboardsSearchRequest) => {
      return (searchService as any).getLanguageId(request);
    };

    it('returns language from query.queries[0].language when available', () => {
      const request = {
        params: { body: { query: { queries: [{ language: 'PPL' }] } } },
      } as IOpenSearchDashboardsSearchRequest;

      expect(getLanguageId(request)).toBe('PPL');
    });

    it('returns "kuery" when query.bool is present', () => {
      const request = {
        params: { body: { query: { bool: { must: [] } } } },
      } as IOpenSearchDashboardsSearchRequest;

      expect(getLanguageId(request)).toBe('kuery');
    });

    it('returns undefined when neither query.queries[0].language nor query.bool is present', () => {
      const request = { params: { body: { query: {} } } } as IOpenSearchDashboardsSearchRequest;

      expect(getLanguageId(request)).toBeUndefined();
    });

    it('returns undefined when request.params.body.query has empty queries array', () => {
      const request = {
        params: { body: { query: { queries: [] } } },
      } as IOpenSearchDashboardsSearchRequest;

      expect(getLanguageId(request)).toBeUndefined();
    });
  });

  describe('search() with query enhancements', () => {
    let languages: Record<string, { search: { search: jest.Mock } }>;
    let languageService: { getLanguage: jest.Mock; setUiOverridesByUserQueryLanguage: jest.Mock };
    let search: ISearchStart['search'];

    beforeEach(() => {
      const languageWithSearch = () => ({ search: { search: jest.fn().mockReturnValue(of({})) } });
      languages = { kuery: languageWithSearch(), PROMQL: languageWithSearch() };
      languageService = {
        getLanguage: jest.fn((id: string) => languages[id]),
        setUiOverridesByUserQueryLanguage: jest.fn(),
      };
      // The app (a dashboard, say) queries in DQL.
      setQueryService({
        queryString: {
          getQuery: () => ({ query: '', language: 'kuery' }),
          getLanguageService: () => languageService,
        },
      } as any);
      mockCoreStart.uiSettings.get.mockImplementation(
        (key: string) => key === UI_SETTINGS.QUERY_ENHANCEMENTS_ENABLED
      );
      ({ search } = searchService.start(mockCoreStart, {
        fieldFormats: {},
        indexPatterns: {},
      } as any));
    });

    afterEach(() => {
      setQueryService(undefined as any);
    });

    it("runs a request in its own language but keeps the app language's field overrides", () => {
      // A panel's query in another language than the app's
      const request = {
        params: { body: { query: { queries: [{ query: 'up', language: 'PROMQL' }] } } },
      } as IOpenSearchDashboardsSearchRequest;

      search(request);

      expect(languages.PROMQL.search.search).toHaveBeenCalledWith(request, undefined);
      expect(languages.kuery.search.search).not.toHaveBeenCalled();
      expect(languageService.setUiOverridesByUserQueryLanguage).toHaveBeenCalledWith('kuery');
      expect(languageService.setUiOverridesByUserQueryLanguage).not.toHaveBeenCalledWith('PROMQL');
    });

    it('runs a request without a language of its own in the app language', () => {
      const request = { params: {} } as IOpenSearchDashboardsSearchRequest;

      search(request);

      expect(languages.kuery.search.search).toHaveBeenCalledWith(request, undefined);
      expect(languageService.setUiOverridesByUserQueryLanguage).toHaveBeenCalledWith('kuery');
    });

    it('leaves a field filterable after a search in a language whose fields are not', () => {
      const realLanguageService = new LanguageService(
        { search: jest.fn() } as any,
        { get: jest.fn(), set: jest.fn(), remove: jest.fn() } as unknown as DataStorage
      );
      const promqlSearch = jest.fn().mockReturnValue(of({}));
      realLanguageService.registerLanguage({
        id: 'PROMQL',
        title: 'PromQL',
        search: { search: promqlSearch },
        fields: { sortable: false, filterable: false, visualizable: false },
      } as any);
      setQueryService({
        queryString: {
          getQuery: () => ({ query: '', language: 'kuery' }),
          getLanguageService: () => realLanguageService,
        },
      } as any);
      const field = new IndexPatternField(
        { name: 'host', type: 'string', searchable: true, aggregatable: true } as any,
        'host'
      );

      try {
        // The PromQL field settings do make the field unfilterable when they apply
        realLanguageService.setUiOverridesByUserQueryLanguage('PROMQL');
        expect(field.filterable).toBe(false);
        realLanguageService.setUiOverridesByUserQueryLanguage('kuery');

        search({
          params: { body: { query: { queries: [{ query: 'up', language: 'PROMQL' }] } } },
        } as IOpenSearchDashboardsSearchRequest);

        expect(promqlSearch).toHaveBeenCalledTimes(1);
        expect(field.filterable).toBe(true);
        expect(field.visualizable).toBe(true);
      } finally {
        setFieldOverrides(undefined);
      }
    });
  });
});
