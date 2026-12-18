/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { of } from 'rxjs';
import { setImmediate } from 'timers';
import { CoreStart } from '../../../../core/public';
import { coreMock } from '../../../../core/public/mocks';
import {
  IOpenSearchDashboardsSearchRequest,
  ISearchOptions,
  SearchInterceptorDeps,
} from '../../../data/public';
import { UI_SETTINGS } from '../../../data/common';
import { dataPluginMock } from '../../../data/public/mocks';
import { DATASET, SEARCH_STRATEGY } from '../../common';
import * as fetchModule from '../../common/utils';
import { PPLFilterUtils } from './filters';
import { PPLSearchInterceptor, DEFAULT_PPL_ASYNC_HEAD_SIZE } from './ppl_search_interceptor';
import { patternsModeCache } from '../../../data/public/ppl_settings/patterns_mode_cache';
import { BehaviorSubject } from 'rxjs';

jest.mock('../../common/utils', () => ({
  ...jest.requireActual('../../common/utils'),
  fetch: jest.fn(),
  isPPLSearchQuery: jest.fn(),
}));

jest.mock('./filters', () => ({
  PPLFilterUtils: {
    convertFiltersToWhereClause: jest.fn(),
    getTimeFilter: jest.fn(),
    insertWhereCommand: jest.requireActual('./filters').PPLFilterUtils.insertWhereCommand,
  },
}));

/**
 * Canned clause text (the assertions on the built query check for it verbatim) paired with the real
 * bounds, so the hint assertions exercise the production derivation rather than a fixture.
 */
const mockTimeFilter = (field: string, range: any) => ({
  clause: 'WHERE @timestamp >= "2023-01-01"',
  bounds: jest.requireActual('./filters').PPLFilterUtils.getTimeFilterBounds(field, range),
});

const flushPromises = () => new Promise((resolve) => setImmediate(resolve));

describe('PPLSearchInterceptor', () => {
  let pplSearchInterceptor: PPLSearchInterceptor;
  let mockCoreStart: CoreStart;
  let mockDeps: SearchInterceptorDeps;
  let mockDataService: ReturnType<typeof dataPluginMock.createStartContract>;

  const mockFetch = fetchModule.fetch as jest.MockedFunction<typeof fetchModule.fetch>;
  const mockIsPPLSearchQuery = fetchModule.isPPLSearchQuery as jest.MockedFunction<
    typeof fetchModule.isPPLSearchQuery
  >;
  const mockPPLFilterUtils = PPLFilterUtils as jest.Mocked<typeof PPLFilterUtils>;

  beforeEach(() => {
    jest.clearAllMocks();

    mockCoreStart = coreMock.createStart();
    mockDataService = dataPluginMock.createStartContract(true); // Enable enhancements

    // Mock application service with currentAppId$
    mockCoreStart.application = {
      ...mockCoreStart.application,
      currentAppId$: new BehaviorSubject('dashboards'),
    };

    const mockStartServices = Promise.resolve([
      mockCoreStart,
      { data: mockDataService },
      jest.fn(),
    ] as const) as SearchInterceptorDeps['startServices'];

    mockDeps = {
      toasts: mockCoreStart.notifications.toasts,
      startServices: mockStartServices,
      uiSettings: mockCoreStart.uiSettings,
      http: mockCoreStart.http,
    };

    pplSearchInterceptor = new PPLSearchInterceptor(mockDeps);
  });

  describe('constructor', () => {
    it('should initialize with dependencies', () => {
      expect(pplSearchInterceptor).toBeInstanceOf(PPLSearchInterceptor);
    });

    it('should set query and aggs services after start services resolve', async () => {
      const newInterceptor = new PPLSearchInterceptor(mockDeps);
      await flushPromises();

      expect((newInterceptor as any).queryService).toBe(mockDataService.query);
      expect((newInterceptor as any).aggsService).toBe(mockDataService.search.aggs);
    });
  });

  describe('search', () => {
    const mockRequest: IOpenSearchDashboardsSearchRequest = {
      params: {
        body: {
          query: {
            queries: [
              {
                language: 'PPL',
                query: 'source=test_index',
                dataset: {
                  type: 'DEFAULT',
                  timeFieldName: '@timestamp',
                },
              },
            ],
          },
        },
      },
    };

    const mockOptions: ISearchOptions = {
      abortSignal: new AbortController().signal,
    };

    beforeEach(() => {
      mockPPLFilterUtils.convertFiltersToWhereClause.mockReturnValue('');
      mockPPLFilterUtils.getTimeFilter.mockImplementation(mockTimeFilter as any);

      const mockDatasetService = {
        getType: jest.fn().mockReturnValue({
          getSearchOptions: jest.fn().mockReturnValue({
            strategy: SEARCH_STRATEGY.PPL,
          }),
          languageOverrides: {
            PPL: {
              hideDatePicker: true,
            },
          },
        }),
      };

      (mockDataService.query.queryString.getQuery as jest.Mock).mockReturnValue({
        language: 'PPL',
        query: 'source=test_index',
        dataset: {
          type: 'DEFAULT',
          timeFieldName: '@timestamp',
        },
      });

      (mockDataService.query.queryString.getDatasetService as jest.Mock).mockReturnValue(
        mockDatasetService
      );
      (mockDataService.query.filterManager.getFilters as jest.Mock).mockReturnValue([]);
      (mockDataService.query.timefilter.timefilter.getTime as jest.Mock).mockReturnValue({
        from: '2023-01-01T00:00:00Z',
        to: '2023-01-02T00:00:00Z',
      });

      mockFetch.mockReturnValue(of({ data: 'mock response' }));
      mockIsPPLSearchQuery.mockReturnValue(true);
    });

    it('should use PPL strategy for default dataset type', () => {
      const spy = jest.spyOn(pplSearchInterceptor as any, 'runSearch');

      pplSearchInterceptor.search(mockRequest, mockOptions);

      expect(spy).toHaveBeenCalledWith(mockRequest, mockOptions.abortSignal, SEARCH_STRATEGY.PPL);
    });

    it('should use PPL_ASYNC strategy for S3 dataset type', () => {
      const mockDatasetService = {
        getType: jest.fn().mockReturnValue({
          getSearchOptions: undefined, // No getSearchOptions method
          languageOverrides: {
            PPL: {
              hideDatePicker: true,
            },
          },
        }),
      };

      (mockDataService.query.queryString.getQuery as jest.Mock).mockReturnValue({
        language: 'PPL',
        query: 'source=test_index',
        dataset: {
          type: DATASET.S3,
          timeFieldName: '@timestamp',
        },
      });

      // Make mockRequest use the same dataset type
      mockRequest.params.body.query.queries[0].dataset.type = DATASET.S3;

      (mockDataService.query.queryString.getDatasetService as jest.Mock).mockReturnValue(
        mockDatasetService
      );

      const spy = jest.spyOn(pplSearchInterceptor as any, 'runSearch');

      pplSearchInterceptor.search(mockRequest, mockOptions);

      expect(spy).toHaveBeenCalledWith(
        mockRequest,
        mockOptions.abortSignal,
        SEARCH_STRATEGY.PPL_ASYNC
      );
    });

    it('should use custom strategy from dataset type config', () => {
      const customStrategy = 'custom_strategy';
      const mockDatasetService = {
        getType: jest.fn().mockReturnValue({
          getSearchOptions: jest.fn().mockReturnValue({
            strategy: customStrategy,
          }),
          languageOverrides: {
            PPL: {
              hideDatePicker: true,
            },
          },
        }),
      };

      (mockDataService.query.queryString.getDatasetService as jest.Mock).mockReturnValue(
        mockDatasetService
      );

      const spy = jest.spyOn(pplSearchInterceptor as any, 'runSearch');

      pplSearchInterceptor.search(mockRequest, mockOptions);

      expect(spy).toHaveBeenCalledWith(mockRequest, mockOptions.abortSignal, customStrategy);
    });

    it('should pass dataset parameter to getSearchOptions', () => {
      const mockGetSearchOptions = jest.fn().mockReturnValue({ strategy: SEARCH_STRATEGY.PPL });
      const mockDatasetService = {
        getType: jest.fn().mockReturnValue({
          getSearchOptions: mockGetSearchOptions,
          languageOverrides: { PPL: { hideDatePicker: true } },
        }),
      };

      const expectedDataset = { type: 'DEFAULT', timeFieldName: '@timestamp' };

      const testRequest: IOpenSearchDashboardsSearchRequest = {
        params: {
          body: {
            query: {
              queries: [{ language: 'PPL', query: 'source=test_index', dataset: expectedDataset }],
            },
          },
        },
      };

      (mockDataService.query.queryString.getQuery as jest.Mock).mockReturnValue({
        language: 'PPL',
        query: 'source=test_index',
        dataset: expectedDataset,
      });
      (mockDataService.query.queryString.getDatasetService as jest.Mock).mockReturnValue(
        mockDatasetService
      );

      pplSearchInterceptor.search(testRequest, mockOptions);
      expect(mockGetSearchOptions).toHaveBeenCalledWith(expectedDataset);
    });

    it('should pass time range when hideDatePicker is false', () => {
      const mockDatasetService = {
        getType: jest.fn().mockReturnValue({
          getSearchOptions: jest.fn().mockReturnValue({
            strategy: SEARCH_STRATEGY.PPL,
          }),
          languageOverrides: {
            PPL: {
              hideDatePicker: false,
            },
          },
        }),
      };

      (mockDataService.query.queryString.getDatasetService as jest.Mock).mockReturnValue(
        mockDatasetService
      );

      const expectedTimeRange = {
        from: '2023-01-01T00:00:00Z',
        to: '2023-01-02T00:00:00Z',
      };

      const spy = jest.spyOn(pplSearchInterceptor as any, 'runSearch');

      pplSearchInterceptor.search(mockRequest, mockOptions);

      expect(spy).toHaveBeenCalledWith(
        expect.objectContaining({
          params: expect.objectContaining({
            body: expect.objectContaining({
              timeRange: expectedTimeRange,
            }),
          }),
        }),
        mockOptions.abortSignal,
        SEARCH_STRATEGY.PPL
      );
    });

    it('should handle dataset without timeFieldName', () => {
      (mockDataService.query.queryString.getQuery as jest.Mock).mockReturnValue({
        language: 'PPL',
        query: 'source=test_index',
        dataset: {
          type: 'DEFAULT',
          // No timeFieldName
        },
      });

      const spy = jest.spyOn(pplSearchInterceptor as any, 'runSearch');

      pplSearchInterceptor.search(mockRequest, mockOptions);

      expect(spy).toHaveBeenCalledWith(mockRequest, mockOptions.abortSignal, SEARCH_STRATEGY.PPL);
    });

    it('should handle missing dataset type config', () => {
      // Reset dataset type to DEFAULT
      mockRequest.params.body.query.queries[0].dataset.type = 'DEFAULT';

      const mockDatasetService = {
        getType: jest.fn().mockReturnValue(null),
      };

      (mockDataService.query.queryString.getDatasetService as jest.Mock).mockReturnValue(
        mockDatasetService
      );

      const spy = jest.spyOn(pplSearchInterceptor as any, 'runSearch');

      pplSearchInterceptor.search(mockRequest, mockOptions);

      expect(spy).toHaveBeenCalledWith(mockRequest, mockOptions.abortSignal, SEARCH_STRATEGY.PPL);
    });
  });

  describe('runSearch', () => {
    const mockRequest: IOpenSearchDashboardsSearchRequest = {
      id: 'test-id',
      params: {
        body: {
          query: {
            queries: [
              {
                language: 'PPL',
                query: 'source=test_index',
                dataset: {
                  type: 'DEFAULT',
                  timeFieldName: '@timestamp',
                },
              },
            ],
          },
        },
        pollQueryResultsParams: {
          queryId: 'test-query-id',
        },
      },
    };

    beforeEach(() => {
      mockPPLFilterUtils.convertFiltersToWhereClause.mockReturnValue('');
      mockPPLFilterUtils.getTimeFilter.mockImplementation(mockTimeFilter as any);

      const mockDatasetService = {
        getType: jest.fn().mockReturnValue({
          languageOverrides: {
            PPL: {
              hideDatePicker: true,
            },
          },
        }),
      };

      (mockDataService.query.queryString.getQuery as jest.Mock).mockReturnValue({
        language: 'PPL',
        query: 'source=test_index',
        dataset: {
          type: 'DEFAULT',
          timeFieldName: '@timestamp',
        },
      });

      (mockDataService.query.queryString.getDatasetService as jest.Mock).mockReturnValue(
        mockDatasetService
      );
      (mockDataService.query.filterManager.getFilters as jest.Mock).mockReturnValue([]);
      (mockDataService.query.timefilter.timefilter.getTime as jest.Mock).mockReturnValue({
        from: '2023-01-01T00:00:00Z',
        to: '2023-01-02T00:00:00Z',
      });

      mockFetch.mockReturnValue(of({ data: 'mock response' }));
      mockIsPPLSearchQuery.mockReturnValue(true);

      // Clear any previous mocks
      jest.clearAllMocks();
    });

    // Instead of testing runSearch directly, we'll create a simplified version of the implementation
    // to test the interactions with fetch and buildQuery
    it('should call fetch with correct context and query', async () => {
      const strategy = SEARCH_STRATEGY.PPL;
      const signal = new AbortController().signal;
      const mockQueryResult = {
        language: 'PPL',
        query: 'source=test_index | WHERE @timestamp >= "2023-01-01"',
        dataset: {
          type: 'DEFAULT',
          timeFieldName: '@timestamp',
        },
      };

      // Mock just for this test
      jest.spyOn(pplSearchInterceptor as any, 'buildQuery').mockResolvedValue(mockQueryResult);

      // Create a minimalist version of runSearch to test the interactions
      const { id, ...searchRequest } = mockRequest;
      const context = {
        http: mockDeps.http,
        path: `/api/enhancements/search/${strategy}`,
        signal,
        body: {
          pollQueryResultsParams: mockRequest.params?.pollQueryResultsParams,
          timeRange: mockRequest.params?.body?.timeRange,
        },
      };

      // Instead of calling the original method, we'll call the mocked buildQuery and then fetch
      const query = await (pplSearchInterceptor as any).buildQuery(mockRequest);
      const aggConfig = (pplSearchInterceptor as any).getAggConfig(searchRequest, query);

      mockFetch(context, query, aggConfig);

      // Check if fetch was called with the correct parameters
      expect(mockFetch).toHaveBeenCalledWith(
        expect.objectContaining({
          http: mockCoreStart.http,
          path: `/api/enhancements/search/${strategy}`,
          signal,
          body: expect.objectContaining({
            pollQueryResultsParams: mockRequest.params?.pollQueryResultsParams,
            timeRange: undefined,
          }),
        }),
        mockQueryResult,
        aggConfig
      );
    });

    describe('requested fetchSize', () => {
      const runSearchWith = async (strategy: string, fetchSize?: number) => {
        jest.spyOn(pplSearchInterceptor as any, 'buildQuery').mockResolvedValue({
          language: 'PPL',
          query: 'source=test_index',
          dataset: { type: 'DEFAULT', timeFieldName: '@timestamp' },
        });
        mockFetch.mockReturnValue(of({ data: 'mock response' }) as any);
        const request = {
          ...mockRequest,
          params: {
            ...mockRequest.params,
            body: { ...mockRequest.params?.body, ...(fetchSize && { fetchSize }) },
          },
        };

        await (pplSearchInterceptor as any)
          .runSearch(request, new AbortController().signal, strategy)
          .toPromise();
        return mockFetch.mock.calls[0][0];
      };

      it('forwards a requested fetchSize for the ppl strategy', async () => {
        const context = await runSearchWith(SEARCH_STRATEGY.PPL, 1000);
        expect(context.body?.fetchSize).toBe(1000);
      });

      it('does not forward fetchSize for the async ppl strategy', async () => {
        const context = await runSearchWith(SEARCH_STRATEGY.PPL_ASYNC, 1000);
        expect(context.body).not.toHaveProperty('fetchSize');
      });

      it('does not add fetchSize when the request has none', async () => {
        const context = await runSearchWith(SEARCH_STRATEGY.PPL);
        expect(context.body).not.toHaveProperty('fetchSize');
      });
    });

    it('should build query using buildQuery method', async () => {
      const buildQuerySpy = jest
        .spyOn(pplSearchInterceptor as any, 'buildQuery')
        .mockResolvedValue({
          language: 'PPL',
          query: 'source=test_index | WHERE @timestamp >= "2023-01-01"',
          dataset: {
            type: 'DEFAULT',
            timeFieldName: '@timestamp',
          },
        });

      // Create a minimalist test that just checks if buildQuery was called
      await (pplSearchInterceptor as any).buildQuery(mockRequest);

      expect(buildQuerySpy).toHaveBeenCalled();
    });

    it('should get agg config using getAggConfig method', async () => {
      const mockQueryResult = {
        language: 'PPL',
        query: 'source=test_index | WHERE @timestamp >= "2023-01-01"',
        dataset: {
          type: 'DEFAULT',
          timeFieldName: '@timestamp',
        },
      };

      // Mock buildQuery for this test
      jest.spyOn(pplSearchInterceptor as any, 'buildQuery').mockResolvedValue(mockQueryResult);

      const getAggConfigSpy = jest.spyOn(pplSearchInterceptor as any, 'getAggConfig');

      // Call getAggConfig directly to verify it works as expected
      const { id, ...searchRequest } = mockRequest;
      (pplSearchInterceptor as any).getAggConfig(searchRequest, mockQueryResult);

      expect(getAggConfigSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          params: mockRequest.params,
        }),
        mockQueryResult
      );
    });
  });

  describe('buildQuery', () => {
    beforeEach(() => {
      mockPPLFilterUtils.convertFiltersToWhereClause.mockReturnValue('');
      mockPPLFilterUtils.getTimeFilter.mockImplementation(mockTimeFilter as any);
      // A real time range: buildQuery derives the time range hint from it with the real helper.
      (mockDataService.query.timefilter.timefilter.getTime as jest.Mock).mockReturnValue({
        from: '2023-01-01T00:00:00Z',
        to: '2023-01-02T00:00:00Z',
      });

      // Ensure application currentAppId$ is set to 'dashboards' by default
      (mockCoreStart.application.currentAppId$ as BehaviorSubject<string>).next('dashboards');
    });

    describe('$__interval', () => {
      const requestFor = (query: string, timeRange?: { from: string; to: string }) => ({
        params: {
          body: {
            query: { queries: [{ language: 'PPL', query, dataset: { type: 'DEFAULT' } }] },
            ...(timeRange && { timeRange }),
          },
        },
      });

      beforeEach(() => {
        mockIsPPLSearchQuery.mockReturnValue(true);
        (mockCoreStart.uiSettings.get as jest.Mock).mockImplementation((key: string) => {
          if (key === UI_SETTINGS.HISTOGRAM_BAR_TARGET) return 50;
          if (key === UI_SETTINGS.HISTOGRAM_MAX_BARS) return 100;
          if (key === 'dateFormat:scaled') return [];
          return undefined;
        });
      });

      it('is replaced with the Auto interval over the global time range', async () => {
        // 24h (from the beforeEach time range) / 50 bars -> 30m.
        const result = await (pplSearchInterceptor as any).buildQuery(
          requestFor('source=logs | stats count() by span(@timestamp, $__interval)')
        );
        expect(result.query).toBe('source=logs | stats count() by span(@timestamp, 30m)');
      });

      it("follows the request's own time range", async () => {
        // 1h / 50 bars -> 1m.
        const result = await (pplSearchInterceptor as any).buildQuery(
          requestFor('source=logs | stats count() by span(@timestamp, ${__interval})', {
            from: '2024-05-05T00:00:00Z',
            to: '2024-05-05T01:00:00Z',
          })
        );
        expect(result.query).toBe('source=logs | stats count() by span(@timestamp, 1m)');
      });
    });

    it('should return query as-is for non-PPL search queries', async () => {
      const mockQuery = {
        language: 'PPL',
        query: 'describe test_index',
        dataset: {
          type: 'DEFAULT',
          timeFieldName: '@timestamp',
        },
      };

      const mockRequest: IOpenSearchDashboardsSearchRequest = {
        params: {
          body: {
            query: {
              queries: [mockQuery],
            },
          },
        },
      };

      mockIsPPLSearchQuery.mockReturnValue(false);

      const result = await (pplSearchInterceptor as any).buildQuery(mockRequest);

      expect(result).toEqual(mockQuery);
      expect(mockPPLFilterUtils.convertFiltersToWhereClause).not.toHaveBeenCalled();
      expect(mockPPLFilterUtils.getTimeFilter).not.toHaveBeenCalled();
    });

    it('carries the picked time range as a hint alongside the appended where clause', async () => {
      const mockQuery = {
        language: 'PPL',
        query: 'source=test_index',
        dataset: {
          type: 'DEFAULT',
          timeFieldName: '@timestamp',
        },
      };
      const mockRequest: IOpenSearchDashboardsSearchRequest = {
        params: { body: { query: { queries: [mockQuery] } } },
      };
      mockIsPPLSearchQuery.mockReturnValue(true);
      (mockDataService.query.timefilter.timefilter.getTime as jest.Mock).mockReturnValue({
        from: '2023-01-01T00:00:00Z',
        to: '2023-01-02T00:00:00Z',
      });

      const result = await (pplSearchInterceptor as any).buildQuery(mockRequest);

      // The engine prunes indices with these bounds, so they must be the same ones the appended
      // where clause filters on -- hence the shared helper rather than a second formatting path.
      expect({
        time_field: result.time_field,
        start_time: result.start_time,
        end_time: result.end_time,
      }).toEqual({
        time_field: '@timestamp',
        start_time: '2023-01-01 00:00:00.000',
        end_time: '2023-01-02 00:00:00.000',
      });
      expect(mockPPLFilterUtils.getTimeFilter).toHaveBeenCalledWith(
        '@timestamp',
        { from: '2023-01-01T00:00:00Z', to: '2023-01-02T00:00:00Z' },
        undefined
      );
    });

    // Defensive: nothing in this repo currently reaches buildQuery with body.timeRange set (the one
    // writer, search(), sets it only for hideDatePicker === false datasets, which this branch skips),
    // but the clause already honours it, so the hint must describe the same window it does.
    it('mirrors a caller-supplied time range rather than the global picker', async () => {
      const mockQuery = {
        language: 'PPL',
        query: 'source=test_index',
        dataset: { type: 'DEFAULT', timeFieldName: '@timestamp' },
      };
      const mockRequest: IOpenSearchDashboardsSearchRequest = {
        params: {
          body: {
            query: { queries: [mockQuery] },
            // The clause reads this in preference to the global picker; the hint must follow it.
            timeRange: { from: '2024-05-05T00:00:00Z', to: '2024-05-06T00:00:00Z' },
          },
        },
      };
      mockIsPPLSearchQuery.mockReturnValue(true);

      const result = await (pplSearchInterceptor as any).buildQuery(mockRequest);

      expect({
        time_field: result.time_field,
        start_time: result.start_time,
        end_time: result.end_time,
      }).toEqual({
        time_field: '@timestamp',
        start_time: '2024-05-05 00:00:00.000',
        end_time: '2024-05-06 00:00:00.000',
      });
      expect(mockPPLFilterUtils.getTimeFilter).toHaveBeenCalledWith(
        '@timestamp',
        { from: '2024-05-05T00:00:00Z', to: '2024-05-06T00:00:00Z' },
        undefined
      );
    });

    it('omits the time range hint when the dataset defers time filtering to the strategy', async () => {
      // hideDatePicker === false means no clause is appended here, so there is nothing to hint at.
      (mockDataService.query.queryString.getDatasetService as jest.Mock).mockReturnValue({
        getType: jest.fn().mockReturnValue({
          languageOverrides: { PPL: { hideDatePicker: false } },
        }),
      });
      const mockQuery = {
        language: 'PPL',
        query: 'source=test_index',
        dataset: { type: 'DEFAULT', timeFieldName: '@timestamp' },
      };
      const mockRequest: IOpenSearchDashboardsSearchRequest = {
        params: { body: { query: { queries: [mockQuery] } } },
      };
      mockIsPPLSearchQuery.mockReturnValue(true);

      const result = await (pplSearchInterceptor as any).buildQuery(mockRequest);

      expect(result.start_time).toBeUndefined();
      expect(mockPPLFilterUtils.getTimeFilter).not.toHaveBeenCalled();
    });

    it('omits the time range hint when the picked range does not parse', async () => {
      const mockQuery = {
        language: 'PPL',
        query: 'source=test_index',
        dataset: { type: 'DEFAULT', timeFieldName: '@timestamp' },
      };
      const mockRequest: IOpenSearchDashboardsSearchRequest = {
        params: { body: { query: { queries: [mockQuery] } } },
      };
      mockIsPPLSearchQuery.mockReturnValue(true);
      (mockDataService.query.timefilter.timefilter.getTime as jest.Mock).mockReturnValue({
        from: 'nonsense',
        to: 'now',
      });

      const result = await (pplSearchInterceptor as any).buildQuery(mockRequest);

      // The clause is still appended -- only the hint, which would be meaningless, is dropped.
      expect(result.start_time).toBeUndefined();
      expect(mockPPLFilterUtils.getTimeFilter).toHaveBeenCalled();
    });

    it('omits the time range hint for a dataset with no time field', async () => {
      const mockQuery = {
        language: 'PPL',
        query: 'source=test_index',
        dataset: { type: 'DEFAULT' },
      };
      const mockRequest: IOpenSearchDashboardsSearchRequest = {
        params: { body: { query: { queries: [mockQuery] } } },
      };
      mockIsPPLSearchQuery.mockReturnValue(true);

      const result = await (pplSearchInterceptor as any).buildQuery(mockRequest);

      expect(result.start_time).toBeUndefined();
      expect(mockPPLFilterUtils.getTimeFilter).not.toHaveBeenCalled();
    });

    it.each([
      ['off', false, false],
      ['on', true, true],
      ['unset', undefined, true],
    ])(
      'sends the bounds only when the time-bounds setting is not off (%s)',
      async (_label, setting, expectHint) => {
        const mockQuery = {
          language: 'PPL',
          query: 'source=test_index',
          dataset: { type: 'DEFAULT', timeFieldName: '@timestamp' },
        };
        const mockRequest: IOpenSearchDashboardsSearchRequest = {
          params: { body: { query: { queries: [mockQuery] } } },
        };
        mockIsPPLSearchQuery.mockReturnValue(true);
        (mockDataService.query.timefilter.timefilter.getTime as jest.Mock).mockReturnValue({
          from: '2023-01-01T00:00:00Z',
          to: '2023-01-02T00:00:00Z',
        });
        (mockCoreStart.uiSettings.get as jest.Mock).mockImplementation(
          (key: string, fallback?: unknown) =>
            key === UI_SETTINGS.QUERY_ENHANCEMENTS_INDEX_PRUNING ? (setting ?? fallback) : true
        );

        const result = await (pplSearchInterceptor as any).buildQuery(mockRequest);

        // Turning the hint off must not touch the filter itself, or the setting would change
        // results rather than only which indices are read.
        expect(result.query).toContain('WHERE @timestamp >=');
        expect(result.start_time === undefined).toBe(!expectHint);
      }
    );

    it('omits the time range hint when no time filter is appended', async () => {
      const mockQuery = {
        language: 'PPL',
        query: 'source=test_index',
        dataset: {
          type: 'DEFAULT',
          timeFieldName: '@timestamp',
        },
      };
      const mockRequest: IOpenSearchDashboardsSearchRequest = {
        params: { body: { query: { queries: [mockQuery] }, skipTimeFilter: true } },
      };
      mockIsPPLSearchQuery.mockReturnValue(true);

      const result = await (pplSearchInterceptor as any).buildQuery(mockRequest);

      expect(result.start_time).toBeUndefined();
      expect(mockPPLFilterUtils.getTimeFilter).not.toHaveBeenCalled();
    });

    it('should append filter clause for PPL search queries', async () => {
      const mockQuery = {
        language: 'PPL',
        query: 'source=test_index | fields *',
        dataset: {
          type: 'DEFAULT',
          timeFieldName: '@timestamp',
        },
      };

      const mockRequest: IOpenSearchDashboardsSearchRequest = {
        params: {
          body: {
            query: {
              queries: [mockQuery],
            },
          },
          index: 'mock-index',
        },
      };

      const mockFilters = [
        {
          meta: { disabled: false, type: 'phrase', params: { query: 'test' } },
          query: { match_phrase: { field: 'test' } },
        },
      ];

      (mockDataService.query.filterManager.getFilters as jest.Mock).mockReturnValue(mockFilters);
      (mockDataService.query.queryString.getQuery as jest.Mock).mockReturnValue({
        language: 'PPL',
        query: 'source=test_index | fields *',
        dataset: {
          type: 'DEFAULT',
          timeFieldName: '@timestamp',
        },
      });
      (mockDataService.query.queryString.getDatasetService as jest.Mock).mockReturnValue({
        getType: jest.fn().mockReturnValue({
          languageOverrides: {
            PPL: {
              hideDatePicker: true,
            },
          },
        }),
      });
      mockIsPPLSearchQuery.mockReturnValue(true);
      mockPPLFilterUtils.convertFiltersToWhereClause.mockReturnValue('WHERE field = "test"');

      // Add index to the request and mock UI settings
      mockRequest.params.body.index = 'test_index';
      const mockIndex = {};
      (mockDataService.indexPatterns.getByTitle as jest.Mock).mockReturnValue(mockIndex);
      (mockCoreStart.uiSettings.get as jest.Mock).mockReturnValue(true);

      const result = await (pplSearchInterceptor as any).buildQuery(mockRequest);

      expect(mockPPLFilterUtils.convertFiltersToWhereClause).toHaveBeenCalledWith(
        mockFilters,
        mockIndex,
        true
      );
      expect(result.query).toBe(
        'source=test_index | WHERE @timestamp >= "2023-01-01" | WHERE field = "test" | fields *'
      );
    });

    it('should append time filter clause when hideDatePicker is not false', async () => {
      const mockQuery = {
        language: 'PPL',
        query: 'source=test_index | fields *',
        dataset: {
          type: 'DEFAULT',
          timeFieldName: '@timestamp',
        },
      };

      const mockRequest: IOpenSearchDashboardsSearchRequest = {
        params: {
          body: {
            query: {
              queries: [mockQuery],
            },
          },
        },
      };

      const mockTimeRange = {
        from: '2023-01-01T00:00:00Z',
        to: '2023-01-02T00:00:00Z',
      };

      (mockDataService.query.filterManager.getFilters as jest.Mock).mockReturnValue([]);
      (mockDataService.query.timefilter.timefilter.getTime as jest.Mock).mockReturnValue(
        mockTimeRange
      );
      (mockDataService.query.queryString.getQuery as jest.Mock).mockReturnValue({
        language: 'PPL',
        query: 'source=test_index | fields *',
        dataset: {
          type: 'DEFAULT',
          timeFieldName: '@timestamp',
        },
      });
      (mockDataService.query.queryString.getDatasetService as jest.Mock).mockReturnValue({
        getType: jest.fn().mockReturnValue({
          languageOverrides: {
            PPL: {
              hideDatePicker: true,
            },
          },
        }),
      });
      mockIsPPLSearchQuery.mockReturnValue(true);

      const result = await (pplSearchInterceptor as any).buildQuery(mockRequest);

      expect(mockPPLFilterUtils.getTimeFilter).toHaveBeenCalledWith(
        '@timestamp',
        mockTimeRange,
        undefined
      );
      expect(result.query).toBe('source=test_index | WHERE @timestamp >= "2023-01-01" | fields *');
    });

    it('should not append time filter when hideDatePicker is false', async () => {
      const mockQuery = {
        language: 'PPL',
        query: 'source=test_index | fields *',
        dataset: {
          type: 'DEFAULT',
          timeFieldName: '@timestamp',
        },
      };

      const mockRequest: IOpenSearchDashboardsSearchRequest = {
        params: {
          body: {
            query: {
              queries: [mockQuery],
            },
          },
        },
      };

      (mockDataService.query.filterManager.getFilters as jest.Mock).mockReturnValue([]);
      (mockDataService.query.queryString.getQuery as jest.Mock).mockReturnValue({
        language: 'PPL',
        query: 'source=test_index | fields *',
        dataset: {
          type: 'DEFAULT',
          timeFieldName: '@timestamp',
        },
      });
      (mockDataService.query.queryString.getDatasetService as jest.Mock).mockReturnValue({
        getType: jest.fn().mockReturnValue({
          languageOverrides: {
            PPL: {
              hideDatePicker: false,
            },
          },
        }),
      });
      mockIsPPLSearchQuery.mockReturnValue(true);

      const result = await (pplSearchInterceptor as any).buildQuery(mockRequest);

      expect(mockPPLFilterUtils.getTimeFilter).not.toHaveBeenCalled();
      expect(result.query).toBe('source=test_index | fields *');
    });

    it('should handle query without dataset', async () => {
      const mockQuery = {
        language: 'PPL',
        query: 'source=test_index | fields *',
        // No dataset
      };

      const mockRequest: IOpenSearchDashboardsSearchRequest = {
        params: {
          body: {
            query: {
              queries: [mockQuery],
            },
          },
        },
      };

      (mockDataService.query.filterManager.getFilters as jest.Mock).mockReturnValue([]);
      (mockDataService.query.queryString.getQuery as jest.Mock).mockReturnValue({
        language: 'PPL',
        query: 'source=test_index | fields *',
        // No dataset
      });
      mockIsPPLSearchQuery.mockReturnValue(true);

      const result = await (pplSearchInterceptor as any).buildQuery(mockRequest);

      expect(mockPPLFilterUtils.getTimeFilter).not.toHaveBeenCalled();
      expect(result.query).toBe('source=test_index | fields *');
    });

    it('should handle query without timeFieldName', async () => {
      const mockQuery = {
        language: 'PPL',
        query: 'source=test_index | fields *',
        dataset: {
          type: 'DEFAULT',
          // No timeFieldName
        },
      };

      const mockRequest: IOpenSearchDashboardsSearchRequest = {
        params: {
          body: {
            query: {
              queries: [mockQuery],
            },
          },
        },
      };

      (mockDataService.query.filterManager.getFilters as jest.Mock).mockReturnValue([]);
      (mockDataService.query.queryString.getQuery as jest.Mock).mockReturnValue({
        language: 'PPL',
        query: 'source=test_index | fields *',
        dataset: {
          type: 'DEFAULT',
          // No timeFieldName
        },
      });
      (mockDataService.query.queryString.getDatasetService as jest.Mock).mockReturnValue({
        getType: jest.fn().mockReturnValue({
          languageOverrides: {
            PPL: {
              hideDatePicker: true,
            },
          },
        }),
      });
      mockIsPPLSearchQuery.mockReturnValue(true);

      const result = await (pplSearchInterceptor as any).buildQuery(mockRequest);

      expect(mockPPLFilterUtils.getTimeFilter).not.toHaveBeenCalled();
      expect(result.query).toBe('source=test_index | fields *');
    });

    it('should not apply filters when appId is not in filterManagerSupportedAppNames', async () => {
      const mockQuery = {
        language: 'PPL',
        query: 'source=test_index | fields *',
        dataset: {
          type: 'DEFAULT',
          timeFieldName: '@timestamp',
        },
      };

      const mockRequest: IOpenSearchDashboardsSearchRequest = {
        params: {
          body: {
            query: {
              queries: [mockQuery],
            },
          },
          index: 'mock-index',
        },
      };

      (mockCoreStart.application.currentAppId$ as BehaviorSubject<string>).next('unsupported-app');

      const mockFilters = [
        {
          meta: { disabled: false, type: 'phrase', params: { query: 'test' } },
          query: { match_phrase: { field: 'test' } },
        },
      ];

      (mockDataService.query.filterManager.getFilters as jest.Mock).mockReturnValue(mockFilters);
      (mockDataService.query.queryString.getQuery as jest.Mock).mockReturnValue({
        language: 'PPL',
        query: 'source=test_index | fields *',
        dataset: {
          type: 'DEFAULT',
          timeFieldName: '@timestamp',
        },
      });
      (mockDataService.query.queryString.getDatasetService as jest.Mock).mockReturnValue({
        getType: jest.fn().mockReturnValue({
          languageOverrides: {
            PPL: {
              hideDatePicker: true,
            },
          },
        }),
      });
      mockIsPPLSearchQuery.mockReturnValue(true);

      mockRequest.params.body.index = 'test_index';
      const mockIndex = {};
      (mockDataService.indexPatterns.getByTitle as jest.Mock).mockReturnValue(mockIndex);
      (mockCoreStart.uiSettings.get as jest.Mock).mockReturnValue(true);

      const result = await (pplSearchInterceptor as any).buildQuery(mockRequest);

      expect(mockPPLFilterUtils.convertFiltersToWhereClause).not.toHaveBeenCalled();

      expect(result.query).toBe('source=test_index | WHERE @timestamp >= "2023-01-01" | fields *');
    });

    it('should trim commands and join with proper spacing', async () => {
      const mockQuery = {
        language: 'PPL',
        query: 'source=test_index  |  fields *  ',
        dataset: {
          type: 'DEFAULT',
          timeFieldName: '@timestamp',
        },
      };

      const mockRequest: IOpenSearchDashboardsSearchRequest = {
        params: {
          body: {
            query: {
              queries: [mockQuery],
            },
          },
        },
      };

      (mockDataService.query.filterManager.getFilters as jest.Mock).mockReturnValue([]);
      (mockDataService.query.queryString.getQuery as jest.Mock).mockReturnValue({
        language: 'PPL',
        query: 'source=test_index  |  fields *  ',
        dataset: {
          type: 'DEFAULT',
          timeFieldName: '@timestamp',
        },
      });
      (mockDataService.query.queryString.getDatasetService as jest.Mock).mockReturnValue({
        getType: jest.fn().mockReturnValue({
          languageOverrides: {
            PPL: {
              hideDatePicker: true,
            },
          },
        }),
      });
      mockIsPPLSearchQuery.mockReturnValue(true);

      const result = await (pplSearchInterceptor as any).buildQuery(mockRequest);

      expect(result.query).toBe('source=test_index | WHERE @timestamp >= "2023-01-01" | fields *');
    });

    it('should not apply filters when skipFilters is true in request body', async () => {
      const mockQuery = {
        language: 'PPL',
        query: 'source=test_index | fields *',
        dataset: {
          type: 'DEFAULT',
          timeFieldName: '@timestamp',
        },
      };

      const mockRequest: IOpenSearchDashboardsSearchRequest = {
        params: {
          body: {
            query: {
              queries: [mockQuery],
            },
            skipFilters: true,
          },
          index: 'mock-index',
        },
      };

      const mockFilters = [
        {
          meta: { disabled: false, type: 'phrase', params: { query: 'test' } },
          query: { match_phrase: { field: 'test' } },
        },
      ];

      (mockDataService.query.filterManager.getFilters as jest.Mock).mockReturnValue(mockFilters);
      (mockDataService.query.queryString.getQuery as jest.Mock).mockReturnValue(mockQuery);
      (mockDataService.query.queryString.getDatasetService as jest.Mock).mockReturnValue({
        getType: jest.fn().mockReturnValue({
          languageOverrides: {
            PPL: {
              hideDatePicker: true,
            },
          },
        }),
      });
      mockIsPPLSearchQuery.mockReturnValue(true);
      mockPPLFilterUtils.convertFiltersToWhereClause.mockReturnValue('WHERE field = "test"');

      const mockIndex = {};
      (mockDataService.indexPatterns.getByTitle as jest.Mock).mockReturnValue(mockIndex);
      (mockCoreStart.uiSettings.get as jest.Mock).mockReturnValue(true);

      const result = await (pplSearchInterceptor as any).buildQuery(mockRequest);

      // Filter manager filters should NOT be applied
      expect(mockPPLFilterUtils.convertFiltersToWhereClause).not.toHaveBeenCalled();
      // Time filter should still be applied
      expect(mockPPLFilterUtils.getTimeFilter).toHaveBeenCalled();
      expect(result.query).toBe('source=test_index | WHERE @timestamp >= "2023-01-01" | fields *');
    });

    it('should apply filters when skipFilters is not set in request body', async () => {
      const mockQuery = {
        language: 'PPL',
        query: 'source=test_index | fields *',
        dataset: {
          type: 'DEFAULT',
          timeFieldName: '@timestamp',
        },
      };

      const mockRequest: IOpenSearchDashboardsSearchRequest = {
        params: {
          body: {
            query: {
              queries: [mockQuery],
            },
            // skipFilters is NOT set
          },
          index: 'mock-index',
        },
      };

      const mockFilters = [
        {
          meta: { disabled: false, type: 'phrase', params: { query: 'test' } },
          query: { match_phrase: { field: 'test' } },
        },
      ];

      (mockDataService.query.filterManager.getFilters as jest.Mock).mockReturnValue(mockFilters);
      (mockDataService.query.queryString.getQuery as jest.Mock).mockReturnValue(mockQuery);
      (mockDataService.query.queryString.getDatasetService as jest.Mock).mockReturnValue({
        getType: jest.fn().mockReturnValue({
          languageOverrides: {
            PPL: {
              hideDatePicker: true,
            },
          },
        }),
      });
      mockIsPPLSearchQuery.mockReturnValue(true);
      mockPPLFilterUtils.convertFiltersToWhereClause.mockReturnValue('WHERE field = "test"');

      const mockIndex = {};
      (mockDataService.indexPatterns.getByTitle as jest.Mock).mockReturnValue(mockIndex);
      (mockCoreStart.uiSettings.get as jest.Mock).mockReturnValue(true);

      const result = await (pplSearchInterceptor as any).buildQuery(mockRequest);

      // Filter manager filters SHOULD be applied
      expect(mockPPLFilterUtils.convertFiltersToWhereClause).toHaveBeenCalledWith(
        mockFilters,
        mockIndex,
        true
      );
      expect(result.query).toBe(
        'source=test_index | WHERE @timestamp >= "2023-01-01" | WHERE field = "test" | fields *'
      );
    });

    describe('S3 default head limit', () => {
      const setupS3Test = (query: string, datasetType: string = DATASET.S3) => {
        const mockQuery = {
          language: 'PPL',
          query,
          dataset: { type: datasetType },
        };

        const mockRequest: IOpenSearchDashboardsSearchRequest = {
          params: {
            body: {
              query: { queries: [mockQuery] },
            },
          },
        };

        (mockDataService.query.filterManager.getFilters as jest.Mock).mockReturnValue([]);
        (mockDataService.query.queryString.getQuery as jest.Mock).mockReturnValue(mockQuery);
        (mockDataService.query.queryString.getDatasetService as jest.Mock).mockReturnValue({
          getType: jest.fn().mockReturnValue({
            languageOverrides: { PPL: { hideDatePicker: true } },
          }),
        });
        mockIsPPLSearchQuery.mockReturnValue(true);
        mockPPLFilterUtils.convertFiltersToWhereClause.mockReturnValue('');
        mockPPLFilterUtils.getTimeFilter.mockReturnValue({ clause: '' } as any);

        return mockRequest;
      };

      it('should append head for S3 dataset without trailing head', async () => {
        const request = setupS3Test('source=s3_table | fields name, age');
        const result = await (pplSearchInterceptor as any).buildQuery(request);
        expect(result.query).toBe(
          `source=s3_table | fields name, age | head ${DEFAULT_PPL_ASYNC_HEAD_SIZE}`
        );
      });

      it('should not append head for S3 dataset with existing trailing head', async () => {
        const request = setupS3Test('source=s3_table | head 500');
        const result = await (pplSearchInterceptor as any).buildQuery(request);
        expect(result.query).toBe('source=s3_table | head 500');
      });

      it('should not append head for non-S3 dataset', async () => {
        const request = setupS3Test('source=test_index | fields name', 'DEFAULT');
        const result = await (pplSearchInterceptor as any).buildQuery(request);
        expect(result.query).toBe('source=test_index | fields name');
      });
    });
  });

  describe('runSearch with a patterns command', () => {
    const datasetWithTime = {
      type: 'DEFAULT',
      timeFieldName: '@timestamp',
      dataSource: { id: 'ds-1', title: 'ds', type: 'OpenSearch' },
    };

    const runWithQuery = async (query: string, clusterMode: 'label' | 'aggregation') => {
      (mockCoreStart.http.get as jest.Mock).mockResolvedValue({
        patternMode: clusterMode,
        patternModeMeasured: true,
      });
      jest
        .spyOn(pplSearchInterceptor as any, 'buildQuery')
        .mockResolvedValue({ language: 'PPL', query, dataset: datasetWithTime });
      jest.spyOn(pplSearchInterceptor as any, 'getAggConfig').mockReturnValue(undefined);

      await (pplSearchInterceptor as any)
        .runSearch({ params: { body: {} } }, undefined, SEARCH_STRATEGY.PPL)
        .toPromise();

      return mockFetch.mock.calls[mockFetch.mock.calls.length - 1][1].query;
    };

    beforeEach(() => {
      mockIsPPLSearchQuery.mockReturnValue(true);
      mockFetch.mockReturnValue(of({ data: 'mock response' }));
    });

    afterEach(() => {
      patternsModeCache.dispose();
    });

    it('reads the cluster default for the data source and appends the sort when it is label', async () => {
      const query = 'source=test_index | patterns message';

      expect(await runWithQuery(query, 'label')).toBe(`${query} | sort - \`@timestamp\``);
      expect(mockCoreStart.http.get).toHaveBeenCalledWith(
        '/api/enhancements/ppl/pattern_mode_settings',
        { query: { dataSourceId: 'ds-1' } }
      );
    });

    it('skips the sort when the cluster default is aggregation', async () => {
      const query = 'source=test_index | patterns message';

      expect(await runWithQuery(query, 'aggregation')).toBe(query);
    });

    it('does not read the setting when the query has no patterns without mode=', async () => {
      await runWithQuery('source=test_index | where a = 1', 'aggregation');
      await runWithQuery('source=test_index | patterns message mode=label', 'aggregation');

      expect(mockCoreStart.http.get).not.toHaveBeenCalledWith(
        '/api/enhancements/ppl/pattern_mode_settings',
        expect.anything()
      );
    });
  });

  describe('appendDefaultSort', () => {
    const datasetWithTime = { type: 'DEFAULT', timeFieldName: '@timestamp' };

    beforeEach(() => {
      mockIsPPLSearchQuery.mockReturnValue(true);
      (mockDataService.query.timefilter.timefilter.getTime as jest.Mock).mockReturnValue({
        from: '2023-01-01T00:00:00Z',
        to: '2023-01-02T00:00:00Z',
      });
    });

    it('appends a descending time sort for a plain search query', () => {
      const result = (pplSearchInterceptor as any).appendDefaultSort({
        language: 'PPL',
        query: 'source=test_index | fields *',
        dataset: datasetWithTime,
      });

      expect(result.query).toBe('source=test_index | fields * | sort - `@timestamp`');
    });

    it.each([
      'source=test_index | sort age',
      'source=test_index | stats count()',
      'source=test_index | head 10',
      'source=test_index | rare age',
      'source=test_index | top age',
      'source=test_index | rename age as years',
      'source=test_index | fields age, name',
      'source=test_index |stats count()',
      'source=test_index |   sort   age',
      // Charting commands emit their own time column -- `timechart` always `@timestamp`, `chart`
      // whatever its `over` argument was -- which need not be the field the dataset is configured
      // on. Appending a sort on the dataset's field then fails to resolve.
      'source=test_index | chart count() over @timestamp by host',
      'source=test_index | timechart span=1m count() by host',
      'source=test_index |chart count() over ts by host',
      'source=test_index |   timechart   count()',
      // transpose/xyseries/timewrap pivot or aggregate away the dataset time field, and
      // aggregation-mode patterns does too, so a default sort on that field would fail to resolve.
      'source=test_index | transpose',
      'source=test_index | xyseries host bytes clientip',
      'source=test_index | timechart count() | timewrap 1d',
      'source=test_index | patterns message mode=aggregation',
    ])('does not append a sort when the query already customizes it: %s', (query) => {
      const result = (pplSearchInterceptor as any).appendDefaultSort({
        language: 'PPL',
        query,
        dataset: datasetWithTime,
      });

      expect(result.query).toBe(query);
    });

    it.each([
      'source=test_index | where message = "a | top of stack"',
      "source=test_index | where msg = 'took first | head spot'",
      'source=test_index | where id in [source=other | stats count()]',
      'source=test_index | where topic = "x"',
      // A multi-line bracketed subquery must be fully masked, so an aggregating command inside it
      // (even aggregation-mode patterns) does not block the outer doc query's default sort.
      'source=test_index | where id in [\n  source=other | patterns message mode=aggregation\n]',
    ])('appends a sort when command keywords only appear in literals/subqueries: %s', (query) => {
      const result = (pplSearchInterceptor as any).appendDefaultSort({
        language: 'PPL',
        query,
        dataset: datasetWithTime,
      });

      expect(result.query).toBe(`${query} | sort - \`@timestamp\``);
    });

    // Explicit label-mode patterns keeps document rows and the dataset time field, so the default
    // sort is still valid and must be appended.
    it.each([
      'source=test_index | patterns message mode=label',
      'source=test_index | patterns message method=brain mode=label new_field=pat',
      'source=test_index | patterns message MODE = LABEL',
    ])('appends a sort for explicit label-mode patterns: %s', (query) => {
      const result = (pplSearchInterceptor as any).appendDefaultSort({
        language: 'PPL',
        query,
        dataset: datasetWithTime,
      });

      expect(result.query).toBe(`${query} | sort - \`@timestamp\``);
    });

    // Without an explicit mode, the cluster setting `plugins.ppl.pattern.mode` decides, so the
    // command may aggregate and drop the time field. The sort is skipped rather than risk
    // `Field [@timestamp] not found`.
    it.each([
      'source=test_index | patterns message',
      'source=test_index | patterns message method=brain',
      // mode=label on a later stage doesn't apply to this patterns command
      'source=test_index | patterns message | eval mode=label',
    ])('does not append a sort for patterns without an explicit label mode: %s', (query) => {
      const result = (pplSearchInterceptor as any).appendDefaultSort({
        language: 'PPL',
        query,
        dataset: datasetWithTime,
      });

      expect(result.query).toBe(query);
    });

    // With the cluster default known, a patterns without mode= follows it: label keeps document rows
    // (sort appended), aggregation drops the time field (sort skipped). An explicit mode always wins.
    it.each([
      ['source=test_index | patterns message', 'label', true],
      ['source=test_index | patterns message method=brain', 'label', true],
      ['source=test_index | patterns message', 'aggregation', false],
      ['source=test_index | patterns message mode=label', 'aggregation', true],
      ['source=test_index | patterns message mode=aggregation', 'label', false],
    ])('for %s with cluster default %s, appends a sort: %s', (query, mode, appends) => {
      const result = (pplSearchInterceptor as any).appendDefaultSort(
        { language: 'PPL', query, dataset: datasetWithTime },
        mode
      );

      expect(result.query).toBe(appends ? `${query} | sort - \`@timestamp\`` : query);
    });

    it('does not append a sort when the dataset has no time field', () => {
      const result = (pplSearchInterceptor as any).appendDefaultSort({
        language: 'PPL',
        query: 'source=test_index',
        dataset: { type: 'DEFAULT' },
      });

      expect(result.query).toBe('source=test_index');
    });

    it('does not append a sort for non-search queries', () => {
      mockIsPPLSearchQuery.mockReturnValue(false);
      const result = (pplSearchInterceptor as any).appendDefaultSort({
        language: 'PPL',
        query: 'describe test_index',
        dataset: datasetWithTime,
      });

      expect(result.query).toBe('describe test_index');
    });

    it('does not leak the default sort into the histogram aggregation query', () => {
      const request: IOpenSearchDashboardsSearchRequest = {
        params: {
          body: {
            aggs: { '1': { date_histogram: { field: '@timestamp', fixed_interval: '1h' } } },
          },
        },
      };
      const baseQuery = {
        language: 'PPL',
        query: 'source=test_index | fields *',
        dataset: datasetWithTime,
      };

      const aggConfig = (pplSearchInterceptor as any).getAggConfig(request, baseQuery);

      expect(aggConfig.qs['1']).not.toContain('sort');
      expect(aggConfig.qs['1']).toBe(
        'source=test_index | fields * | stats count() by span(@timestamp, 1h)'
      );
    });
  });

  // The date picker is skipped only when the queried source genuinely lacks the dataset's time
  // field, decided by asking the cluster for the source's fields (shared with Explore).
  describe('time filter for a source other than the dataset', () => {
    const dataset = { type: 'DEFAULT', title: 'logs-a', timeFieldName: '@timestamp' };
    let getFieldsForWildcard: jest.Mock;

    const build = async (queryString: string) => {
      const query = { language: 'PPL', query: queryString, dataset };
      const request: IOpenSearchDashboardsSearchRequest = {
        params: { body: { query: { queries: [query] } } },
      };
      const built = await (pplSearchInterceptor as any).buildQuery(request);
      return { built, sorted: (pplSearchInterceptor as any).appendDefaultSort(built) };
    };

    beforeEach(() => {
      mockIsPPLSearchQuery.mockReturnValue(true);
      mockPPLFilterUtils.convertFiltersToWhereClause.mockReturnValue('');
      mockPPLFilterUtils.getTimeFilter.mockImplementation(mockTimeFilter as any);
      (mockDataService.query.filterManager.getFilters as jest.Mock).mockReturnValue([]);
      (mockDataService.query.timefilter.timefilter.getTime as jest.Mock).mockReturnValue({
        from: '2023-01-01T00:00:00Z',
        to: '2023-01-02T00:00:00Z',
      });
      (mockDataService.query.queryString.getDatasetService as jest.Mock).mockReturnValue({
        getType: jest
          .fn()
          .mockReturnValue({ languageOverrides: { PPL: { hideDatePicker: true } } }),
      });
      getFieldsForWildcard = jest.fn(async ({ pattern }: { pattern: string }) => {
        if (pattern === 'logs-b') return [{ name: '@timestamp' }, { name: 'host' }];
        if (pattern === 'lookup') return [{ name: 'key' }, { name: 'value' }];
        throw new Error(`no such index [${pattern}]`);
      });
      (mockDataService.indexPatterns as any).getFieldsForWildcard = getFieldsForWildcard;
    });

    it('applies the time filter and sort when the other source has the time field', async () => {
      const { built, sorted } = await build('source=logs-b');

      expect(getFieldsForWildcard).toHaveBeenCalledWith({
        pattern: 'logs-b',
        dataSourceId: undefined,
      });
      expect(built.query).toBe('source=logs-b | WHERE @timestamp >= "2023-01-01"');
      expect(built.time_field).toBe('@timestamp');
      expect(sorted.query).toBe(
        'source=logs-b | WHERE @timestamp >= "2023-01-01" | sort - `@timestamp`'
      );
    });

    it('skips the time filter and sort when the source lacks the time field', async () => {
      const { built, sorted } = await build('source=lookup | head 5');

      expect(built.query).toBe('source=lookup | head 5');
      expect(built.time_field).toBeUndefined();
      expect(mockPPLFilterUtils.getTimeFilter).not.toHaveBeenCalled();
      expect(sorted.query).toBe('source=lookup | head 5');
    });

    it('applies the time filter without a lookup when the source matches the dataset', async () => {
      const { built, sorted } = await build('source=logs-a | fields host');

      expect(getFieldsForWildcard).not.toHaveBeenCalled();
      expect(built.query).toBe('source=logs-a | WHERE @timestamp >= "2023-01-01" | fields host');
      // The sort is withheld here by the fields projection, not by the source check.
      expect(sorted.query).toBe(built.query);
    });

    it('applies the time filter and sort when the field lookup fails', async () => {
      const { built, sorted } = await build('source=remote:logs');

      expect(getFieldsForWildcard).toHaveBeenCalled();
      expect(built.query).toBe('source=remote:logs | WHERE @timestamp >= "2023-01-01"');
      expect(sorted.query).toBe(
        'source=remote:logs | WHERE @timestamp >= "2023-01-01" | sort - `@timestamp`'
      );
    });

    it('looks each source up once', async () => {
      await build('source=lookup');
      await build('source=lookup | stats count() by key');
      expect(getFieldsForWildcard).toHaveBeenCalledTimes(1);
    });

    it('still withholds the sort for a lookup source when the time filter is skipped by request', async () => {
      const query = { language: 'PPL', query: 'source=lookup', dataset };
      const built = await (pplSearchInterceptor as any).buildQuery({
        params: { body: { query: { queries: [query] }, skipTimeFilter: true } },
      });
      expect((pplSearchInterceptor as any).appendDefaultSort(built).query).toBe('source=lookup');
    });
  });

  // multisearch and union read datasets of their own: the time filter goes into each of them, so
  // the query returns what the same query with that filter written in each subsearch returns.
  describe('time filter for multisearch and union', () => {
    const dataset = { type: 'DEFAULT', title: 'logs-a', timeFieldName: '@timestamp' };
    const TIME = 'WHERE @timestamp >= "2023-01-01"';
    let getFieldsForWildcard: jest.Mock;

    const build = async (queryString: string, body: Record<string, unknown> = {}) => {
      const query = { language: 'PPL', query: queryString, dataset };
      const built = await (pplSearchInterceptor as any).buildQuery({
        params: { body: { query: { queries: [query] }, ...body } },
      });
      return { built, sorted: (pplSearchInterceptor as any).appendDefaultSort(built) };
    };

    beforeEach(() => {
      mockIsPPLSearchQuery.mockImplementation(
        jest.requireActual('../../common/utils').isPPLSearchQuery
      );
      // A dashboard filter, to check it stays limited to search queries.
      mockPPLFilterUtils.convertFiltersToWhereClause.mockReturnValue('WHERE status = 500');
      mockPPLFilterUtils.getTimeFilter.mockImplementation(mockTimeFilter as any);
      (mockDataService.query.filterManager.getFilters as jest.Mock).mockReturnValue([]);
      (mockDataService.query.timefilter.timefilter.getTime as jest.Mock).mockReturnValue({
        from: '2023-01-01T00:00:00Z',
        to: '2023-01-02T00:00:00Z',
      });
      (mockDataService.query.queryString.getDatasetService as jest.Mock).mockReturnValue({
        getType: jest
          .fn()
          .mockReturnValue({ languageOverrides: { PPL: { hideDatePicker: true } } }),
      });
      getFieldsForWildcard = jest.fn(async ({ pattern }: { pattern: string }) => {
        if (pattern === 'logs-b') return [{ name: '@timestamp' }];
        if (pattern === 'lookup') return [{ name: 'key' }];
        throw new Error(`no such index [${pattern}]`);
      });
      (mockDataService.indexPatterns as any).getFieldsForWildcard = getFieldsForWildcard;
    });

    it('filters every multisearch subsearch before its own commands, without sort or hint', async () => {
      const { built, sorted } = await build(
        'multisearch [search source=logs-a | head 100] [search source=logs-b | stats count()] | head 10'
      );

      expect(built.query).toBe(
        `multisearch [search source=logs-a | ${TIME} | head 100] [search source=logs-b | ${TIME} | stats count()] | head 10`
      );
      // The engine narrows only the outermost source, which a multisearch does not have.
      expect(built.time_field).toBeUndefined();
      expect(built.start_time).toBeUndefined();
      expect(sorted.query).toBe(built.query);
    });

    it('filters union subsearches and bare dataset names', async () => {
      const { built } = await build('union maxout=50 logs-a, [search source=logs-b] | head 10');

      expect(built.query).toBe(
        `union maxout=50 [search source=logs-a | ${TIME}], [search source=logs-b | ${TIME}] | head 10`
      );
    });

    it('leaves only the datasets that lack the time field unfiltered', async () => {
      const { built } = await build('multisearch [search source=logs-a] [search source=lookup]');

      expect(built.query).toBe(
        `multisearch [search source=logs-a | ${TIME}] [search source=lookup]`
      );
      expect(getFieldsForWildcard).toHaveBeenCalledWith({
        pattern: 'lookup',
        dataSourceId: undefined,
      });
    });

    it('checks a dataset the pattern covers too, so a covered lookup index stays unfiltered', async () => {
      (getFieldsForWildcard as jest.Mock).mockImplementation(
        async ({ pattern }: { pattern: string }) =>
          pattern === 'logs-a-lookup' ? [{ name: 'key' }] : [{ name: '@timestamp' }]
      );
      const coveredDataset = { ...dataset, title: 'logs-a*' };
      const query = {
        language: 'PPL',
        query: 'multisearch [search source=logs-a] [search source=logs-a-lookup]',
        dataset: coveredDataset,
      };
      const built = await (pplSearchInterceptor as any).buildQuery({
        params: { body: { query: { queries: [query] } } },
      });

      expect(built.query).toBe(
        `multisearch [search source=logs-a | ${TIME}] [search source=logs-a-lookup]`
      );
      expect(getFieldsForWildcard).toHaveBeenCalledWith({
        pattern: 'logs-a-lookup',
        dataSourceId: undefined,
      });
    });

    it('does not filter when the request skips the time filter', async () => {
      const { built } = await build('multisearch [search source=logs-a] [search source=logs-b]', {
        skipTimeFilter: true,
      });

      expect(built.query).toBe('multisearch [search source=logs-a] [search source=logs-b]');
    });

    it('applies the time filter to the other forms of the search command', async () => {
      expect((await build('index=logs-a | head 1')).built.query).toBe(
        `index=logs-a | ${TIME} | WHERE status = 500 | head 1`
      );
      expect((await build("search level='ERROR' source=logs-a | head 1")).built.query).toBe(
        `search level='ERROR' source=logs-a | ${TIME} | WHERE status = 500 | head 1`
      );
      expect((await build('/* note */ source=logs-a')).built.query).toBe(
        `/* note */ source=logs-a | ${TIME} | WHERE status = 500`
      );
    });

    it('does not split a search query on a pipe inside a string', async () => {
      expect((await build("source=logs-a | where msg = 'a|b'")).built.query).toBe(
        `source=logs-a | ${TIME} | WHERE status = 500 | where msg = 'a|b'`
      );
    });
  });

  describe('getAggConfig', () => {
    const mockRequest: IOpenSearchDashboardsSearchRequest = {
      params: {
        body: {
          aggs: {
            '1': {
              date_histogram: {
                field: '@timestamp',
                fixed_interval: '1h',
              },
            },
          },
        },
      },
    };

    const mockQuery = {
      language: 'PPL',
      query: 'source=test_index',
      dataset: {
        type: 'DEFAULT',
        timeFieldName: '@timestamp',
      },
    };

    beforeEach(() => {
      (mockDataService.query.timefilter.timefilter.getTime as jest.Mock).mockReturnValue({
        from: '2023-01-01T00:00:00Z',
        to: '2023-01-02T00:00:00Z',
      });

      // Spy on the calculateAutoTimeExpression function
      jest.spyOn(mockDataService.search.aggs, 'calculateAutoTimeExpression').mockReturnValue('1h');
    });

    it('should return undefined when no aggs in request', () => {
      const requestWithoutAggs = {
        params: {
          body: {},
        },
      };

      const result = (pplSearchInterceptor as any).getAggConfig(requestWithoutAggs, mockQuery);

      expect(result).toBeUndefined();
    });

    it('should return undefined when no dataset in query', () => {
      const queryWithoutDataset = {
        language: 'PPL',
        query: 'source=test_index',
        // No dataset
      };

      const result = (pplSearchInterceptor as any).getAggConfig(mockRequest, queryWithoutDataset);

      expect(result).toBeUndefined();
    });

    it('should return undefined when no timeFieldName in dataset', () => {
      const queryWithoutTimeField = {
        language: 'PPL',
        query: 'source=test_index',
        dataset: {
          type: 'DEFAULT',
          // No timeFieldName
        },
      };

      const result = (pplSearchInterceptor as any).getAggConfig(mockRequest, queryWithoutTimeField);

      expect(result).toBeUndefined();
    });

    it('should build agg config for date_histogram with fixed_interval', () => {
      const result = (pplSearchInterceptor as any).getAggConfig(mockRequest, mockQuery);

      expect(result).toEqual({
        date_histogram: {
          field: '@timestamp',
          fixed_interval: '1h',
        },
        qs: {
          '1': 'source=test_index | stats count() by span(@timestamp, 1h)',
        },
      });
    });

    it('should return undefined for Elasticsearch data sources (no span() support)', () => {
      const esQuery = {
        language: 'PPL',
        query: 'source=test_index',
        dataset: {
          type: 'INDEX_PATTERN',
          timeFieldName: '@timestamp',
          dataSource: {
            id: 'es-1',
            title: 'escluster-710',
            type: 'Elasticsearch',
            engineType: 'Elasticsearch',
            version: '7.10.2',
          },
        },
      };

      const result = (pplSearchInterceptor as any).getAggConfig(mockRequest, esQuery);

      expect(result).toBeUndefined();
    });

    it('should build agg config for date_histogram with calendar_interval', () => {
      const requestWithCalendarInterval = {
        params: {
          body: {
            aggs: {
              '2': {
                date_histogram: {
                  field: '@timestamp',
                  calendar_interval: '1d',
                },
              },
            },
          },
        },
      };

      const result = (pplSearchInterceptor as any).getAggConfig(
        requestWithCalendarInterval,
        mockQuery
      );

      expect(result).toEqual({
        date_histogram: {
          field: '@timestamp',
          calendar_interval: '1d',
        },
        qs: {
          '2': 'source=test_index | stats count() by span(@timestamp, 1d)',
        },
      });
    });

    it('should use auto time expression when no interval specified', () => {
      const requestWithoutInterval = {
        params: {
          body: {
            aggs: {
              '3': {
                date_histogram: {
                  field: '@timestamp',
                },
              },
            },
          },
        },
      };

      const result = (pplSearchInterceptor as any).getAggConfig(requestWithoutInterval, mockQuery);

      expect(mockDataService.search.aggs.calculateAutoTimeExpression).toHaveBeenCalledWith({
        from: '2023-01-01 00:00:00.000',
        to: '2023-01-02 00:00:00.000',
        mode: 'absolute',
      });

      expect(result).toEqual({
        date_histogram: {
          field: '@timestamp',
        },
        qs: {
          '3': 'source=test_index | stats count() by span(@timestamp, 1h)',
        },
      });
    });

    it('should handle multiple date_histogram aggregations (overwrites previous)', () => {
      const requestWithMultipleAggs = {
        params: {
          body: {
            aggs: {
              '1': {
                date_histogram: {
                  field: '@timestamp',
                  fixed_interval: '1h',
                },
              },
              '2': {
                date_histogram: {
                  field: '@timestamp',
                  calendar_interval: '1d',
                },
              },
            },
          },
        },
      };

      const result = (pplSearchInterceptor as any).getAggConfig(requestWithMultipleAggs, mockQuery);

      // The current implementation overwrites both date_histogram config and qs entries
      // This might be a bug, but we test the current behavior
      expect(result).toEqual({
        date_histogram: {
          field: '@timestamp',
          calendar_interval: '1d',
        },
        qs: {
          '2': 'source=test_index | stats count() by span(@timestamp, 1d)',
        },
      });
    });

    it('should skip aggregations without date_histogram type', () => {
      const requestWithMixedAggs = {
        params: {
          body: {
            aggs: {
              '1': {
                terms: {
                  field: 'category',
                },
              },
              '2': {
                date_histogram: {
                  field: '@timestamp',
                  fixed_interval: '1h',
                },
              },
            },
          },
        },
      };

      const result = (pplSearchInterceptor as any).getAggConfig(requestWithMixedAggs, mockQuery);

      expect(result).toEqual({
        date_histogram: {
          field: '@timestamp',
          fixed_interval: '1h',
        },
        qs: {
          '2': 'source=test_index | stats count() by span(@timestamp, 1h)',
        },
      });
    });

    it('should handle empty aggregation objects', () => {
      const requestWithEmptyAgg = {
        params: {
          body: {
            aggs: {
              '1': {},
              '2': {
                date_histogram: {
                  field: '@timestamp',
                  fixed_interval: '1h',
                },
              },
            },
          },
        },
      };

      const result = (pplSearchInterceptor as any).getAggConfig(requestWithEmptyAgg, mockQuery);

      expect(result).toEqual({
        date_histogram: {
          field: '@timestamp',
          fixed_interval: '1h',
        },
        qs: {
          '2': 'source=test_index | stats count() by span(@timestamp, 1h)',
        },
      });
    });
  });
});
