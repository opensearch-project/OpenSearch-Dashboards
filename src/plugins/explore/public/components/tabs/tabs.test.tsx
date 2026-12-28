/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { Provider } from 'react-redux';
import { configureStore } from '@reduxjs/toolkit';
import { ExploreTabs } from './tabs';
import { OpenSearchDashboardsContextProvider } from '../../../../opensearch_dashboards_react/public';
import { uiReducer } from '../../application/utils/state_management/slices';
import { queryReducer } from '../../application/utils/state_management/slices';
import { resultsReducer } from '../../application/utils/state_management/slices';
import { queryEditorReducer } from '../../application/utils/state_management/slices/query_editor/query_editor_slice';
import {
  setActiveTab,
  clearQueryStatusMapByKey,
} from '../../application/utils/state_management/slices';
import { executeTabQuery } from '../../application/utils/state_management/actions/query_actions';
import { useFlavorId } from '../../helpers/use_flavor_id';
import { ExploreFlavor } from '../../../common';
import { useDatasetContext } from '../../application/context';
import { runEditorQuery } from '../../application/utils/run_editor_query';
import { QueryExecutionStatus } from '../../application/utils/state_management/types';

jest.mock('../../helpers/use_flavor_id', () => ({
  useFlavorId: jest.fn(() => 'logs'),
}));

jest.mock('../../application/utils/state_management/slices', () => ({
  ...jest.requireActual('../../application/utils/state_management/slices'),
  setActiveTab: jest.fn(() => ({
    type: 'ui/setActiveTab',
    payload: {},
  })),
  clearQueryStatusMapByKey: jest.fn(() => ({
    type: 'query/clearQueryStatusMapByKey',
    payload: {},
  })),
}));

jest.mock('../../application/utils/state_management/actions/query_actions', () => ({
  executeTabQuery: jest.fn(() => ({
    type: 'executeTabQuery',
    payload: {},
  })),
  defaultPrepareQueryString: jest.fn((query) => `cache-key-${query.query}`),
  shouldSkipQueryExecution: jest.fn(() => false),
}));

jest.mock('./error_guard/error_guard', () => ({
  ErrorGuard: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

jest.mock('../../application/context', () => ({
  // The editor context stays real: the empty state's Update reads the editor through it.
  ...jest.requireActual('../../application/context'),
  useDatasetContext: jest.fn(() => ({ dataset: undefined })),
}));

const mockUseIsNonTimeSeries = jest.fn(() => false);
jest.mock('../../helpers/use_displayed_columns', () => ({
  useIsNonTimeSeries: () => mockUseIsNonTimeSeries(),
}));

jest.mock(
  '../../application/legacy/discover/application/components/uninitialized/uninitialized',
  () => ({
    DiscoverUninitialized: ({
      onRefresh,
      requiresExplicitRun,
    }: {
      onRefresh: () => void;
      requiresExplicitRun?: boolean;
    }) => (
      <div
        data-test-subj="uninitialized"
        data-requires-explicit-run={String(!!requiresExplicitRun)}
      >
        Uninitialized
        <button onClick={onRefresh}>Refresh</button>
      </div>
    ),
  })
);
jest.mock('../../application/utils/run_editor_query', () => ({
  runEditorQuery: jest.fn(),
}));

jest.mock('../../application/legacy/discover/application/components/no_results/no_results', () => ({
  DiscoverNoResults: () => <div>No Results</div>,
}));

jest.mock(
  '../../application/legacy/discover/application/components/loading_spinner/loading_spinner',
  () => ({
    LoadingSpinner: () => <div>Searching</div>,
  })
);

const mockSetActiveTab = setActiveTab as jest.MockedFunction<typeof setActiveTab>;
const mockClearQueryStatusMapByKey = clearQueryStatusMapByKey as jest.MockedFunction<
  typeof clearQueryStatusMapByKey
>;
const mockExecuteTabQuery = executeTabQuery as jest.MockedFunction<typeof executeTabQuery>;

const mockUseFlavorId = useFlavorId as jest.MockedFunction<typeof useFlavorId>;

describe('ExploreTabsComponent', () => {
  const mockServices = {
    tabRegistry: {
      getAllTabs: jest.fn(() => [
        {
          id: 'logs_tab',
          label: 'Logs',
          component: () => <div>Logs Content</div>,
          flavor: [ExploreFlavor.Logs],
        },
        {
          id: 'explore_visualization_tab',
          label: 'Visualization',
          component: () => <div>Visualization Content</div>,
          flavor: [ExploreFlavor.Logs],
        },
      ]),
      getTab: jest.fn((id: string) => ({
        id,
        label: id === 'logs' ? 'Logs' : 'Visualization',
        component: () => <div>{id} Content</div>,
        prepareQuery: undefined,
        flavor: [ExploreFlavor.Logs],
      })),
    },
  };

  const createMockStore = ({ queryEditor, ...initialState }: Record<string, any> = {}) => {
    return configureStore({
      reducer: {
        ui: uiReducer,
        query: queryReducer,
        results: resultsReducer,
        queryEditor: queryEditorReducer,
      },
      preloadedState: {
        // @ts-expect-error TS2741 TODO(ts-error): fixme
        ui: {
          activeTabId: '',
          showHistogram: true,
        },
        query: {
          query: 'SELECT * FROM logs',
          language: 'ppl',
          dataset: { id: 'test-dataset', title: 'test-dataset', type: 'INDEX_PATTERN' },
        },
        results: {},
        ...initialState,
        queryEditor: {
          ...queryEditorReducer(undefined, { type: '@@INIT' }),
          ...queryEditor,
        },
      },
    });
  };

  beforeEach(() => {
    jest.clearAllMocks();
    mockUseIsNonTimeSeries.mockReturnValue(false);
  });

  describe('the tab panel\'s "Start searching" state', () => {
    afterEach(() => {
      mockUseFlavorId.mockReturnValue(ExploreFlavor.Logs);
    });
    const renderUninitialized = (datasetType: string) => {
      const store = createMockStore({
        query: {
          query: 'source = logs',
          language: 'PPL',
          dataset: { id: 'd1', title: 'd1', type: datasetType },
        },
      });
      const services = {
        tabRegistry: {
          getAllTabs: jest.fn(() => [
            {
              id: 'explore_visualization_tab',
              label: 'Visualization',
              component: () => <div>Visualization Content</div>,
              flavor: [ExploreFlavor.Logs, ExploreFlavor.Metrics],
            },
          ]),
          getTab: mockServices.tabRegistry.getTab,
        },
        data: {
          query: {
            queryString: {
              getDatasetService: () => ({
                getType: (type: string) => ({
                  meta: { requiresExplicitRun: type === 'EXPLICIT_RUN_TYPE' },
                }),
              }),
            },
          },
        },
      };
      render(
        <Provider store={store}>
          <OpenSearchDashboardsContextProvider services={services}>
            <ExploreTabs />
          </OpenSearchDashboardsContextProvider>
        </Provider>
      );
      return screen.getByTestId('uninitialized');
    };

    it("asks for Update and runs the editor's text for an explicit-run dataset, on any page", () => {
      mockUseFlavorId.mockReturnValue(ExploreFlavor.Metrics);
      const empty = renderUninitialized('EXPLICIT_RUN_TYPE');
      expect(empty).toHaveAttribute('data-requires-explicit-run', 'true');
      fireEvent.click(screen.getByText('Refresh'));
      expect(runEditorQuery).toHaveBeenCalled();
      expect(mockExecuteTabQuery).not.toHaveBeenCalled();
    });

    it('runs the committed query for the tab for any other dataset', () => {
      const empty = renderUninitialized('INDEX_PATTERN');
      expect(empty).toHaveAttribute('data-requires-explicit-run', 'false');
      fireEvent.click(screen.getByText('Refresh'));
      expect(mockExecuteTabQuery).toHaveBeenCalled();
      expect(runEditorQuery).not.toHaveBeenCalled();
    });
  });

  it('should render tabs correctly', () => {
    const store = createMockStore();

    render(
      <Provider store={store}>
        <OpenSearchDashboardsContextProvider services={mockServices}>
          <ExploreTabs />
        </OpenSearchDashboardsContextProvider>
      </Provider>
    );

    expect(screen.getByText('Logs')).toBeInTheDocument();
    expect(screen.getByText('Visualization')).toBeInTheDocument();
  });

  it('should dispatch setActiveTab and executeTabQuery when tab is clicked and results not cached', () => {
    const store = createMockStore({
      ui: {
        activeTabId: 'logs',
        showHistogram: true,
      },
      results: {},
    });

    render(
      <Provider store={store}>
        <OpenSearchDashboardsContextProvider services={mockServices}>
          <ExploreTabs />
        </OpenSearchDashboardsContextProvider>
      </Provider>
    );

    const visualizationTab = screen.getByText('Visualization');
    fireEvent.click(visualizationTab);

    expect(mockSetActiveTab).toHaveBeenCalledWith('explore_visualization_tab');
    expect(mockClearQueryStatusMapByKey).toHaveBeenCalled();
    expect(mockExecuteTabQuery).toHaveBeenCalled();
  });

  it('should not execute query when tab is clicked and results are already cached', () => {
    const store = createMockStore({
      ui: {
        activeTabId: 'logs',
        showHistogram: true,
      },
      results: {
        'cache-key-SELECT * FROM logs': {
          hits: { hits: [{ _source: { test: 'value' } }] },
          fieldSchema: [{ name: 'test', type: 'string' }],
        },
      },
    });

    render(
      <Provider store={store}>
        <OpenSearchDashboardsContextProvider services={mockServices}>
          <ExploreTabs />
        </OpenSearchDashboardsContextProvider>
      </Provider>
    );

    const visualizationTab = screen.getByText('Visualization');
    fireEvent.click(visualizationTab);

    expect(mockSetActiveTab).toHaveBeenCalledWith('explore_visualization_tab');
    expect(mockClearQueryStatusMapByKey).not.toHaveBeenCalled();
    expect(mockExecuteTabQuery).not.toHaveBeenCalled();
  });

  it('does not restart a tab query that is already running when its tab is clicked', () => {
    const store = createMockStore({
      ui: {
        activeTabId: 'logs',
        showHistogram: true,
      },
      queryEditor: {
        overallQueryStatus: { status: 'loading' },
        queryStatusMap: { 'cache-key-SELECT * FROM logs': { status: 'loading' } },
      },
    });

    render(
      <Provider store={store}>
        <OpenSearchDashboardsContextProvider services={mockServices}>
          <ExploreTabs />
        </OpenSearchDashboardsContextProvider>
      </Provider>
    );

    fireEvent.click(screen.getByText('Visualization'));

    expect(mockSetActiveTab).toHaveBeenCalledWith('explore_visualization_tab');
    expect(mockClearQueryStatusMapByKey).not.toHaveBeenCalled();
    expect(mockExecuteTabQuery).not.toHaveBeenCalled();
  });

  describe('a tab switch on a dataset type that requires an explicit Run', () => {
    const actualSlices = jest.requireActual('../../application/utils/state_management/slices');
    const cachedResults = {
      'cache-key-source = logs': { hits: { hits: [] }, fieldSchema: [] },
    };
    // A Visualization tab that builds its own query, so its results are cached apart from the
    // committed query's.
    const ownQueryTabRegistry = {
      getAllTabs: mockServices.tabRegistry.getAllTabs,
      getTab: jest.fn((id: string) => ({
        id,
        label: id,
        component: () => <div>{id} Content</div>,
        prepareQuery:
          id === 'explore_visualization_tab'
            ? (query: { query: string }) => `vis-key-${query.query}`
            : undefined,
        flavor: [ExploreFlavor.Logs],
      })),
    };

    const clickVisualization = ({
      datasetType = 'EXPLICIT_RUN_TYPE',
      results = {},
      queryEditor = {},
      tabRegistry = mockServices.tabRegistry,
    }: {
      datasetType?: string;
      results?: Record<string, unknown>;
      queryEditor?: Record<string, unknown>;
      tabRegistry?: unknown;
    } = {}) => {
      const store = createMockStore({
        ui: { activeTabId: 'logs_tab', showHistogram: true },
        query: {
          query: 'source = logs',
          language: 'PPL',
          dataset: { id: 'd1', title: 'd1', type: datasetType },
        },
        results,
        queryEditor,
      });
      const services = {
        tabRegistry,
        data: {
          query: {
            queryString: {
              getDatasetService: () => ({
                getType: (type: string) => ({
                  meta: { requiresExplicitRun: type === 'EXPLICIT_RUN_TYPE' },
                }),
              }),
            },
          },
        },
      };
      render(
        <Provider store={store}>
          <OpenSearchDashboardsContextProvider services={services}>
            <ExploreTabs />
          </OpenSearchDashboardsContextProvider>
        </Provider>
      );
      fireEvent.click(screen.getByText('Visualization'));
      expect(mockSetActiveTab).toHaveBeenCalledWith('explore_visualization_tab');
    };

    beforeEach(() => {
      // The real action, so the clicked tab becomes the active one.
      mockSetActiveTab.mockImplementation((tabId: string) => actualSlices.setActiveTab(tabId));
    });

    afterEach(() => {
      mockSetActiveTab.mockImplementation(
        () => ({ type: 'ui/setActiveTab', payload: {} }) as ReturnType<typeof setActiveTab>
      );
    });

    it('runs nothing before the first Run, and the tab shows the "Start searching" state', () => {
      clickVisualization();

      expect(mockClearQueryStatusMapByKey).not.toHaveBeenCalled();
      expect(mockExecuteTabQuery).not.toHaveBeenCalled();
      expect(screen.getByTestId('uninitialized')).toHaveAttribute(
        'data-requires-explicit-run',
        'true'
      );
    });

    it('runs nothing when the last Run is cached, and the tab shows its results', () => {
      clickVisualization({
        results: cachedResults,
        queryEditor: { overallQueryStatus: { status: QueryExecutionStatus.READY } },
      });

      expect(mockExecuteTabQuery).not.toHaveBeenCalled();
      expect(screen.queryByTestId('uninitialized')).not.toBeInTheDocument();
      expect(screen.getByText('Visualization Content')).toBeInTheDocument();
    });

    it('runs nothing after a Run with an edit not yet run, even for a tab query not run yet', () => {
      clickVisualization({
        results: cachedResults,
        queryEditor: {
          overallQueryStatus: { status: QueryExecutionStatus.READY },
          isQueryEditorDirty: true,
        },
        tabRegistry: ownQueryTabRegistry,
      });

      expect(mockClearQueryStatusMapByKey).not.toHaveBeenCalled();
      expect(mockExecuteTabQuery).not.toHaveBeenCalled();
    });

    it('still runs the tab query for a dataset type without an explicit Run', () => {
      clickVisualization({ datasetType: 'INDEX_PATTERN' });

      expect(mockClearQueryStatusMapByKey).toHaveBeenCalled();
      expect(mockExecuteTabQuery).toHaveBeenCalledWith(
        expect.objectContaining({ cacheKey: 'cache-key-source = logs' })
      );
    });
  });

  it('should render selected tab content when activeTabId is set', () => {
    const store = createMockStore({
      ui: {
        activeTabId: 'explore_visualization_tab',
        showHistogram: true,
      },
      queryEditor: {
        overallQueryStatus: { status: 'ready' },
      },
    });

    render(
      <Provider store={store}>
        <OpenSearchDashboardsContextProvider services={mockServices}>
          <ExploreTabs />
        </OpenSearchDashboardsContextProvider>
      </Provider>
    );

    expect(screen.getByText('Visualization Content')).toBeInTheDocument();
  });

  it('says the results are from the previous selection while they are kept', () => {
    const store = createMockStore({
      ui: { activeTabId: 'explore_visualization_tab', showHistogram: true },
      queryEditor: { overallQueryStatus: { status: 'ready' }, isSelectionStale: true },
    });
    render(
      <Provider store={store}>
        <OpenSearchDashboardsContextProvider services={mockServices}>
          <ExploreTabs />
        </OpenSearchDashboardsContextProvider>
      </Provider>
    );
    expect(screen.getByTestId('exploreStaleSelectionCallout')).toHaveTextContent(
      'Results are from the previous selection. Run the query to update them.'
    );
    expect(screen.getByText('Visualization Content')).toBeInTheDocument();
  });

  it('shows no stale-selection message otherwise', () => {
    const store = createMockStore({
      ui: { activeTabId: 'explore_visualization_tab', showHistogram: true },
      queryEditor: { overallQueryStatus: { status: 'ready' } },
    });
    render(
      <Provider store={store}>
        <OpenSearchDashboardsContextProvider services={mockServices}>
          <ExploreTabs />
        </OpenSearchDashboardsContextProvider>
      </Provider>
    );
    expect(screen.queryByTestId('exploreStaleSelectionCallout')).not.toBeInTheDocument();
  });

  describe('while the active tab has its own query in flight', () => {
    const renderTabs = (queryEditor: Record<string, unknown>, results = {}) => {
      const store = createMockStore({
        ui: { activeTabId: 'explore_visualization_tab', showHistogram: true },
        results,
        queryEditor: { overallQueryStatus: { status: 'ready' }, ...queryEditor },
      });
      return render(
        <Provider store={store}>
          <OpenSearchDashboardsContextProvider services={mockServices}>
            <ExploreTabs />
          </OpenSearchDashboardsContextProvider>
        </Provider>
      );
    };
    const TAB_KEY = 'cache-key-SELECT * FROM logs';

    it('shows the searching state instead of an empty tab', () => {
      renderTabs({ queryStatusMap: { [TAB_KEY]: { status: 'loading' } } });
      expect(screen.getByText('Visualization')).toBeInTheDocument();

      expect(screen.getByText('Searching')).toBeInTheDocument();
      expect(screen.queryByText('Visualization Content')).not.toBeInTheDocument();
    });

    it('shows the tab once its query has returned', () => {
      renderTabs({ queryStatusMap: { [TAB_KEY]: { status: 'ready' } } });

      expect(screen.getByText('Visualization Content')).toBeInTheDocument();
      expect(screen.queryByText('Searching')).not.toBeInTheDocument();
    });

    it('keeps showing results that are already cached', () => {
      renderTabs(
        { queryStatusMap: { [TAB_KEY]: { status: 'loading' } } },
        { [TAB_KEY]: { hits: { hits: [] } } }
      );

      expect(screen.getByText('Visualization Content')).toBeInTheDocument();
    });

    it('keeps searching while a streamed tab query has published no row yet', () => {
      renderTabs(
        {
          queryStatusMap: {
            [TAB_KEY]: { status: 'loading', streaming: { isPolling: true, rowsFetched: 0 } },
          },
        },
        { [TAB_KEY]: { hits: { hits: [] } } }
      );

      expect(screen.getByText('Searching')).toBeInTheDocument();
      expect(screen.queryByText('Visualization Content')).not.toBeInTheDocument();
    });

    it("shows a streamed tab query's first row while it is still running", () => {
      renderTabs(
        {
          queryStatusMap: {
            [TAB_KEY]: { status: 'loading', streaming: { isPolling: true, rowsFetched: 1 } },
          },
        },
        { [TAB_KEY]: { hits: { hits: [{}] } } }
      );

      expect(screen.getByText('Visualization Content')).toBeInTheDocument();
    });

    it('leaves a failed tab query to the error guard', () => {
      renderTabs({ queryStatusMap: { [TAB_KEY]: { status: 'error' } } });

      expect(screen.getByText('Visualization Content')).toBeInTheDocument();
    });

    it('does not treat a tab that cannot build a query yet as loading', () => {
      mockServices.tabRegistry.getAllTabs.mockReturnValueOnce([
        {
          id: 'explore_visualization_tab',
          label: 'Visualization',
          component: () => <div>Visualization Content</div>,
          flavor: [ExploreFlavor.Logs],
          prepareQuery: () => '',
        } as any,
      ]);
      renderTabs({ queryStatusMap: { '': { status: 'loading' } } });

      expect(screen.queryByText('Searching')).not.toBeInTheDocument();
      expect(screen.getByText('Visualization Content')).toBeInTheDocument();
    });
  });

  it('should return null when flavorId is null', () => {
    mockUseFlavorId.mockReturnValue(null);
    const store = createMockStore();

    const { container } = render(
      <Provider store={store}>
        <OpenSearchDashboardsContextProvider services={mockServices}>
          <ExploreTabs />
        </OpenSearchDashboardsContextProvider>
      </Provider>
    );

    expect(container.firstChild).toBeNull();
    mockUseFlavorId.mockReturnValue(ExploreFlavor.Logs); // Reset for other tests
  });

  describe('language-based tab visibility', () => {
    // Two tabs: one language-agnostic (declares nothing), one PPL-only.
    const servicesWithLanguages = (supportedLanguages: string[]) => ({
      tabRegistry: {
        getAllTabs: jest.fn(() => [
          {
            id: 'logs_tab',
            label: 'Logs',
            component: () => <div>Logs Content</div>,
            flavor: [ExploreFlavor.Logs],
          },
          {
            id: 'lang_gated_tab',
            label: 'Gated',
            component: () => <div>Gated Content</div>,
            flavor: [ExploreFlavor.Logs],
            supportedLanguages,
          },
        ]),
        getTab: jest.fn((id: string) => ({
          id,
          label: id,
          component: () => <div>{id} Content</div>,
          prepareQuery: undefined,
          flavor: [ExploreFlavor.Logs],
        })),
      },
    });

    const renderWithLanguage = (supportedLanguages: string[], language: string) => {
      const store = createMockStore({
        query: {
          query: 'SELECT * FROM logs',
          language,
          dataset: { id: 'test-dataset', title: 'test-dataset', type: 'INDEX_PATTERN' },
        },
      });
      return render(
        <Provider store={store}>
          <OpenSearchDashboardsContextProvider services={servicesWithLanguages(supportedLanguages)}>
            <ExploreTabs />
          </OpenSearchDashboardsContextProvider>
        </Provider>
      );
    };

    it('renders a tab whose supportedLanguages include the active language', () => {
      renderWithLanguage(['PPL', 'SQL'], 'SQL');
      expect(screen.getByText('Gated')).toBeInTheDocument();
    });

    it('hides a tab whose supportedLanguages exclude the active language', () => {
      // Previously only Patterns and Field statistics were hidden for SQL by a
      // hardcoded id check, so a PPL-only tab like this one still rendered.
      renderWithLanguage(['PPL'], 'SQL');
      expect(screen.queryByText('Gated')).not.toBeInTheDocument();
      expect(screen.getByText('Logs')).toBeInTheDocument();
    });

    it('treats a tab that declares no supportedLanguages as language-agnostic', () => {
      // The Logs tab in this fixture declares none and must survive both languages.
      renderWithLanguage(['PPL'], 'SQL');
      expect(screen.getByText('Logs')).toBeInTheDocument();
    });

    it('matches languages case-sensitively against the canonical values', () => {
      // EXPLORE_DEFAULT_LANGUAGE is 'PPL'; query.language is always uppercase.
      renderWithLanguage(['PPL'], 'PPL');
      expect(screen.getByText('Gated')).toBeInTheDocument();
    });
  });

  describe('non-time-series tab-set mode swap', () => {
    const servicesWithStatistics = {
      tabRegistry: {
        getAllTabs: jest.fn(() => [
          {
            id: 'logs',
            label: 'Logs',
            component: () => <div>Logs Content</div>,
            flavor: [ExploreFlavor.Logs],
          },
          // Registry order: getAllTabs sorts by `order` (Statistics 17 before Visualization 20).
          {
            id: 'explore_statistics',
            label: 'Statistics',
            component: () => <div>Statistics Content</div>,
            flavor: [ExploreFlavor.Logs],
          },
          {
            id: 'explore_visualization_tab',
            label: 'Visualization',
            component: () => <div>Visualization Content</div>,
            flavor: [ExploreFlavor.Logs],
          },
          {
            id: 'explore_patterns_tab',
            label: 'Patterns',
            component: () => <div>Patterns Content</div>,
            flavor: [ExploreFlavor.Logs],
          },
        ]),
        getTab: jest.fn((id: string) => ({
          id,
          label: id,
          component: () => <div>{id} Content</div>,
          prepareQuery: undefined,
          flavor: [ExploreFlavor.Logs],
        })),
      },
    };

    const renderSwap = () => {
      const store = createMockStore({
        ui: { activeTabId: 'logs', showHistogram: true },
        queryEditor: { overallQueryStatus: { status: 'ready' } },
      });
      return render(
        <Provider store={store}>
          <OpenSearchDashboardsContextProvider services={servicesWithStatistics}>
            <ExploreTabs />
          </OpenSearchDashboardsContextProvider>
        </Provider>
      );
    };

    it('shows the full time-series tab set when results are time-series', () => {
      mockUseIsNonTimeSeries.mockReturnValue(false);
      renderSwap();
      expect(screen.getByText('Logs')).toBeInTheDocument();
      expect(screen.getByText('Visualization')).toBeInTheDocument();
      expect(screen.getByText('Statistics')).toBeInTheDocument();
      expect(screen.getByText('Patterns')).toBeInTheDocument();
      expect(screen.queryByText('Query Results')).not.toBeInTheDocument();
    });

    it('drops only Logs and Patterns for non-time-series results', () => {
      mockUseIsNonTimeSeries.mockReturnValue(true);
      renderSwap();
      expect(screen.queryByText('Logs')).not.toBeInTheDocument();
      expect(screen.queryByText('Patterns')).not.toBeInTheDocument();
      // Visualization works off the result schema, so it stays available.
      expect(screen.getByText('Visualization')).toBeInTheDocument();
      // The Statistics surface is relabeled as the primary results table.
      expect(screen.queryByText('Statistics')).not.toBeInTheDocument();
      expect(screen.getByText('Query Results')).toBeInTheDocument();
      expect(screen.getAllByRole('tab').map((tab) => tab.textContent)).toEqual([
        'Query Results',
        'Visualization',
      ]);
    });

    it('falls back to the first available tab when Logs is hidden mid-session', () => {
      // activeTabId is 'logs', which no longer exists in non-time-series mode; the component
      // must fall back rather than render an empty panel.
      mockUseIsNonTimeSeries.mockReturnValue(true);
      renderSwap();
      expect(screen.getByText('Statistics Content')).toBeInTheDocument();
    });

    describe('dataset without a time field', () => {
      const mockUseDatasetContext = useDatasetContext as jest.MockedFunction<
        typeof useDatasetContext
      >;

      beforeEach(() => {
        // Run the real detection so this exercises dataset -> mode, not just the mock's return.
        const { useIsNonTimeSeries } = jest.requireActual('../../helpers/use_displayed_columns');
        mockUseIsNonTimeSeries.mockImplementation(useIsNonTimeSeries);
      });

      afterEach(() => {
        mockUseDatasetContext.mockReturnValue({ dataset: undefined } as any);
      });

      it('switches to the non-time-series tab set immediately, before any results arrive', () => {
        mockUseDatasetContext.mockReturnValue({
          dataset: { id: 'lookup', title: 'lookup', timeFieldName: undefined },
        } as any);
        // The store has no results: the swap must not wait for them, or Logs would flash first.
        renderSwap();
        expect(screen.queryByText('Logs')).not.toBeInTheDocument();
        expect(screen.getByText('Visualization')).toBeInTheDocument();
        expect(screen.getByText('Query Results')).toBeInTheDocument();
      });

      it('keeps the time-series tab set for a time-based dataset with no results yet', () => {
        mockUseDatasetContext.mockReturnValue({
          dataset: { id: 'logs', title: 'logs', timeFieldName: '@timestamp' },
        } as any);
        renderSwap();
        expect(screen.getByText('Logs')).toBeInTheDocument();
        expect(screen.queryByText('Query Results')).not.toBeInTheDocument();
      });
    });
  });

  it('should fallback to first tab when activeTabId is empty', () => {
    const store = createMockStore({
      ui: {
        activeTabId: '',
        showHistogram: true,
      },
      queryEditor: {
        overallQueryStatus: { status: 'ready' },
      },
    });

    render(
      <Provider store={store}>
        <OpenSearchDashboardsContextProvider services={mockServices}>
          <ExploreTabs />
        </OpenSearchDashboardsContextProvider>
      </Provider>
    );

    // The component should render and fallback to first available tab
    expect(screen.getByText('Logs Content')).toBeInTheDocument();
  });
});
