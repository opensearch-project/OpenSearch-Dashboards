/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { render, screen } from '@testing-library/react';
import { Provider } from 'react-redux';
import { configureStore } from '@reduxjs/toolkit';
import { DiscoverChartContainer } from './discover_chart_container';
import {
  legacyReducer,
  uiReducer,
  queryReducer,
  resultsReducer,
  queryEditorReducer,
  resultsCache,
  clearResultsCache,
  setResults,
} from '../../application/utils/state_management/slices';
import { ExploreFlavor } from '../../../common';
import { useFlavorId } from '../../helpers/use_flavor_id';
import { useDatasetContext } from '../../application/context/dataset_context/dataset_context';
import { QueryExecutionStatus, EditorMode } from '../../application/utils/state_management/types';

const mockUseFlavorId = useFlavorId as jest.MockedFunction<typeof useFlavorId>;
const mockUseDatasetContext = useDatasetContext as jest.MockedFunction<typeof useDatasetContext>;

// Mock the hooks and components
jest.mock('../../../../opensearch_dashboards_react/public', () => ({
  useOpenSearchDashboards: jest.fn(() => ({
    services: {
      uiSettings: {
        get: jest.fn(),
      },
      data: {
        query: {
          timefilter: {
            timefilter: {
              getTime: jest.fn(() => ({ from: 'now-15m', to: 'now' })),
            },
          },
        },
        search: {
          aggs: {
            createAggConfigs: jest.fn(),
          },
        },
      },
    },
  })),
  withOpenSearchDashboards: jest.fn((component) => component),
}));

jest.mock('../../application/context/dataset_context/dataset_context', () => ({
  useDatasetContext: jest.fn(() => ({
    dataset: {
      isTimeBased: jest.fn(() => true),
      timeFieldName: '@timestamp',
    },
  })),
}));

jest.mock('./explore_logs_chart', () => ({
  ExploreLogsChart: ({ chartData }: { chartData: any }) => (
    <div data-test-subj="explore-logs-chart">
      Logs Chart with data: {chartData ? 'present' : 'absent'}
    </div>
  ),
}));

jest.mock('./explore_traces_chart', () => ({
  ExploreTracesChart: ({ requestChartData }: { requestChartData: any }) => (
    <div data-test-subj="explore-traces-chart">
      Traces Chart with data: {requestChartData ? 'present' : 'absent'}
    </div>
  ),
}));

jest.mock('../../helpers/use_flavor_id', () => ({
  useFlavorId: jest.fn(() => 'logs'),
}));

jest.mock('../../application/utils/state_management/actions/trace_query_actions', () => ({
  prepareTraceCacheKeys: jest.fn(() => ({
    requestCacheKey: 'trace-requests:test-query',
    errorCacheKey: 'trace-errors:test-query',
    latencyCacheKey: 'trace-latency:test-query',
  })),
}));

jest.mock('../../application/utils/state_management/actions/query_actions', () => ({
  histogramResultsProcessor: jest.fn(() => ({
    chartData: { values: [], xAxisOrderedValues: [] },
    bucketInterval: { scale: false, description: '1h' },
    hits: { total: 10 },
  })),
  defaultPrepareQueryString: jest.fn(() => 'test-cache-key'),
  prepareHistogramCacheKey: jest.fn(() => 'histogram:test-cache-key'),
  prepareRowHistogramCacheKey: jest.fn(() => 'rowHistogram:test-cache-key'),
  defaultResultsProcessor: jest.fn(() => ({
    hits: { hits: [], total: 10, max_score: 1.0 },
    fieldCounts: {},
  })),
  executeRequestCountQuery: jest.fn(() => ({
    type: 'query/executeRequestCountQuery/pending',
    payload: undefined,
    meta: { requestId: 'test', arg: {} },
  })),
  executeErrorCountQuery: jest.fn(() => ({
    type: 'query/executeErrorCountQuery/pending',
    payload: undefined,
    meta: { requestId: 'test', arg: {} },
  })),
  executeLatencyQuery: jest.fn(() => ({
    type: 'query/executeLatencyQuery/pending',
    payload: undefined,
    meta: { requestId: 'test', arg: {} },
  })),
}));

jest.mock(
  '../../application/utils/state_management/actions/processors/trace_aggregation_processor',
  () => ({
    processTraceAggregationResults: jest.fn(() => ({
      requestChartData: { values: [], xAxisOrderedValues: [] },
      errorChartData: { values: [], xAxisOrderedValues: [] },
      latencyChartData: { values: [], xAxisOrderedValues: [] },
      bucketInterval: { scale: false, description: '1h' },
      hits: { total: 10 },
    })),
  })
);

jest.mock('../../application/utils/state_management/actions/utils', () => ({
  createHistogramConfigWithInterval: jest.fn(() => ({
    histogramConfigs: undefined,
    aggs: {},
    effectiveInterval: '5m',
    finalInterval: '5m',
    fromDate: '2023-01-01 00:00:00.000',
    toDate: '2023-01-01 01:00:00.000',
    timeFieldName: 'endTime',
  })),
}));

const fullTestResult = {
  elapsedMs: 100,
  took: 10,
  timed_out: false,
  _shards: { total: 1, successful: 1, skipped: 0, failed: 0 },
  hits: {
    hits: [
      {
        _id: '1',
        _index: 'test-index',
        _source: { message: 'test log', '@timestamp': '2023-01-01T00:00:00Z' },
      },
    ],
    total: 1,
    max_score: 1.0,
  },
  fieldSchema: [
    { name: 'message', type: 'string' },
    { name: '@timestamp', type: 'date' },
  ],
};

describe('DiscoverChartContainer', () => {
  const createMockStore = (hasResults = true, breakdownField?: string, queryStatusMap = {}) => {
    return configureStore({
      reducer: {
        legacy: legacyReducer,
        ui: uiReducer,
        query: queryReducer,
        results: resultsReducer,
        queryEditor: queryEditorReducer,
      },
      preloadedState: {
        legacy: {
          savedSearch: undefined,
          savedQuery: undefined,
          columns: [],
          sort: [],
          interval: '1h',
          isDirty: false,
          lineCount: undefined,
        },
        // @ts-expect-error TS2741 TODO(ts-error): fixme
        ui: {
          activeTabId: 'logs',
          showHistogram: true,
        },
        query: {
          query: 'source=logs',
          language: 'PPL',
          dataset: {
            id: 'test-dataset',
            title: 'test-dataset',
            type: 'INDEX_PATTERN',
          },
        },
        queryEditor: {
          breakdownField,
          queryStatusMap,
          overallQueryStatus: {
            status: QueryExecutionStatus.READY,
            elapsedMs: 100,
            startTime: Date.now(),
          },
          editorMode: EditorMode.Query,
          promptModeIsAvailable: false,
          promptToQueryIsLoading: false,
          summaryAgentIsAvailable: false,
          lastExecutedPrompt: '',
          lastExecutedTranslatedQuery: '',
          queryExecutionButtonStatus: 'REFRESH',
          isQueryEditorDirty: false,
          hasUserInitiatedQuery: false,
        },
        results: hasResults
          ? {
              'test-cache-key': { total: 1, elapsedMs: 100, fieldSchema: [], hasResults: true },
              'histogram:test-cache-key': {
                total: 1,
                elapsedMs: 100,
                fieldSchema: [],
                hasResults: true,
              },
              'trace-requests:test-query': {
                total: 1,
                elapsedMs: 100,
                fieldSchema: [],
                hasResults: true,
              },
              'trace-errors:test-query': {
                total: 1,
                elapsedMs: 100,
                fieldSchema: [],
                hasResults: true,
              },
              'trace-latency:test-query': {
                total: 1,
                elapsedMs: 100,
                fieldSchema: [],
                hasResults: true,
              },
            }
          : {},
      },
    });
  };

  const renderComponent = (
    hasResults = true,
    flavorId = ExploreFlavor.Logs,
    breakdownField?: string,
    queryStatusMap = {},
    extraResults: Record<string, unknown> = {}
  ) => {
    mockUseFlavorId.mockReturnValue(flavorId);
    const store = createMockStore(hasResults, breakdownField, queryStatusMap);
    // The store here has no results-cache middleware, so the full result is cached by hand.
    Object.entries(extraResults).forEach(([cacheKey, results]) => {
      resultsCache.set(cacheKey, results as any);
      store.dispatch(setResults({ cacheKey, results: results as any }));
    });
    return render(
      <Provider store={store}>
        <DiscoverChartContainer />
      </Provider>
    );
  };

  beforeEach(() => {
    jest.clearAllMocks();
    resultsCache.set('test-cache-key', fullTestResult as any);
    resultsCache.set('histogram:test-cache-key', fullTestResult as any);
    resultsCache.set('trace-requests:test-query', fullTestResult as any);
    resultsCache.set('trace-errors:test-query', fullTestResult as any);
    resultsCache.set('trace-latency:test-query', fullTestResult as any);
  });

  afterEach(() => {
    clearResultsCache();
  });

  it('renders logs chart when flavor is logs and data is available', () => {
    renderComponent(true, ExploreFlavor.Logs);
    expect(screen.getByTestId('explore-logs-chart')).toBeInTheDocument();
    expect(screen.queryByTestId('explore-traces-chart')).not.toBeInTheDocument();
  });

  it('renders traces chart when flavor is traces and data is available', () => {
    renderComponent(true, ExploreFlavor.Traces);
    expect(screen.getByTestId('explore-traces-chart')).toBeInTheDocument();
    expect(screen.queryByTestId('explore-logs-chart')).not.toBeInTheDocument();
  });

  it('returns null when no results are available', () => {
    const { container } = renderComponent(false);
    expect(container.firstChild).toBeNull();
  });

  it('returns null when dataset is not time-based', () => {
    // Mock dataset context to return non-time-based dataset
    mockUseDatasetContext.mockReturnValue({
      dataset: {
        isTimeBased: jest.fn(() => false),
        timeFieldName: undefined,
      } as any,
      isLoading: false,
      error: null,
    } as any);

    const { container } = renderComponent(true);
    expect(container.firstChild).toBeNull();
  });

  it('returns null when logs flavor has no chart data', () => {
    // Mock histogramResultsProcessor to return null chartData
    const { histogramResultsProcessor } = jest.requireMock(
      '../../application/utils/state_management/actions/query_actions'
    );
    histogramResultsProcessor.mockReturnValueOnce({
      chartData: null,
      bucketInterval: { scale: false, description: '1h' },
      hits: { total: 10 },
    });

    const { container } = renderComponent(true, ExploreFlavor.Logs);
    expect(container.firstChild).toBeNull();
  });

  it('returns null when traces flavor has no request chart data', () => {
    // Mock processTraceAggregationResults to return null requestChartData
    const { processTraceAggregationResults } = jest.requireMock(
      '../../application/utils/state_management/actions/processors/trace_aggregation_processor'
    );
    processTraceAggregationResults.mockReturnValueOnce({
      requestChartData: null,
      errorChartData: { values: [], xAxisOrderedValues: [] },
      latencyChartData: { values: [], xAxisOrderedValues: [] },
      bucketInterval: { scale: false, description: '1h' },
      hits: { total: 10 },
    });

    const { container } = renderComponent(true, ExploreFlavor.Traces);
    expect(container.firstChild).toBeNull();
  });

  // An aggregation publishes nothing until it completes, so the chart can arrive seconds after the
  // results below it. Without reserved space those results get pushed down when it lands.
  describe('while the chart query is still running', () => {
    const loading = (key: string) => ({ [key]: { status: QueryExecutionStatus.LOADING } });

    // An earlier test replaces the dataset with a non-time-based one, and clearAllMocks does not
    // restore implementations, so these set it explicitly rather than inherit whatever ran before.
    beforeEach(() => {
      mockUseDatasetContext.mockReturnValue({
        dataset: {
          id: 'test-dataset',
          title: 'test-*',
          timeFieldName: '@timestamp',
          isTimeBased: jest.fn(() => true),
        },
        isLoading: false,
        error: null,
      } as any);
    });

    it('reserves the chart height for logs instead of rendering nothing', () => {
      renderComponent(false, ExploreFlavor.Logs, undefined, loading('histogram:test-cache-key'));

      const placeholder = screen.getByTestId('dscChartLoadingPlaceholder');
      expect(placeholder).toBeInTheDocument();
      expect(placeholder).toHaveStyle({ height: '137px' });
    });

    it('reserves the taller chart height for traces', () => {
      renderComponent(false, ExploreFlavor.Traces, undefined, loading('trace-requests:test-query'));

      expect(screen.getByTestId('dscChartLoadingPlaceholder')).toHaveStyle({ height: '147px' });
    });

    it('renders nothing once the query is no longer loading and has no data', () => {
      const { container } = renderComponent(false, ExploreFlavor.Logs, undefined, {
        'histogram:test-cache-key': { status: QueryExecutionStatus.READY },
      });

      expect(container.firstChild).toBeNull();
    });

    it('reserves nothing for a non-time-based dataset, which has no histogram', () => {
      mockUseDatasetContext.mockReturnValue({
        dataset: {
          id: 'test-dataset',
          title: 'test-*',
          timeFieldName: undefined,
          isTimeBased: jest.fn(() => false),
        },
        isLoading: false,
        error: null,
      } as any);

      const { container } = renderComponent(
        false,
        ExploreFlavor.Logs,
        undefined,
        loading('histogram:test-cache-key')
      );

      expect(container.firstChild).toBeNull();
    });

    it('gives way to the real chart once data arrives', () => {
      renderComponent(true, ExploreFlavor.Logs, undefined, loading('histogram:test-cache-key'));

      expect(screen.getByTestId('explore-logs-chart')).toBeInTheDocument();
      expect(screen.queryByTestId('dscChartLoadingPlaceholder')).not.toBeInTheDocument();
    });
  });

  describe('Breakdown cache key logic', () => {
    beforeEach(() => {
      jest.clearAllMocks();
      mockUseDatasetContext.mockReturnValue({
        dataset: {
          isTimeBased: jest.fn(() => true),
          timeFieldName: '@timestamp',
        } as any,
        isLoading: false,
        error: null,
      } as any);
    });

    it('uses breakdown cache key when breakdownField is set', () => {
      const { prepareHistogramCacheKey } = jest.requireMock(
        '../../application/utils/state_management/actions/query_actions'
      );

      prepareHistogramCacheKey.mockImplementation((_query: any, isBreakdown: boolean) => {
        return isBreakdown ? 'histogram:breakdown-cache-key' : 'histogram:test-cache-key';
      });

      renderComponent(true, ExploreFlavor.Logs, 'status.keyword', {});

      expect(prepareHistogramCacheKey).toHaveBeenCalledWith(
        expect.objectContaining({
          query: 'source=logs',
          language: 'PPL',
        }),
        true
      );

      expect(prepareHistogramCacheKey).toHaveBeenCalledWith(
        expect.objectContaining({
          query: 'source=logs',
          language: 'PPL',
        }),
        false
      );
    });

    describe('with a histogram counted from the streamed rows', () => {
      const rowResult = { ...fullTestResult, elapsedMs: 7 };
      const chartedFrom = () => {
        const { histogramResultsProcessor } = jest.requireMock(
          '../../application/utils/state_management/actions/query_actions'
        );
        return histogramResultsProcessor.mock.calls.map(([raw]: any[]) => raw);
      };
      const rowStatus = {
        'rowHistogram:test-cache-key': { status: QueryExecutionStatus.LOADING },
      };

      const rows = { 'rowHistogram:test-cache-key': rowResult };

      it('charts the counted rows while the table streams', () => {
        renderComponent(true, ExploreFlavor.Logs, undefined, rowStatus, rows);

        expect(chartedFrom()).toContain(rowResult);
        expect(chartedFrom()).not.toContain(fullTestResult);
      });

      const tableEnded = (streaming: Record<string, unknown>) => ({
        'test-cache-key': {
          status: QueryExecutionStatus.READY,
          streaming: { isPolling: false, aborted: false, ...streaming },
        },
      });

      it('replaces the counted rows with the histogram query once the stream finishes', () => {
        renderComponent(true, ExploreFlavor.Logs, undefined, tableEnded({}), rows);

        expect(chartedFrom()[chartedFrom().length - 1]).toBe(fullTestResult);
      });

      it('keeps the counted rows after Stop', () => {
        renderComponent(true, ExploreFlavor.Logs, undefined, tableEnded({ aborted: true }), rows);

        expect(chartedFrom()).toContain(rowResult);
        expect(chartedFrom()).not.toContain(fullTestResult);
      });

      it('keeps the counted rows until the histogram query returns', () => {
        renderComponent(false, ExploreFlavor.Logs, undefined, tableEnded({}), rows);

        expect(chartedFrom()).toContain(rowResult);
      });

      it('charts the histogram query when nothing was counted', () => {
        renderComponent(true, ExploreFlavor.Logs);

        expect(chartedFrom()).toContain(fullTestResult);
        expect(chartedFrom()).not.toContain(rowResult);
      });

      it('charts the breakdown query when a breakdown field is set', () => {
        const { prepareHistogramCacheKey } = jest.requireMock(
          '../../application/utils/state_management/actions/query_actions'
        );
        prepareHistogramCacheKey.mockImplementation((_q: any, isBreakdown: boolean) =>
          isBreakdown ? 'histogram:breakdown-cache-key' : 'histogram:test-cache-key'
        );

        renderComponent(true, ExploreFlavor.Logs, 'service', rowStatus, rows);

        expect(chartedFrom()).not.toContain(rowResult);
      });
    });

    it('uses standard cache key when no breakdownField is set', () => {
      const { prepareHistogramCacheKey } = jest.requireMock(
        '../../application/utils/state_management/actions/query_actions'
      );

      prepareHistogramCacheKey.mockImplementation((_query: any, isBreakdown: boolean) => {
        return isBreakdown ? 'histogram:breakdown-cache-key' : 'histogram:test-cache-key';
      });

      renderComponent(true, ExploreFlavor.Logs, undefined, {});

      expect(prepareHistogramCacheKey).toHaveBeenCalledWith(
        expect.objectContaining({
          query: 'source=logs',
          language: 'PPL',
        }),
        false
      );

      const breakdownCalls = prepareHistogramCacheKey.mock.calls.filter(
        (call: any[]) => call[1] === true
      );
      expect(breakdownCalls.length).toBe(0);
    });

    it('falls back to standard cache key when breakdown has error', () => {
      const { prepareHistogramCacheKey, histogramResultsProcessor } = jest.requireMock(
        '../../application/utils/state_management/actions/query_actions'
      );

      prepareHistogramCacheKey.mockImplementation((_query: any, isBreakdown: boolean) => {
        return isBreakdown ? 'histogram:breakdown-cache-key' : 'histogram:test-cache-key';
      });

      histogramResultsProcessor.mockReturnValue({
        chartData: { values: [], xAxisOrderedValues: [] },
        bucketInterval: { scale: false, description: '1h' },
        hits: { total: 10 },
      });

      const queryStatusMap = {
        'histogram:breakdown-cache-key': {
          status: QueryExecutionStatus.ERROR,
          error: {
            statusCode: 400,
            error: 'Bad Request',
            message: {
              details: 'Breakdown query failed',
              reason: 'Query execution error',
              type: 'query_exception',
            },
            originalErrorMessage: 'Breakdown query failed',
          },
          elapsedMs: 100,
          startTime: Date.now(),
        },
        'histogram:test-cache-key': {
          status: QueryExecutionStatus.READY,
          elapsedMs: 50,
          startTime: Date.now(),
        },
      };

      const store = configureStore({
        reducer: {
          legacy: legacyReducer,
          ui: uiReducer,
          query: queryReducer,
          results: resultsReducer,
          queryEditor: queryEditorReducer,
        },
        preloadedState: {
          legacy: {
            savedSearch: undefined,
            savedQuery: undefined,
            columns: [],
            sort: [],
            interval: '1h',
            isDirty: false,
            lineCount: undefined,
          },
          // @ts-expect-error TS2741 TODO(ts-error): fixme
          ui: {
            activeTabId: 'logs',
            showHistogram: true,
          },
          query: {
            query: 'source=logs',
            language: 'PPL',
            dataset: {
              id: 'test-dataset',
              title: 'test-dataset',
              type: 'INDEX_PATTERN',
            },
          },
          queryEditor: {
            breakdownField: 'status.keyword',
            queryStatusMap,
            overallQueryStatus: {
              status: QueryExecutionStatus.READY,
              elapsedMs: 100,
              startTime: Date.now(),
            },
            editorMode: EditorMode.Query,
            promptModeIsAvailable: false,
            promptToQueryIsLoading: false,
            summaryAgentIsAvailable: false,
            lastExecutedPrompt: '',
            lastExecutedTranslatedQuery: '',
            queryExecutionButtonStatus: 'REFRESH',
            isQueryEditorDirty: false,
            hasUserInitiatedQuery: false,
          },
          results: {
            'histogram:test-cache-key': {
              total: 1,
              elapsedMs: 100,
              fieldSchema: [],
              hasResults: true,
            },
          },
        },
      });

      resultsCache.set('histogram:test-cache-key', fullTestResult as any);
      mockUseFlavorId.mockReturnValue(ExploreFlavor.Logs);
      render(
        <Provider store={store}>
          <DiscoverChartContainer />
        </Provider>
      );

      expect(screen.getByTestId('explore-logs-chart')).toBeInTheDocument();
    });

    it('detects breakdown error correctly (hasBreakdownError logic)', () => {
      const { prepareHistogramCacheKey, histogramResultsProcessor } = jest.requireMock(
        '../../application/utils/state_management/actions/query_actions'
      );

      prepareHistogramCacheKey.mockImplementation((_query: any, isBreakdown: boolean) => {
        return isBreakdown ? 'histogram:breakdown-cache-key' : 'histogram:test-cache-key';
      });

      histogramResultsProcessor.mockReturnValue({
        chartData: { values: [], xAxisOrderedValues: [] },
        bucketInterval: { scale: false, description: '1h' },
        hits: { total: 10 },
      });

      const queryStatusMapWithBreakdownError = {
        'histogram:breakdown-cache-key': {
          status: QueryExecutionStatus.ERROR,
          error: {
            statusCode: 400,
            error: 'Bad Request',
            message: {
              details: 'Breakdown query failed',
              reason: 'Query execution error',
              type: 'query_exception',
            },
            originalErrorMessage: 'Breakdown query failed',
          },
          elapsedMs: 100,
          startTime: Date.now(),
        },
        'histogram:test-cache-key': {
          status: QueryExecutionStatus.READY,
          elapsedMs: 50,
          startTime: Date.now(),
        },
      };

      const store1 = configureStore({
        reducer: {
          legacy: legacyReducer,
          ui: uiReducer,
          query: queryReducer,
          results: resultsReducer,
          queryEditor: queryEditorReducer,
        },
        preloadedState: {
          legacy: {
            savedSearch: undefined,
            savedQuery: undefined,
            columns: [],
            sort: [],
            interval: '1h',
            isDirty: false,
            lineCount: undefined,
          },
          // @ts-expect-error TS2741 TODO(ts-error): fixme
          ui: {
            activeTabId: 'logs',
            showHistogram: true,
          },
          query: {
            query: 'source=logs',
            language: 'PPL',
            dataset: {
              id: 'test-dataset',
              title: 'test-dataset',
              type: 'INDEX_PATTERN',
            },
          },
          queryEditor: {
            breakdownField: 'status.keyword',
            queryStatusMap: queryStatusMapWithBreakdownError,
            overallQueryStatus: {
              status: QueryExecutionStatus.READY,
              elapsedMs: 100,
              startTime: Date.now(),
            },
            editorMode: EditorMode.Query,
            promptModeIsAvailable: false,
            promptToQueryIsLoading: false,
            summaryAgentIsAvailable: false,
            lastExecutedPrompt: '',
            lastExecutedTranslatedQuery: '',
            queryExecutionButtonStatus: 'REFRESH',
            isQueryEditorDirty: false,
            hasUserInitiatedQuery: false,
          },
          results: {
            'histogram:test-cache-key': {
              total: 1,
              elapsedMs: 100,
              fieldSchema: [],
              hasResults: true,
            },
          },
        },
      });

      resultsCache.set('histogram:test-cache-key', fullTestResult as any);
      mockUseFlavorId.mockReturnValue(ExploreFlavor.Logs);
      const { rerender } = render(
        <Provider store={store1}>
          <DiscoverChartContainer />
        </Provider>
      );

      expect(screen.getByTestId('explore-logs-chart')).toBeInTheDocument();

      prepareHistogramCacheKey.mockClear();
      prepareHistogramCacheKey.mockImplementation((_query: any, isBreakdown: boolean) => {
        return isBreakdown ? 'histogram:breakdown-cache-key' : 'histogram:test-cache-key';
      });

      const queryStatusMapWithBothErrors = {
        'histogram:breakdown-cache-key': {
          status: QueryExecutionStatus.ERROR,
          error: {
            statusCode: 400,
            error: 'Bad Request',
            message: {
              details: 'Breakdown query failed',
              reason: 'Query execution error',
              type: 'query_exception',
            },
            originalErrorMessage: 'Breakdown query failed',
          },
          elapsedMs: 100,
          startTime: Date.now(),
        },
        'histogram:test-cache-key': {
          status: QueryExecutionStatus.ERROR,
          error: {
            statusCode: 400,
            error: 'Bad Request',
            message: {
              details: 'Standard query failed',
              reason: 'Query execution error',
              type: 'query_exception',
            },
            originalErrorMessage: 'Standard query failed',
          },
          elapsedMs: 50,
          startTime: Date.now(),
        },
      };

      const store2 = configureStore({
        reducer: {
          legacy: legacyReducer,
          ui: uiReducer,
          query: queryReducer,
          results: resultsReducer,
          queryEditor: queryEditorReducer,
        },
        preloadedState: {
          legacy: {
            savedSearch: undefined,
            savedQuery: undefined,
            columns: [],
            sort: [],
            interval: '1h',
            isDirty: false,
            lineCount: undefined,
          },
          // @ts-expect-error TS2741 TODO(ts-error): fixme
          ui: {
            activeTabId: 'logs',
            showHistogram: true,
          },
          query: {
            query: 'source=logs',
            language: 'PPL',
            dataset: {
              id: 'test-dataset',
              title: 'test-dataset',
              type: 'INDEX_PATTERN',
            },
          },
          queryEditor: {
            breakdownField: 'status.keyword',
            queryStatusMap: queryStatusMapWithBothErrors,
            overallQueryStatus: {
              status: QueryExecutionStatus.READY,
              elapsedMs: 100,
              startTime: Date.now(),
            },
            editorMode: EditorMode.Query,
            promptModeIsAvailable: false,
            promptToQueryIsLoading: false,
            summaryAgentIsAvailable: false,
            lastExecutedPrompt: '',
            lastExecutedTranslatedQuery: '',
            queryExecutionButtonStatus: 'REFRESH',
            isQueryEditorDirty: false,
            hasUserInitiatedQuery: false,
          },
          results: {
            'histogram:breakdown-cache-key': {
              total: 1,
              elapsedMs: 100,
              fieldSchema: [],
              hasResults: true,
            },
          },
        },
      });

      resultsCache.set('histogram:breakdown-cache-key', fullTestResult as any);
      rerender(
        <Provider store={store2}>
          <DiscoverChartContainer />
        </Provider>
      );

      expect(screen.getByTestId('explore-logs-chart')).toBeInTheDocument();
    });

    it('does not detect breakdown error when breakdown succeeds', () => {
      const { prepareHistogramCacheKey, histogramResultsProcessor } = jest.requireMock(
        '../../application/utils/state_management/actions/query_actions'
      );

      prepareHistogramCacheKey.mockImplementation((_query: any, isBreakdown: boolean) => {
        return isBreakdown ? 'histogram:breakdown-cache-key' : 'histogram:test-cache-key';
      });

      histogramResultsProcessor.mockReturnValue({
        chartData: { values: [], xAxisOrderedValues: [] },
        bucketInterval: { scale: false, description: '1h' },
        hits: { total: 10 },
      });

      const queryStatusMapWithSuccess = {
        'histogram:breakdown-cache-key': {
          status: QueryExecutionStatus.READY,
          elapsedMs: 100,
          startTime: Date.now(),
        },
        'histogram:test-cache-key': {
          status: QueryExecutionStatus.READY,
          elapsedMs: 50,
          startTime: Date.now(),
        },
      };

      const store = configureStore({
        reducer: {
          legacy: legacyReducer,
          ui: uiReducer,
          query: queryReducer,
          results: resultsReducer,
          queryEditor: queryEditorReducer,
        },
        preloadedState: {
          legacy: {
            savedSearch: undefined,
            savedQuery: undefined,
            columns: [],
            sort: [],
            interval: '1h',
            isDirty: false,
            lineCount: undefined,
          },
          // @ts-expect-error TS2741 TODO(ts-error): fixme
          ui: {
            activeTabId: 'logs',
            showHistogram: true,
          },
          query: {
            query: 'source=logs',
            language: 'PPL',
            dataset: {
              id: 'test-dataset',
              title: 'test-dataset',
              type: 'INDEX_PATTERN',
            },
          },
          queryEditor: {
            breakdownField: 'status.keyword',
            queryStatusMap: queryStatusMapWithSuccess,
            overallQueryStatus: {
              status: QueryExecutionStatus.READY,
              elapsedMs: 100,
              startTime: Date.now(),
            },
            editorMode: EditorMode.Query,
            promptModeIsAvailable: false,
            promptToQueryIsLoading: false,
            summaryAgentIsAvailable: false,
            lastExecutedPrompt: '',
            lastExecutedTranslatedQuery: '',
            queryExecutionButtonStatus: 'REFRESH',
            isQueryEditorDirty: false,
            hasUserInitiatedQuery: false,
          },
          results: {
            'histogram:breakdown-cache-key': {
              total: 1,
              elapsedMs: 100,
              fieldSchema: [],
              hasResults: true,
            },
          },
        },
      });

      resultsCache.set('histogram:breakdown-cache-key', fullTestResult as any);
      mockUseFlavorId.mockReturnValue(ExploreFlavor.Logs);
      render(
        <Provider store={store}>
          <DiscoverChartContainer />
        </Provider>
      );

      expect(screen.getByTestId('explore-logs-chart')).toBeInTheDocument();
    });
  });
});
