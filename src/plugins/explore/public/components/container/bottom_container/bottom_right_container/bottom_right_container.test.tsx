/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { fireEvent, render, screen } from '@testing-library/react';
import { Provider } from 'react-redux';
import { configureStore } from '@reduxjs/toolkit';

// Mock the components
jest.mock(
  '../../../../application/legacy/discover/application/components/no_index_patterns/no_index_patterns',
  () => ({
    DiscoverNoIndexPatterns: () => <div data-test-subj="no-index-patterns">No Index Patterns</div>,
  })
);

jest.mock(
  '../../../../application/legacy/discover/application/components/uninitialized/uninitialized',
  () => ({
    DiscoverUninitialized: ({
      onRefresh,
      requiresExplicitRun,
      explicitRunText,
    }: {
      onRefresh: () => void;
      requiresExplicitRun?: boolean;
      explicitRunText?: string;
    }) => (
      <div
        data-test-subj="uninitialized"
        data-requires-explicit-run={String(!!requiresExplicitRun)}
        data-explicit-run-text={explicitRunText ?? ''}
      >
        <button onClick={onRefresh}>Refresh</button>
      </div>
    ),
  })
);

jest.mock(
  '../../../../application/legacy/discover/application/components/loading_spinner/loading_spinner',
  () => ({
    LoadingSpinner: () => <div data-test-subj="loading-spinner">Loading...</div>,
  })
);

jest.mock(
  '../../../../application/legacy/discover/application/components/no_results/no_results',
  () => ({
    DiscoverNoResults: () => <div data-test-subj="no-results">No Results</div>,
  })
);

jest.mock('./resizable_vis_control_and_tabs', () => ({
  ResizableVisControlAndTabs: () => (
    <div data-test-subj="explore-tabs-vis-style-panel">Explore Tabs and Style Panel</div>
  ),
}));

jest.mock('../../../../components/chart/discover_chart_container', () => ({
  DiscoverChartContainer: () => <div data-test-subj="chart-container">Chart Container</div>,
}));

// Mock the context
jest.mock('../../../../application/context', () => ({
  useDatasetContext: jest.fn(),
}));

jest.mock('../../../../../../opensearch_dashboards_react/public', () => ({
  useOpenSearchDashboards: jest.fn(),
  withOpenSearchDashboards: jest.fn((component) => component),
}));

// Mock query actions to prevent slice import issues
jest.mock('../../../../application/utils/state_management/actions/query_actions', () => ({
  executeQueries: jest.fn(() => ({ type: 'mock/executeQueries' })),
  defaultPrepareQueryString: jest.fn(() => 'mock-query-string'),
}));

const mockEditorRef = { current: null as null | { getValue: () => string } };
jest.mock('../../../../application/hooks', () => ({
  useEditorRef: () => mockEditorRef,
}));

jest.mock(
  '../../../../application/utils/state_management/actions/query_editor/on_editor_run/on_editor_run',
  () => ({
    onEditorRunActionCreator: jest.fn(() => ({ type: 'mock/onEditorRun' })),
  })
);

jest.mock('../../../../application/utils/languages', () => ({
  ...jest.requireActual('../../../../application/utils/languages'),
  runPPLAnalyzeWithSource: jest.fn(),
}));
// Mock useFlavorId hook
jest.mock('../../../../helpers/use_flavor_id', () => ({
  useFlavorId: jest.fn(() => 'logs'),
}));

// Import components and hooks after mocks
import { BottomRightContainer } from './bottom_right_container';
import { executeQueries } from '../../../../application/utils/state_management/actions/query_actions';
import { onEditorRunActionCreator } from '../../../../application/utils/state_management/actions/query_editor/on_editor_run/on_editor_run';
import { runPPLAnalyzeWithSource } from '../../../../application/utils/languages';
import { QueryExecutionStatus } from '../../../../application/utils/state_management/types';
import { useDatasetContext } from '../../../../application/context';
import { useOpenSearchDashboards } from '../../../../../../opensearch_dashboards_react/public';
import { useFlavorId } from '../../../../helpers/use_flavor_id';
import { ExploreFlavor } from '../../../../../common';
import {
  SourceTypeEmptyStateProps,
  SourceTypeRegistryService,
  setSourceTypeRegistry,
} from '../../../../services/source_type_registry';

const mockUseDatasetContext = useDatasetContext as jest.MockedFunction<typeof useDatasetContext>;
const mockUseOpenSearchDashboards = useOpenSearchDashboards as jest.MockedFunction<
  typeof useOpenSearchDashboards
>;
const mockUseFlavorId = useFlavorId as jest.MockedFunction<typeof useFlavorId>;

describe('BottomRightContainer', () => {
  const createMockStore = (
    status: QueryExecutionStatus = QueryExecutionStatus.UNINITIALIZED,
    results: Record<string, unknown> = {},
    progress?: Record<string, number>,
    streaming?: Record<string, unknown>,
    query: Record<string, unknown> = {}
  ) => {
    const queryStatusMap =
      status === QueryExecutionStatus.LOADING
        ? { 'mock-query-string': { status: QueryExecutionStatus.LOADING, progress, streaming } }
        : {};

    return configureStore({
      reducer: {
        legacy: (state = {}) => state,
        ui: (state = {}) => state,
        queryEditor: (
          state = {
            queryStatusMap,
            overallQueryStatus: {
              status,
              elapsedMs: undefined,
              startTime: undefined,
              body: undefined,
              streaming,
            },
            promptModeIsAvailable: false,
            editorMode: 'single-query',
            lastExecutedPrompt: '',
          }
        ) => state,
        query: (state = query) => state,
        results: (state = results) => state,
        tab: (state = {}) => state,
      },
    });
  };

  const mockServices = {
    data: {
      query: {
        queryString: {
          getQuery: jest.fn(() => ({ query: 'test query', language: 'PPL' })),
        },
        savedQueries: {},
      },
    },
  } as any;

  beforeEach(() => {
    jest.clearAllMocks();
    mockUseOpenSearchDashboards.mockReturnValue({
      services: mockServices,
    } as any);
    mockUseFlavorId.mockReturnValue(ExploreFlavor.Logs);
  });

  const renderComponent = (
    status: QueryExecutionStatus = QueryExecutionStatus.UNINITIALIZED,
    results?: Record<string, unknown>,
    progress?: Record<string, number>,
    streaming?: Record<string, unknown>
  ) => {
    const store = createMockStore(status, results, progress, streaming);
    return render(
      <Provider store={store}>
        <BottomRightContainer />
      </Provider>
    );
  };

  it('renders no index patterns when dataset is null', () => {
    mockUseDatasetContext.mockReturnValue({
      dataset: undefined,
      isLoading: false,
      error: null,
    });

    renderComponent();
    expect(screen.getByTestId('no-index-patterns')).toBeInTheDocument();
  });

  it('renders uninitialized state when status is UNINITIALIZED', () => {
    mockUseDatasetContext.mockReturnValue({
      dataset: { timeFieldName: 'timestamp' } as any,
      isLoading: false,
      error: null,
    });

    renderComponent(QueryExecutionStatus.UNINITIALIZED);
    expect(screen.getByTestId('uninitialized')).toBeInTheDocument();
  });

  const mockTimefilter = { getTime: jest.fn() };
  const mockHttp = { post: jest.fn() };
  describe('the empty state for a dataset type that requires an explicit Run', () => {
    const renderUninitialized = (datasetType: string, explicitRunTypes: string[]) => {
      mockUseOpenSearchDashboards.mockReturnValue({
        services: {
          ...mockServices,
          data: {
            query: {
              ...mockServices.data.query,
              queryString: {
                ...mockServices.data.query.queryString,
                getDatasetService: () => ({
                  getType: (type: string) => ({
                    meta: { requiresExplicitRun: explicitRunTypes.includes(type) },
                  }),
                }),
              },
              timefilter: { timefilter: mockTimefilter },
            },
          },
          http: mockHttp,
        },
      } as unknown as ReturnType<typeof useOpenSearchDashboards>);
      mockUseDatasetContext.mockReturnValue({
        dataset: { timeFieldName: 'timestamp' } as unknown as ReturnType<
          typeof useDatasetContext
        >['dataset'],
        isLoading: false,
        error: null,
      });
      const store = createMockStore(QueryExecutionStatus.UNINITIALIZED, {}, undefined, undefined, {
        dataset: { id: 'd1', title: 'd1', type: datasetType },
      });
      render(
        <Provider store={store}>
          <BottomRightContainer />
        </Provider>
      );
      return screen.getByTestId('uninitialized').getAttribute('data-requires-explicit-run');
    };

    it('asks for the explicit-run copy on the Logs page', () => {
      expect(renderUninitialized('EXPLICIT_RUN_TYPE', ['EXPLICIT_RUN_TYPE'])).toBe('true');
    });

    it('keeps the default copy for a dataset type that runs on its own', () => {
      expect(renderUninitialized('INDEX_PATTERN', ['EXPLICIT_RUN_TYPE'])).toBe('false');
    });

    it('follows the dataset, not the page: the explicit-run copy on Traces too', () => {
      mockUseFlavorId.mockReturnValue(ExploreFlavor.Traces);
      expect(renderUninitialized('EXPLICIT_RUN_TYPE', ['EXPLICIT_RUN_TYPE'])).toBe('true');
    });

    describe("the source type's text", () => {
      const registerSource = (explicitRunEmptyStateText?: string) => {
        const registry = new SourceTypeRegistryService();
        registry.register({
          id: 'explicit-run-source',
          label: 'Explicit-run source',
          datasetTypes: ['EXPLICIT_RUN_TYPE'],
          resolveDefaultDataset: async () => undefined,
          explicitRunEmptyStateText,
        });
        setSourceTypeRegistry(registry);
      };
      const textShown = () =>
        screen.getByTestId('uninitialized').getAttribute('data-explicit-run-text');
      afterEach(() => setSourceTypeRegistry(new SourceTypeRegistryService()));

      it('passes the text the source type supplies for its explicit-run dataset', () => {
        registerSource('Choose a stream, then select Update.');
        renderUninitialized('EXPLICIT_RUN_TYPE', ['EXPLICIT_RUN_TYPE']);
        expect(textShown()).toBe('Choose a stream, then select Update.');
      });

      it('leaves the default text when the source type supplies none', () => {
        registerSource();
        renderUninitialized('EXPLICIT_RUN_TYPE', ['EXPLICIT_RUN_TYPE']);
        expect(textShown()).toBe('');
      });

      it('passes no text for a dataset that runs on its own', () => {
        registerSource('Choose a stream, then select Update.');
        renderUninitialized('EXPLICIT_RUN_TYPE', []);
        expect(textShown()).toBe('');
      });
    });

    describe('Update', () => {
      afterEach(() => {
        mockEditorRef.current = null;
      });

      it("runs the editor's text, not the committed query (as TopNav's Update)", () => {
        mockEditorRef.current = { getValue: () => 'source = logs | head 5' };
        renderUninitialized('EXPLICIT_RUN_TYPE', ['EXPLICIT_RUN_TYPE']);
        fireEvent.click(screen.getByText('Refresh'));
        expect(onEditorRunActionCreator).toHaveBeenCalledWith(
          expect.objectContaining({ data: expect.anything() }),
          'source = logs | head 5',
          { foldBuilder: true }
        );
        expect(executeQueries).not.toHaveBeenCalled();
      });

      it("refreshes an open analyze panel with the editor's text, as TopNav's Update", () => {
        mockEditorRef.current = { getValue: () => 'source = logs | head 5' };
        renderUninitialized('EXPLICIT_RUN_TYPE', ['EXPLICIT_RUN_TYPE']);
        fireEvent.click(screen.getByText('Refresh'));
        expect(runPPLAnalyzeWithSource).toHaveBeenCalledWith({
          query: { query: 'source = logs | head 5', language: 'PPL' },
          http: mockHttp,
          timefilter: mockTimefilter,
          onlyIfOpen: true,
        });
      });
      it("gives a source's replacement for the prompt the prompt's own Update", () => {
        const registry = new SourceTypeRegistryService();
        const SourcePrompt = ({ onRefresh, children }: SourceTypeEmptyStateProps) => (
          <div>
            <button onClick={onRefresh}>Source update</button>
            {children}
          </div>
        );
        registry.register({
          id: 'explicit-run-source',
          label: 'Explicit-run source',
          datasetTypes: ['EXPLICIT_RUN_TYPE'],
          resolveDefaultDataset: async () => undefined,
          emptyState: SourcePrompt,
        });
        setSourceTypeRegistry(registry);
        try {
          mockEditorRef.current = { getValue: () => 'source = logs | head 5' };
          renderUninitialized('EXPLICIT_RUN_TYPE', ['EXPLICIT_RUN_TYPE']);
          fireEvent.click(screen.getByText('Source update'));
          expect(onEditorRunActionCreator).toHaveBeenCalledWith(
            expect.objectContaining({ data: expect.anything() }),
            'source = logs | head 5',
            { foldBuilder: true }
          );
          expect(executeQueries).not.toHaveBeenCalled();
        } finally {
          setSourceTypeRegistry(new SourceTypeRegistryService());
        }
      });
      it('runs the committed query for a dataset type that runs on its own', () => {
        mockEditorRef.current = { getValue: () => 'source = logs | head 5' };
        renderUninitialized('INDEX_PATTERN', ['EXPLICIT_RUN_TYPE']);
        fireEvent.click(screen.getByText('Refresh'));
        expect(executeQueries).toHaveBeenCalled();
        expect(onEditorRunActionCreator).not.toHaveBeenCalled();
      });
    });
  });

  it('renders loading spinner when status is LOADING', () => {
    mockUseDatasetContext.mockReturnValue({
      dataset: { timeFieldName: 'timestamp' } as any,
      isLoading: false,
      error: null,
    });

    renderComponent(QueryExecutionStatus.LOADING);
    expect(screen.getByTestId('loading-spinner')).toBeInTheDocument();
  });

  it('renders partial rows instead of the spinner while a polling query is still loading', () => {
    mockUseDatasetContext.mockReturnValue({
      dataset: { timeFieldName: 'timestamp' } as any,
      isLoading: false,
      error: null,
    } as any);
    renderComponent(
      QueryExecutionStatus.LOADING,
      { 'mock-query-string': { hasResults: true } },
      { recordsMatched: 120 }
    );
    expect(screen.getByTestId('chart-container')).toBeInTheDocument();
    expect(screen.queryByTestId('loading-spinner')).not.toBeInTheDocument();
  });

  it('renders partial rows instead of the spinner while a streaming query is polling', () => {
    mockUseDatasetContext.mockReturnValue({
      dataset: { timeFieldName: 'timestamp' } as any,
      isLoading: false,
      error: null,
    } as any);
    renderComponent(QueryExecutionStatus.LOADING, {}, undefined, {
      isPolling: true,
      total: 500000,
      rowsFetched: 120,
      fractionDone: 0.3,
    });
    expect(screen.getByTestId('chart-container')).toBeInTheDocument();
    expect(screen.queryByTestId('loading-spinner')).not.toBeInTheDocument();
  });

  it('keeps the spinner for a re-run that has rows but is producing no partial results', () => {
    mockUseDatasetContext.mockReturnValue({
      dataset: { timeFieldName: 'timestamp' } as any,
      isLoading: false,
      error: null,
    } as any);
    renderComponent(QueryExecutionStatus.LOADING, { 'mock-query-string': { hasResults: true } });
    expect(screen.getByTestId('loading-spinner')).toBeInTheDocument();
  });

  it('renders no results when status is NO_RESULTS', () => {
    mockUseDatasetContext.mockReturnValue({
      dataset: { timeFieldName: 'timestamp' } as any,
      isLoading: false,
      error: null,
    });

    renderComponent(QueryExecutionStatus.NO_RESULTS);
    expect(screen.getByTestId('no-results')).toBeInTheDocument();
  });

  it('renders content when status is ERROR', () => {
    mockUseDatasetContext.mockReturnValue({
      dataset: { timeFieldName: 'timestamp' } as any,
      isLoading: false,
      error: null,
    });

    renderComponent(QueryExecutionStatus.ERROR);

    expect(screen.getByTestId('chart-container')).toBeInTheDocument();
    expect(screen.getByTestId('explore-tabs-vis-style-panel')).toBeInTheDocument();
  });

  it('renders content when status is READY', () => {
    mockUseDatasetContext.mockReturnValue({
      dataset: { timeFieldName: 'timestamp' } as any,
      isLoading: false,
      error: null,
    });

    renderComponent(QueryExecutionStatus.READY);

    expect(screen.getByTestId('chart-container')).toBeInTheDocument();
    expect(screen.getByTestId('explore-tabs-vis-style-panel')).toBeInTheDocument();
  });

  it('returns null for unknown status', () => {
    mockUseDatasetContext.mockReturnValue({
      dataset: { timeFieldName: 'timestamp' } as any,
      isLoading: false,
      error: null,
    });

    // Create a store with an unknown status
    const store = configureStore({
      reducer: {
        legacy: (state = {}) => state,
        ui: (state = {}) => state,
        queryEditor: (
          state = {
            queryStatusMap: {},
            overallQueryStatus: {
              status: 'UNKNOWN_STATUS' as any,
              elapsedMs: undefined,
              startTime: undefined,
              body: undefined,
            },
            promptModeIsAvailable: false,
            editorMode: 'single-query',
            lastExecutedPrompt: '',
          }
        ) => state,
        query: (state = {}) => state,
        results: (state = {}) => state,
        tab: (state = {}) => state,
      },
    });

    const { container } = render(
      <Provider store={store}>
        <BottomRightContainer />
      </Provider>
    );

    // Should render nothing (null)
    expect(container.firstChild).toBeNull();
  });

  it('should handle dataset with null value correctly', () => {
    mockUseDatasetContext.mockReturnValue({
      dataset: undefined,
      isLoading: false,
      error: null,
    });

    renderComponent();
    expect(screen.getByTestId('no-index-patterns')).toBeInTheDocument();
  });

  it('should pass correct props to DiscoverNoResults', () => {
    mockUseDatasetContext.mockReturnValue({
      dataset: { timeFieldName: '@timestamp' } as any,
      isLoading: false,
      error: null,
    });

    renderComponent(QueryExecutionStatus.NO_RESULTS);
    expect(screen.getByTestId('no-results')).toBeInTheDocument();
  });

  it('should render chart container when flavor is traces', () => {
    mockUseDatasetContext.mockReturnValue({
      dataset: { timeFieldName: 'timestamp' } as any,
      isLoading: false,
      error: null,
    });
    mockUseFlavorId.mockReturnValue(ExploreFlavor.Traces);

    renderComponent(QueryExecutionStatus.READY);

    expect(screen.getByTestId('chart-container')).toBeInTheDocument();
    expect(screen.getByTestId('explore-tabs-vis-style-panel')).toBeInTheDocument();
  });

  it('should render chart container when flavor is logs', () => {
    mockUseDatasetContext.mockReturnValue({
      dataset: { timeFieldName: 'timestamp' } as any,
      isLoading: false,
      error: null,
    });
    mockUseFlavorId.mockReturnValue(ExploreFlavor.Logs);

    renderComponent(QueryExecutionStatus.READY);

    expect(screen.getByTestId('chart-container')).toBeInTheDocument();
    expect(screen.getByTestId('explore-tabs-vis-style-panel')).toBeInTheDocument();
  });
  describe("a registered source's empty state", () => {
    const sourceDataset = { id: 'source-dataset', title: 'Source dataset', type: 'TEST_SOURCE' };
    const SourceEmptyState = jest.fn(({ children, onRefresh }: SourceTypeEmptyStateProps) => (
      <div data-test-subj="source-empty-state">
        <button onClick={onRefresh}>Source refresh</button>
        {children}
      </div>
    ));

    const renderWithQuery = (status: QueryExecutionStatus, query: Record<string, unknown>) =>
      render(
        <Provider store={createMockStore(status, {}, undefined, undefined, query)}>
          <BottomRightContainer />
        </Provider>
      );

    beforeEach(() => {
      const registry = new SourceTypeRegistryService();
      registry.register({
        id: 'test-source',
        label: 'Test source',
        datasetTypes: ['TEST_SOURCE'],
        resolveDefaultDataset: async () => undefined,
        emptyState: SourceEmptyState,
      });
      setSourceTypeRegistry(registry);
      mockUseDatasetContext.mockReturnValue({
        dataset: { timeFieldName: 'timestamp' } as any,
        isLoading: false,
        error: null,
      });
    });

    afterAll(() => setSourceTypeRegistry(new SourceTypeRegistryService()));

    it("wraps the results area for the source's datasets, with Explore's content as children", () => {
      renderWithQuery(QueryExecutionStatus.UNINITIALIZED, { dataset: sourceDataset });

      expect(screen.getByTestId('source-empty-state')).toBeInTheDocument();
      expect(screen.getByTestId('uninitialized')).toBeInTheDocument();
      expect(SourceEmptyState).toHaveBeenCalledWith(
        expect.objectContaining({
          location: 'logsResults',
          dataset: sourceDataset,
          data: mockServices.data,
          flavor: ExploreFlavor.Logs,
        }),
        expect.anything()
      );
    });

    it("passes Explore's refresh", () => {
      renderWithQuery(QueryExecutionStatus.READY, { dataset: sourceDataset });

      screen.getByText('Source refresh').click();
      expect(executeQueries).toHaveBeenCalledWith({ services: mockServices });
    });

    it('renders nothing before any status applies, as without a source', () => {
      const { container } = renderWithQuery('UNKNOWN_STATUS' as any, { dataset: sourceDataset });

      expect(container).toBeEmptyDOMElement();
      expect(SourceEmptyState).not.toHaveBeenCalled();
    });

    it("leaves other sources' datasets alone", () => {
      renderWithQuery(QueryExecutionStatus.UNINITIALIZED, {
        dataset: { id: 'logs-*', title: 'logs-*', type: 'INDEX_PATTERN' },
      });

      expect(screen.queryByTestId('source-empty-state')).not.toBeInTheDocument();
      expect(screen.getByTestId('uninitialized')).toBeInTheDocument();
    });
  });
});
