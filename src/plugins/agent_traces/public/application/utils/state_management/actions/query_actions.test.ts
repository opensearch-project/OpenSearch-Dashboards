/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

// Mock moment-timezone BEFORE any imports to prevent loading issues
jest.mock('../../../../../../explore/public', () => ({
  resetDismissedQueryWarnings: jest.fn(),
}));

jest.mock('moment-timezone', () => {
  const moment = jest.requireActual('moment');
  if (!moment) {
    // Fallback if moment isn't available
    return {
      tz: {
        guess: () => 'America/New_York',
        setDefault: () => {},
      },
    };
  }

  // Extend moment with timezone methods
  moment.tz = {
    guess: () => 'America/New_York',
    setDefault: () => {},
  };

  return moment;
});

jest.mock('./utils', () => ({
  buildPPLHistogramQuery: jest.fn((queryString) => queryString),
  processRawResultsForHistogram: jest.fn((_queryString, rawResults) => rawResults),
  createHistogramConfigWithInterval: jest.fn(() => ({
    histogramConfigs: {
      toDsl: jest.fn().mockReturnValue({}),
      aggs: [
        {},
        {
          buckets: {
            getInterval: jest.fn(() => ({ interval: '1h', scale: 1 })),
          },
        },
      ],
    },
    aggs: {},
    effectiveInterval: 'auto',
    finalInterval: '5m',
    fromDate: 'now-1h',
    toDate: 'now',
    timeFieldName: 'endTime',
  })),
}));

import { configureStore } from '@reduxjs/toolkit';
import {
  abortAllActiveQueries,
  defaultPrepareQueryString,
  defaultResultsProcessor,
  prepareHistogramCacheKey,
  executeQueries,
  executeTabQuery,
  executeDataTableQuery,
} from './query_actions';
import { QueryExecutionStatus } from '../types';
import { setResults } from '../slices';
import { Query, DataView } from 'src/plugins/data/common';
import { AgentTracesServices } from '../../../../types';
import { SAMPLE_SIZE_SETTING } from '../../../../../common';
import { of } from 'rxjs';

// Mock dependencies
jest.mock('@osd/i18n', () => ({
  i18n: {
    translate: jest.fn((key, options) => options?.defaultMessage || key),
  },
}));

jest.mock('moment', () => {
  const actualMoment = jest.requireActual('moment');
  const mockMoment = jest.fn((input?: any) => {
    if (input === undefined) {
      return actualMoment('2023-01-01T00:00:00.000Z');
    }
    return actualMoment(input);
  });
  Object.assign(mockMoment, {
    duration: actualMoment.duration,
    isMoment: actualMoment.isMoment,
    utc: actualMoment.utc,
    unix: actualMoment.unix,
  });
  return mockMoment;
});

// Import the actual modules for mocking
import * as languagesModule from '../../languages';
import * as dataPublicModule from '../../../../../../data/public';
import * as fieldCalculatorModule from '../../../../components/fields_selector/lib/field_calculator';

jest.mock('../../languages', () => ({
  defaultPreparePplQuery: jest.fn(),
  prepareQueryForLanguage: jest.fn((query) => query),
}));

jest.mock('../../../../../../data/public', () => ({
  indexPatterns: {
    isDefault: jest.fn(),
  },
  search: {
    tabifyAggResponse: jest.fn(),
  },
  ResultStatus: {
    UNINITIALIZED: 'uninitialized',
    LOADING: 'loading',
    READY: 'ready',
    NO_RESULTS: 'none',
    ERROR: 'error',
  },
  QueryStatus: {
    IDLE: 'idle',
    LOADING: 'loading',
    ERROR: 'error',
    COMPLETE: 'complete',
  },
}));

jest.mock('./processors/histogram_utils', () => ({
  createHistogramConfigs: jest.fn(),
  getDimensions: jest.fn(),
}));

jest.mock('../../../../application/legacy/discover/opensearch_dashboards_services', () => ({
  getResponseInspectorStats: jest.fn(),
}));

jest.mock('../slices', () => ({
  setResults: jest.fn(),
  setIndividualQueryStatus: jest.fn(),
}));

jest.mock('../../../../components/fields_selector/lib/field_calculator', () => ({
  getFieldValueCounts: jest.fn(),
}));

jest.mock('./trace_aggregation_builder', () => ({
  buildRequestCountQuery: jest.fn(
    (baseQuery) => `${baseQuery} | stats count() by span(endTime, 5m)`
  ),
  buildErrorCountQuery: jest.fn(
    (baseQuery) => `${baseQuery} | where status.code = 2 | stats count() by span(endTime, 5m)`
  ),
  buildLatencyQuery: jest.fn(
    (baseQuery) => `${baseQuery} | stats avg(durationInNanos) by span(endTime, 5m)`
  ),
  createTraceAggregationConfig: jest.fn((timeField, interval, breakdownField) => ({
    timeField,
    interval,
    breakdownField,
  })),
}));

jest.mock('../../../../helpers/get_flavor_from_app_id', () => ({
  getCurrentFlavor: jest.fn().mockResolvedValue('logs'),
}));

// Global mocks
global.AbortController = jest.fn().mockImplementation(() => ({
  abort: jest.fn(),
  signal: { aborted: false },
}));

describe('Query Actions - Comprehensive Test Suite', () => {
  let mockServices: AgentTracesServices;
  let mockDataView: DataView;
  let mockSearchSource: any;
  let mockInspectorRequest: any;
  let mockAbortController: any;

  beforeEach(() => {
    jest.clearAllMocks();

    mockAbortController = {
      abort: jest.fn(),
      signal: { aborted: false },
    };
    (global.AbortController as jest.Mock).mockImplementation(() => mockAbortController);

    mockInspectorRequest = {
      stats: jest.fn().mockReturnThis(),
      json: jest.fn().mockReturnThis(),
      ok: jest.fn().mockReturnThis(),
      getTime: jest.fn().mockReturnValue(150),
    };

    mockSearchSource = {
      setParent: jest.fn().mockReturnThis(),
      setFields: jest.fn().mockReturnThis(),
      setField: jest.fn().mockReturnThis(),
      getSearchRequestBody: jest.fn().mockResolvedValue({}),
      getDataFrame: jest.fn().mockReturnValue({ schema: {} }),
      fetch: jest.fn().mockResolvedValue({
        hits: {
          hits: [
            { _id: '1', _source: { field1: 'value1' } },
            { _id: '2', _source: { field2: 'value2' } },
          ],
          total: 2,
        },
        took: 5,
        aggregations: {
          histogram: {
            buckets: [
              { key: 1609459200000, doc_count: 5 },
              { key: 1609462800000, doc_count: 3 },
            ],
          },
        },
      }),
    };

    mockDataView = {
      id: 'test-dataview',
      title: 'test-index',
      timeFieldName: '@timestamp',
      flattenHit: jest.fn((hit) => hit._source),
      isTimeBased: jest.fn().mockReturnValue(true),
      fields: {
        filter: jest.fn().mockReturnValue([]),
        getByName: jest.fn().mockReturnValue(undefined),
      },
    } as any;

    mockServices = {
      core: {
        application: {
          currentAppId$: of('agentTraces/traces'),
        },
      },
      data: {
        dataViews: {
          ensureDefaultDataView: jest.fn().mockResolvedValue(undefined),
          get: jest.fn().mockResolvedValue(mockDataView),
          getDefault: jest.fn().mockResolvedValue(mockDataView),
          convertToDataset: jest.fn().mockReturnValue(mockDataView),
          saveToCache: jest.fn(),
        },
        search: {
          searchSource: {
            create: jest.fn().mockResolvedValue(mockSearchSource),
          },
          showError: jest.fn(),
          aggs: {
            calculateAutoTimeExpression: jest.fn().mockReturnValue('1h'),
          },
        },
        query: {
          queryString: {
            getQuery: jest.fn().mockReturnValue({ query: '', language: 'PPL' }),
            getLanguageService: jest.fn().mockReturnValue({
              getLanguage: jest.fn().mockReturnValue({}),
            }),
          },
          filterManager: {
            getFilters: jest.fn().mockReturnValue([]),
          },
          timefilter: {
            timefilter: {
              createFilter: jest.fn().mockReturnValue({}),
              getTime: jest.fn().mockReturnValue({
                from: 'now-1h',
                to: 'now',
              }),
            },
          },
        },
      },
      uiSettings: {
        get: jest.fn((key) => {
          if (key === SAMPLE_SIZE_SETTING) return 500;
          if (key === 'data:withLongNumerals') return false;
          return undefined;
        }),
      },
      inspectorAdapters: {
        requests: {
          reset: jest.fn(),
          start: jest.fn().mockReturnValue(mockInspectorRequest),
        },
      },
      tabRegistry: {
        getTab: jest.fn().mockImplementation((tabId) => {
          if (tabId === 'test-tab') {
            return {
              id: 'test-tab',
              name: 'Test Tab',
              handleQueryError: jest.fn().mockReturnValue(false),
            };
          }
          return null;
        }),
        getAllTabs: jest.fn().mockReturnValue([]),
      },
      getRequestInspectorStats: jest.fn().mockReturnValue({}),
    } as any;
  });

  describe('abortAllActiveQueries', () => {
    it('should abort all active queries and clear controllers', () => {
      expect(() => abortAllActiveQueries()).not.toThrow();
    });

    it('should handle empty controllers map gracefully', () => {
      abortAllActiveQueries();
      expect(() => abortAllActiveQueries()).not.toThrow();
    });

    it('should be a function', () => {
      expect(typeof abortAllActiveQueries).toBe('function');
    });
  });

  describe('defaultPrepareQueryString', () => {
    const mockDefaultPreparePplQuery =
      languagesModule.defaultPreparePplQuery as jest.MockedFunction<
        typeof languagesModule.defaultPreparePplQuery
      >;

    beforeEach(() => {
      mockDefaultPreparePplQuery.mockClear();
    });

    it('should handle PPL language queries', () => {
      const pplQuery: Query = {
        query: 'source=logs | stats count() by status',
        language: 'PPL',
        dataset: { title: 'test-dataset', id: '123', type: 'INDEX_PATTERN' },
      };

      mockDefaultPreparePplQuery.mockReturnValue({
        ...pplQuery,
        query: 'processed-ppl-query',
      });

      const result = defaultPrepareQueryString(pplQuery);

      expect(mockDefaultPreparePplQuery).toHaveBeenCalledWith(pplQuery);
      expect(result).toBe('processed-ppl-query');
    });

    it('should throw error for unsupported language', () => {
      const unsupportedQuery: Query = {
        query: 'SELECT * FROM table',
        language: 'SQL',
      };

      expect(() => defaultPrepareQueryString(unsupportedQuery)).toThrow(
        'defaultPrepareQueryString encountered unhandled language: SQL'
      );
    });

    it('should handle empty query string', () => {
      const pplQuery: Query = {
        query: '',
        language: 'PPL',
      };

      mockDefaultPreparePplQuery.mockReturnValue({
        ...pplQuery,
        query: '',
      });

      const result = defaultPrepareQueryString(pplQuery);
      expect(result).toBe('');
    });

    it('should handle complex PPL queries', () => {
      const complexQuery: Query = {
        query: 'source=logs | where level="error" | stats count() by service | sort count desc',
        language: 'PPL',
        dataset: { title: 'error-logs', id: '456', type: 'INDEX_PATTERN' },
      };

      mockDefaultPreparePplQuery.mockReturnValue({
        ...complexQuery,
        query: 'processed-complex-query',
      });

      const result = defaultPrepareQueryString(complexQuery);
      expect(result).toBe('processed-complex-query');
    });
  });

  describe('prepareHistogramCacheKey', () => {
    const mockDefaultPreparePplQuery =
      languagesModule.defaultPreparePplQuery as jest.MockedFunction<
        typeof languagesModule.defaultPreparePplQuery
      >;

    beforeEach(() => {
      mockDefaultPreparePplQuery.mockClear();
    });

    it('should use "histogram:" prefix without breakdown', () => {
      const query: Query = {
        query: 'source=logs',
        language: 'PPL',
        dataset: { title: 'test-dataset', id: '123', type: 'INDEX_PATTERN' },
      };

      mockDefaultPreparePplQuery.mockReturnValue({
        ...query,
        query: 'processed-query',
      });

      const result = prepareHistogramCacheKey(query, false);

      expect(result).toBe('histogram:processed-query');
      expect(mockDefaultPreparePplQuery).toHaveBeenCalledWith(query);
    });

    it('should use "histogram:breakdown:" prefix with breakdown', () => {
      const query: Query = {
        query: 'source=logs',
        language: 'PPL',
        dataset: { title: 'test-dataset', id: '123', type: 'INDEX_PATTERN' },
      };

      mockDefaultPreparePplQuery.mockReturnValue({
        ...query,
        query: 'processed-query',
      });

      const result = prepareHistogramCacheKey(query, true);

      expect(result).toBe('histogram:breakdown:processed-query');
      expect(mockDefaultPreparePplQuery).toHaveBeenCalledWith(query);
    });

    it('should use "histogram:" prefix when hasBreakdown is undefined', () => {
      const query: Query = {
        query: 'source=logs',
        language: 'PPL',
      };

      mockDefaultPreparePplQuery.mockReturnValue({
        ...query,
        query: 'processed-query',
      });

      const result = prepareHistogramCacheKey(query);

      expect(result).toBe('histogram:processed-query');
    });

    it('should handle different query strings correctly', () => {
      const queries = [
        'source=logs',
        'source=metrics | stats avg(value)',
        'source=traces | where service="api" | stats count() by status',
      ];

      queries.forEach((queryString) => {
        const query: Query = {
          query: queryString,
          language: 'PPL',
        };

        mockDefaultPreparePplQuery.mockReturnValue({
          ...query,
          query: `processed-${queryString}`,
        });

        const resultWithoutBreakdown = prepareHistogramCacheKey(query, false);
        expect(resultWithoutBreakdown).toBe(`histogram:processed-${queryString}`);

        const resultWithBreakdown = prepareHistogramCacheKey(query, true);
        expect(resultWithBreakdown).toBe(`histogram:breakdown:processed-${queryString}`);
      });
    });

    it('should handle empty query string', () => {
      const query: Query = {
        query: '',
        language: 'PPL',
      };

      mockDefaultPreparePplQuery.mockReturnValue({
        ...query,
        query: '',
      });

      const result = prepareHistogramCacheKey(query, false);
      expect(result).toBe('histogram:');
    });

    it('should handle query with special characters', () => {
      const query: Query = {
        query: 'source=logs | where field="value with spaces"',
        language: 'PPL',
      };

      mockDefaultPreparePplQuery.mockReturnValue({
        ...query,
        query: 'source=logs | where field="value with spaces"',
      });

      const result = prepareHistogramCacheKey(query, true);
      expect(result).toBe('histogram:breakdown:source=logs | where field="value with spaces"');
    });
  });

  describe('defaultResultsProcessor', () => {
    it('should process search results and calculate field counts', () => {
      const rawResults = {
        hits: {
          hits: [
            { _id: '1', _source: { field1: 'value1', field2: 'value2' } },
            { _id: '2', _source: { field1: 'value3', field3: 'value4' } },
          ],
          total: 2,
        },
        elapsedMs: 100,
      } as any;

      const result = defaultResultsProcessor(rawResults, mockDataView);

      expect(result).toEqual({
        hits: rawResults.hits,
        fieldCounts: {
          field1: 2,
          field2: 1,
          field3: 1,
        },
        dataset: mockDataView,
        elapsedMs: 100,
      });
    });

    it('should handle results with aggregations', () => {
      const rawResults = {
        hits: {
          hits: [{ _id: '1', _source: { field1: 'value1' } }],
          total: 1,
        },
        aggregations: {
          histogram: {
            buckets: [
              { key: 1609459200000, doc_count: 5 },
              { key: 1609462800000, doc_count: 3 },
            ],
          },
        },
        elapsedMs: 150,
      } as any;

      const result = defaultResultsProcessor(rawResults, mockDataView);

      expect(result.chartData).toBeDefined();
      expect(result.bucketInterval).toEqual({ interval: 'auto', scale: 1 });
    });

    it('should handle null hits gracefully', () => {
      const rawResults = {
        hits: null,
        elapsedMs: 50,
      } as any;

      const result = defaultResultsProcessor(rawResults, mockDataView);

      expect(result.fieldCounts).toEqual({});
      expect(result.hits).toBeNull();
    });

    it('should handle undefined dataset gracefully', () => {
      const rawResults = {
        hits: {
          hits: [{ _id: '1', _source: { field1: 'value1' } }],
          total: 1,
        },
        elapsedMs: 75,
      } as any;

      const result = defaultResultsProcessor(rawResults, undefined as any);

      expect(result.fieldCounts).toEqual({});
      expect(result.dataset).toBeUndefined();
    });

    it('should handle empty hits array', () => {
      const rawResults = {
        hits: {
          hits: [],
          total: 0,
        },
        elapsedMs: 25,
      } as any;

      const result = defaultResultsProcessor(rawResults, mockDataView);

      expect(result.fieldCounts).toEqual({});
      expect(result.hits.hits).toHaveLength(0);
    });

    it('should call updateFieldTopQueryValues when processing results with hits', () => {
      jest.useFakeTimers();
      // Mock the getFieldValueCounts function that's used in updateFieldTopQueryValues
      const mockGetFieldValueCounts = fieldCalculatorModule.getFieldValueCounts as jest.Mock;
      mockGetFieldValueCounts.mockReturnValue({
        buckets: [{ value: 'service1' }, { value: 'service2' }, { value: 'service3' }],
      });

      // Create a mock field that doesn't have topQueryValues yet
      const mockField = {
        name: 'servicename',
        isSuggestionAvailable: jest.fn().mockReturnValue(true),
        subType: undefined,
        spec: {
          suggestions: {} as any,
        },
      };

      // Mock dataset with string fields that need updating
      const mockDatasetWithFields = {
        ...mockDataView,
        fields: {
          filter: jest.fn().mockReturnValue([mockField]),
          getByName: jest.fn().mockReturnValue(mockField),
        },
      } as any;

      const rawResults = {
        hits: {
          hits: [
            { _id: '1', _source: { servicename: 'service1', level: 'info' } },
            { _id: '2', _source: { servicename: 'service2', level: 'error' } },
            { _id: '3', _source: { servicename: 'service1', level: 'warn' } },
          ],
          total: 3,
        },
        elapsedMs: 100,
      } as any;

      const result = defaultResultsProcessor(rawResults, mockDatasetWithFields);

      // Flush the deferred setTimeout(() => updateFieldTopQueryValues(...), 0)
      jest.runAllTimers();

      // Verify that getFieldValueCounts was called as part of updateFieldTopQueryValues
      expect(mockGetFieldValueCounts).toHaveBeenCalledWith({
        hits: rawResults.hits.hits,
        field: mockField,
        dataSet: mockDatasetWithFields,
        count: 5,
        grouped: false,
      });

      // Verify that the field's topValues were updated
      expect(mockField.spec.suggestions.topValues).toEqual(['service1', 'service2', 'service3']);

      // Verify the result structure
      expect(result.hits).toBe(rawResults.hits);
      expect(result.dataset).toBe(mockDatasetWithFields);
      jest.useRealTimers();
    });
  });

  describe('transformAggregationToChartData', () => {
    // This function is not exported, so we test it through defaultResultsProcessor
    it('should transform aggregation results to chart data format', () => {
      const rawResults = {
        hits: { hits: [], total: 0 },
        aggregations: {
          histogram: {
            buckets: [
              { key: 1609459200000, doc_count: 5 },
              { key: 1609462800000, doc_count: 3 },
              { key: 1609466400000, doc_count: 7 },
            ],
          },
        },
        elapsedMs: 100,
      } as any;

      const result = defaultResultsProcessor(rawResults, mockDataView);

      expect(result.chartData).toBeDefined();
      expect(result.chartData!.values).toHaveLength(3);
      expect(result.chartData!.values[0]).toEqual({ x: 1609459200000, y: 5 });
      expect(result.chartData!.xAxisLabel).toBe('@timestamp');
      expect(result.chartData!.yAxisLabel).toBe('Count');
    });

    it('should handle single bucket in aggregation results', () => {
      const rawResults = {
        hits: { hits: [], total: 0 },
        aggregations: {
          histogram: {
            buckets: [{ key: 1609459200000, doc_count: 10 }],
          },
        },
        elapsedMs: 50,
      } as any;

      const result = defaultResultsProcessor(rawResults, mockDataView);

      expect(result.chartData!.values).toHaveLength(1);
      expect(result.chartData!.ordered.intervalOpenSearchValue).toBe(0);
    });

    it('should handle empty buckets in aggregation results', () => {
      const rawResults = {
        hits: { hits: [], total: 0 },
        aggregations: {
          histogram: {
            buckets: [],
          },
        },
        elapsedMs: 25,
      } as any;

      const result = defaultResultsProcessor(rawResults, mockDataView);

      expect(result.chartData!.values).toHaveLength(0);
      expect(result.chartData!.xAxisOrderedValues).toHaveLength(0);
    });

    it('should return undefined when no histogram aggregation exists', () => {
      const rawResults = {
        hits: { hits: [], total: 0 },
        aggregations: {
          terms: { buckets: [] },
        },
        elapsedMs: 30,
      } as any;

      const result = defaultResultsProcessor(rawResults, mockDataView);

      expect(result.chartData).toBeUndefined();
    });
  });

  describe('executeQueries', () => {
    let mockGetState: jest.Mock;
    let mockDispatch: jest.Mock;
    const mockDefaultPreparePplQuery =
      languagesModule.defaultPreparePplQuery as jest.MockedFunction<
        typeof languagesModule.defaultPreparePplQuery
      >;

    beforeEach(() => {
      mockGetState = jest.fn();
      mockDispatch = jest.fn();

      configureStore({
        reducer: {
          query: (state = { query: '', language: 'PPL', dataset: null }) => state,
          ui: (state = { activeTabId: '' }) => state,
          results: (state = {}) => state,
          legacy: (state = { interval: '1h' }) => state,
          queryEditor: (state = { breakdownField: undefined }) => state,
        },
      });

      mockDefaultPreparePplQuery.mockReturnValue({
        query: 'source=test-dataset',
        language: 'PPL',
        dataset: { id: 'test-dataset', title: 'test-dataset', type: 'INDEX_PATTERN' },
      });
    });

    it('should return early when no services provided', async () => {
      const mockState = {
        query: { query: '', language: 'PPL', dataset: null },
        ui: { activeTabId: '' },
        results: {},
        legacy: { interval: '1h' },
        queryEditor: { breakdownField: undefined, queryStatusMap: {} },
      };

      mockGetState.mockReturnValue(mockState);

      const thunk = executeQueries({ services: undefined as any });
      await thunk(mockDispatch, mockGetState, undefined);

      expect(mockDispatch).toHaveBeenCalledWith(
        expect.objectContaining({ type: 'query/executeQueries/pending' })
      );
      expect(mockDispatch).toHaveBeenCalledWith(
        expect.objectContaining({ type: 'query/executeQueries/fulfilled' })
      );
    });

    it('should handle empty query string', async () => {
      const mockState = {
        query: { query: '', language: 'PPL', dataset: null },
        ui: { activeTabId: '' },
        results: {},
        legacy: { interval: '1h' },
        queryEditor: { breakdownField: undefined, queryStatusMap: {} },
      };

      mockGetState.mockReturnValue(mockState);
      (mockServices.tabRegistry.getTab as jest.Mock).mockReturnValue({
        prepareQuery: jest.fn().mockReturnValue('source=test-dataset'),
      });

      const thunk = executeQueries({ services: mockServices });
      await thunk(mockDispatch, mockGetState, undefined);

      expect(mockDispatch).toHaveBeenCalledWith(
        expect.objectContaining({ type: 'query/executeQueries/fulfilled' })
      );
    });

    it('should handle cached results correctly', async () => {
      const mockState = {
        query: { query: 'source=logs', language: 'PPL', dataset: null },
        ui: { activeTabId: 'logs' },
        results: {
          'source=test-dataset': { hits: { hits: [] } },
        },
        legacy: { interval: '1h' },
        queryEditor: { breakdownField: undefined, queryStatusMap: {} },
      };

      mockGetState.mockReturnValue(mockState);
      (mockServices.tabRegistry.getTab as jest.Mock).mockReturnValue({
        prepareQuery: jest.fn().mockReturnValue('source=test-dataset'),
      });

      const thunk = executeQueries({ services: mockServices });
      await thunk(mockDispatch, mockGetState, undefined);

      expect(mockDispatch).toHaveBeenCalledWith(
        expect.objectContaining({ type: 'query/executeQueries/fulfilled' })
      );
    });

    it('should handle visualization tab query execution', async () => {
      const mockState = {
        query: { query: 'source=logs', language: 'PPL', dataset: null },
        ui: { activeTabId: 'visualization' },
        results: {},
        legacy: { interval: '1h' },
        queryEditor: { breakdownField: undefined, queryStatusMap: {} },
      };

      mockGetState.mockReturnValue(mockState);
      (mockServices.tabRegistry.getTab as jest.Mock).mockImplementation((tabId: string) => {
        if (tabId === 'visualization') {
          return { prepareQuery: jest.fn().mockReturnValue('viz-query') };
        }
        return null;
      });

      const thunk = executeQueries({ services: mockServices });
      await thunk(mockDispatch, mockGetState, undefined);

      expect(mockServices.tabRegistry.getTab).toHaveBeenCalledWith('visualization');
    });

    describe('initial load prefetch', () => {
      const stateWithQuery = (q: string) => ({
        query: { query: q, language: 'PPL', dataset: null },
        ui: { activeTabId: '' },
        results: {},
        legacy: { interval: '1h' },
        queryEditor: { breakdownField: undefined, queryStatusMap: {} },
      });
      const tabs = () => {
        const traces = { id: 'traces', prepareQuery: jest.fn().mockReturnValue('traces-query') };
        const visualization = {
          id: 'visualization',
          prepareQuery: jest.fn().mockReturnValue('visualization-query'),
        };
        (mockServices.tabRegistry.getAllTabs as jest.Mock).mockReturnValue([traces, visualization]);
        return { traces, visualization };
      };

      afterEach(() => (mockServices.tabRegistry.getAllTabs as jest.Mock).mockReturnValue([]));

      it('skips the Visualization query for a query that does not aggregate', async () => {
        const { traces, visualization } = tabs();
        mockGetState.mockReturnValue(stateWithQuery('source = spans | where status.code = 2'));

        await executeQueries({ services: mockServices })(mockDispatch, mockGetState, undefined);

        expect(traces.prepareQuery).toHaveBeenCalled();
        expect(visualization.prepareQuery).not.toHaveBeenCalled();
      });

      it('skips the Visualization query for an empty query', async () => {
        const { visualization } = tabs();
        mockGetState.mockReturnValue(stateWithQuery(''));

        await executeQueries({ services: mockServices })(mockDispatch, mockGetState, undefined);

        expect(visualization.prepareQuery).not.toHaveBeenCalled();
      });

      it('prefetches the Visualization query for an aggregating query', async () => {
        const { traces, visualization } = tabs();
        mockGetState.mockReturnValue(
          stateWithQuery('source = spans | stats count() by serviceName')
        );

        await executeQueries({ services: mockServices })(mockDispatch, mockGetState, undefined);

        expect(traces.prepareQuery).toHaveBeenCalled();
        expect(visualization.prepareQuery).toHaveBeenCalled();
      });

      it('still runs the Visualization query when it is the active tab', async () => {
        const { visualization } = tabs();
        mockGetState.mockReturnValue({
          ...stateWithQuery(''),
          ui: { activeTabId: 'visualization' },
        });
        (mockServices.tabRegistry.getTab as jest.Mock).mockReturnValueOnce(visualization);

        await executeQueries({ services: mockServices })(mockDispatch, mockGetState, undefined);

        expect(visualization.prepareQuery).toHaveBeenCalled();
      });
    });

    it('should handle missing tab registry gracefully', async () => {
      const mockState = {
        query: { query: 'source=logs', language: 'PPL', dataset: null },
        ui: { activeTabId: '' },
        results: {},
        legacy: { interval: '1h' },
        queryEditor: { breakdownField: undefined, queryStatusMap: {} },
      };

      mockGetState.mockReturnValue(mockState);
      (mockServices.tabRegistry.getTab as jest.Mock).mockReturnValue(null);

      const thunk = executeQueries({ services: mockServices });
      await thunk(mockDispatch, mockGetState, undefined);

      expect(mockDispatch).toHaveBeenCalledWith(
        expect.objectContaining({ type: 'query/executeQueries/fulfilled' })
      );
    });
  });

  describe('executeDataTableQuery', () => {
    let mockGetState: jest.Mock;
    let mockDispatch: jest.Mock;

    beforeEach(() => {
      mockGetState = jest.fn();
      mockDispatch = jest.fn();

      mockGetState.mockReturnValue({
        query: {
          query: 'source=logs',
          language: 'PPL',
          dataset: { id: 'test', type: 'INDEX_PATTERN' },
        },
      });

      const mockIndexPatterns = dataPublicModule.indexPatterns as any;
      mockIndexPatterns.isDefault.mockReturnValue(true);
    });

    it('should execute data table query successfully', async () => {
      const params = {
        services: mockServices,
        cacheKey: 'test-datatable-cache-key',
        queryString: 'source=logs',
      };

      const thunk = executeDataTableQuery(params);
      await thunk(mockDispatch, mockGetState, undefined);

      expect(mockServices.data.dataViews.get).toHaveBeenCalled();
      expect(mockSearchSource.fetch).toHaveBeenCalled();
      expect(setResults).toHaveBeenCalled();
    });

    it('should execute without histogram aggregations', async () => {
      const params = {
        services: mockServices,
        cacheKey: 'test-datatable-cache-key',
        queryString: 'source=logs',
      };

      const thunk = executeDataTableQuery(params);
      await thunk(mockDispatch, mockGetState, undefined);

      // Verify that no aggregations are added to the search source
      expect(mockSearchSource.setField).not.toHaveBeenCalledWith('aggs', expect.anything());
    });

    it('should set query status to READY when results found', async () => {
      mockSearchSource.fetch.mockResolvedValue({
        hits: {
          hits: [{ _id: '1', _source: { field: 'value' } }],
          total: 1,
        },
      });

      const params = {
        services: mockServices,
        cacheKey: 'test-datatable-cache-key',
        queryString: 'source=logs',
      };

      const thunk = executeDataTableQuery(params);
      await thunk(mockDispatch, mockGetState, undefined);

      expect(mockDispatch).toHaveBeenCalledWith(
        expect.objectContaining({
          type: 'queryEditor/setIndividualQueryStatus',
          payload: {
            cacheKey: 'test-datatable-cache-key',
            status: expect.objectContaining({
              status: QueryExecutionStatus.READY,
            }),
          },
        })
      );
    });

    it('should use separate cache key from query string', async () => {
      const params = {
        services: mockServices,
        cacheKey: 'source=logs__datatable',
        queryString: 'source=logs',
      };

      const thunk = executeDataTableQuery(params);
      await thunk(mockDispatch, mockGetState, undefined);

      // Verify that results are stored with the cache key, not query string
      expect(setResults).toHaveBeenCalledWith({
        cacheKey: 'source=logs__datatable',
        results: expect.any(Object),
      });
    });

    it('keeps the partial-result warnings of the response in the stored result', async () => {
      const warning = {
        type: 'PARTIAL_RESULT',
        message: 'Results are partial: 1 of 4 shards did not return data.',
        detail: '_shards: total 4, successful 3, skipped 0, failed 0',
      };
      mockSearchSource.getDataFrame.mockReturnValue({ schema: {}, meta: { warnings: [warning] } });

      const thunk = executeDataTableQuery({
        services: mockServices,
        cacheKey: 'source=logs__datatable',
        queryString: 'source=logs',
      });
      await thunk(mockDispatch, mockGetState, undefined);

      expect(setResults).toHaveBeenCalledWith({
        cacheKey: 'source=logs__datatable',
        results: expect.objectContaining({ warnings: [warning] }),
      });
    });
  });

  describe('executeTabQuery', () => {
    let mockGetState: jest.Mock;
    let mockDispatch: jest.Mock;

    beforeEach(() => {
      mockGetState = jest.fn();
      mockDispatch = jest.fn();

      mockGetState.mockReturnValue({
        query: {
          query: 'source=logs',
          language: 'PPL',
          dataset: { id: 'test', type: 'INDEX_PATTERN' },
        },
        ui: {
          activeTabId: 'test-tab',
        },
      });

      const mockIndexPatterns = dataPublicModule.indexPatterns as any;
      mockIndexPatterns.isDefault.mockReturnValue(true);
      mockSearchSource.fetch.mockReset();
      mockSearchSource.fetch.mockResolvedValue({
        hits: {
          hits: [
            { _id: '1', _source: { field1: 'value1' } },
            { _id: '2', _source: { field2: 'value2' } },
          ],
          total: 2,
        },
        took: 5,
      });
    });

    it('should execute tab query successfully', async () => {
      const params = {
        services: mockServices,
        cacheKey: 'test-cache-key',
        queryString: 'source=logs',
      };

      const thunk = executeTabQuery(params);
      await thunk(mockDispatch, mockGetState, undefined);

      expect(mockServices.data.dataViews.get).toHaveBeenCalled();
      expect(mockSearchSource.fetch).toHaveBeenCalled();
      expect(setResults).toHaveBeenCalled();
      expect(mockDispatch).toHaveBeenCalledWith(
        expect.objectContaining({
          type: 'queryEditor/setIndividualQueryStatus',
          payload: expect.objectContaining({
            cacheKey: 'test-cache-key',
            status: expect.objectContaining({
              status: QueryExecutionStatus.READY,
            }),
          }),
        })
      );
    });

    it('should handle missing services gracefully', async () => {
      const params = {
        services: undefined as any,
        cacheKey: 'test-cache-key',
        queryString: 'source=logs',
      };

      const thunk = executeTabQuery(params);
      const result = await thunk(mockDispatch, mockGetState, undefined);

      expect(result.payload).toBeUndefined();
    });

    it('should handle dataset not found error', async () => {
      (mockServices.data.dataViews.get as jest.Mock).mockResolvedValue(null);

      const params = {
        services: mockServices,
        cacheKey: 'test-cache-key',
        queryString: 'source=logs',
      };

      const thunk = executeTabQuery(params);

      try {
        await thunk(mockDispatch, mockGetState, undefined);
      } catch (error) {
        expect(error.message).toBe('Dataset not found for query execution');
      }
    });

    it('should handle custom size parameter', async () => {
      const customSize = 1000;
      (mockServices.uiSettings.get as jest.Mock).mockImplementation((key: string) => {
        if (key === SAMPLE_SIZE_SETTING) return customSize;
        return false;
      });

      const params = {
        services: mockServices,
        cacheKey: 'test-cache-key',
        queryString: 'source=logs',
      };

      const thunk = executeTabQuery(params);
      await thunk(mockDispatch, mockGetState, undefined);

      expect(mockSearchSource.setFields).toHaveBeenCalledWith(
        expect.objectContaining({ size: customSize })
      );
    });

    it('should handle non-default dataView in time filter logic', async () => {
      const mockIndexPatterns = dataPublicModule.indexPatterns as any;
      mockIndexPatterns.isDefault.mockReturnValue(false);

      const params = {
        services: mockServices,
        cacheKey: 'test-cache-key',
        queryString: 'source=logs',
      };

      const thunk = executeTabQuery(params);
      await thunk(mockDispatch, mockGetState, undefined);

      expect(mockSearchSource.setParent).toHaveBeenCalled();
    });

    it('should set query status to LOADING initially', async () => {
      const params = {
        services: mockServices,
        cacheKey: 'test-cache-key',
        queryString: 'source=logs',
      };

      const thunk = executeTabQuery(params);
      await thunk(mockDispatch, mockGetState, undefined);

      expect(mockDispatch).toHaveBeenCalledWith(
        expect.objectContaining({
          type: 'queryEditor/setIndividualQueryStatus',
          payload: {
            cacheKey: 'test-cache-key',
            status: expect.objectContaining({
              status: QueryExecutionStatus.LOADING,
            }),
          },
        })
      );
    });

    it('should set query status to READY when results found', async () => {
      mockSearchSource.fetch.mockResolvedValue({
        hits: {
          hits: [{ _id: '1', _source: { field: 'value' } }],
          total: 1,
        },
      });

      const params = {
        services: mockServices,
        cacheKey: 'test-cache-key',
        queryString: 'source=logs',
      };

      const thunk = executeTabQuery(params);
      await thunk(mockDispatch, mockGetState, undefined);

      expect(mockDispatch).toHaveBeenCalledWith(
        expect.objectContaining({
          type: 'queryEditor/setIndividualQueryStatus',
          payload: {
            cacheKey: 'test-cache-key',
            status: expect.objectContaining({
              status: QueryExecutionStatus.READY,
            }),
          },
        })
      );
    });

    it('should set query status to NO_RESULTS when no hits found', async () => {
      mockSearchSource.fetch.mockResolvedValue({
        hits: {
          hits: [],
          total: 0,
        },
      });

      const params = {
        services: mockServices,
        cacheKey: 'test-cache-key',
        queryString: 'source=logs',
      };

      const thunk = executeTabQuery(params);
      await thunk(mockDispatch, mockGetState, undefined);

      expect(mockDispatch).toHaveBeenCalledWith(
        expect.objectContaining({
          type: 'queryEditor/setIndividualQueryStatus',
          payload: {
            cacheKey: 'test-cache-key',
            status: expect.objectContaining({
              status: QueryExecutionStatus.NO_RESULTS,
            }),
          },
        })
      );
    });

    it('should handle inspector request stats', async () => {
      const params = {
        services: mockServices,
        cacheKey: 'test-cache-key',
        queryString: 'source=logs',
      };

      const thunk = executeTabQuery(params);
      await thunk(mockDispatch, mockGetState, undefined);

      expect(mockInspectorRequest.stats).toHaveBeenCalled();
      expect(mockInspectorRequest.json).toHaveBeenCalled();
      expect(mockInspectorRequest.ok).toHaveBeenCalled();
    });
  });

  describe('Edge Cases and Error Handling', () => {
    it('should handle moment duration calculations in transformAggregationToChartData', () => {
      const rawResults = {
        hits: { hits: [], total: 0 },
        aggregations: {
          histogram: {
            buckets: [
              { key: 1609459200000, doc_count: 5 },
              { key: 1609462800000, doc_count: 3 },
            ],
          },
        },
        elapsedMs: 100,
      } as any;

      const result = defaultResultsProcessor(rawResults, mockDataView);

      expect(result.chartData!.ordered.interval).toBeDefined();
      expect(result.chartData!.ordered.intervalOpenSearchValue).toBe(3600000); // 1 hour in ms
    });

    it('should handle missing aggregations gracefully', () => {
      const rawResults = {
        hits: { hits: [], total: 0 },
        elapsedMs: 50,
      } as any;

      const result = defaultResultsProcessor(rawResults, mockDataView);

      expect(result.chartData).toBeUndefined();
      expect(result.bucketInterval).toBeUndefined();
    });

    it('should handle dataView without timeFieldName in chart data', () => {
      const dataViewWithoutTime = { ...mockDataView, timeFieldName: undefined } as any;
      const rawResults = {
        hits: { hits: [], total: 0 },
        aggregations: {
          histogram: {
            buckets: [{ key: 1609459200000, doc_count: 5 }],
          },
        },
        elapsedMs: 100,
      } as any;

      const result = defaultResultsProcessor(rawResults, dataViewWithoutTime);

      expect(result.chartData!.xAxisLabel).toBe('Time');
    });

    it('should handle complex field flattening in defaultResultsProcessor', () => {
      const complexDataView = {
        ...mockDataView,
        flattenHit: jest.fn((hit) => {
          const flattened: any = {};
          if (hit._source.nested?.field1) flattened['nested.field1'] = hit._source.nested.field1;
          if (hit._source.nested?.field2) flattened['nested.field2'] = hit._source.nested.field2;
          if (hit._source.simple) flattened.simple = hit._source.simple;
          return flattened;
        }),
      } as any;

      const rawResults = {
        hits: {
          hits: [
            {
              _id: '1',
              _source: { nested: { field1: 'value1', field2: 'value2' }, simple: 'simple1' },
            },
            { _id: '2', _source: { nested: { field1: 'value3' }, simple: 'simple2' } },
          ],
          total: 2,
        },
        elapsedMs: 100,
      } as any;

      const result = defaultResultsProcessor(rawResults, complexDataView);

      expect(result.fieldCounts).toEqual({
        'nested.field1': 2,
        'nested.field2': 1,
        simple: 2,
      });
    });
  });

  describe('Integration Tests', () => {
    const mockDefaultPreparePplQuery =
      languagesModule.defaultPreparePplQuery as jest.MockedFunction<
        typeof languagesModule.defaultPreparePplQuery
      >;

    it('should handle full query execution flow', async () => {
      mockDefaultPreparePplQuery.mockReturnValue({
        query: 'source=test-dataset | stats count()',
        language: 'PPL',
        dataset: { id: 'test-dataset', title: 'test-dataset', type: 'INDEX_PATTERN' },
      });

      const mockState = {
        query: { query: 'source=test-dataset | stats count()', language: 'PPL', dataset: null },
        ui: { activeTabId: '' },
        results: {},
        legacy: { interval: '1h' },
        queryEditor: { breakdownField: undefined, queryStatusMap: {} },
      };

      const mockGetState = jest.fn().mockReturnValue(mockState);
      const mockDispatch = jest.fn();

      const thunk = executeQueries({ services: mockServices });
      await thunk(mockDispatch, mockGetState, undefined);

      expect(mockDispatch).toHaveBeenCalledWith(
        expect.objectContaining({ type: 'query/executeQueries/fulfilled' })
      );
    });

    it('should handle multiple concurrent queries', async () => {
      const promises = [
        executeTabQuery({
          services: mockServices,
          cacheKey: 'tab-query',
          queryString: 'source=logs',
        }),
        executeDataTableQuery({
          services: mockServices,
          cacheKey: 'datatable-query',
          queryString: 'source=logs',
        }),
      ];

      const mockGetState = jest.fn().mockReturnValue({
        query: {
          query: 'source=logs',
          language: 'PPL',
          dataset: { id: 'test', type: 'INDEX_PATTERN' },
        },
        legacy: { interval: '1h' },
        ui: { activeTabId: 'test-tab' },
        queryEditor: { breakdownField: undefined, queryStatusMap: {} },
      });
      const mockDispatch = jest.fn();

      const results = await Promise.all(
        promises.map((thunk) => thunk(mockDispatch, mockGetState, undefined))
      );

      expect(results).toHaveLength(2);
      expect(mockSearchSource.fetch).toHaveBeenCalledTimes(2);
    });
  });
});
