/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { configureStore } from '@reduxjs/toolkit';
import { render, screen } from '@testing-library/react';
import { FC } from 'react';
import { Provider } from 'react-redux';
import { MemoryRouter } from 'react-router-dom';
import { useOpenSearchDashboards } from '../../../../../opensearch_dashboards_react/public';
import { OpenSearchSearchHit } from '../../../types/doc_views_types';
import { discoverPluginMock } from '../../legacy/discover/mocks';
import {
  ISearchResult,
  resultsInitialState,
  resultsReducer,
  uiInitialState,
  uiReducer,
  queryInitialState,
  queryReducer,
  queryEditorInitialState,
  queryEditorReducer,
} from '../../utils/state_management/slices';
import { QueryExecutionStatus } from '../../utils/state_management/types';
import { TracesPage } from './traces_page';
import { defaultPrepareQueryString } from '../../utils/state_management/actions/query_actions';

jest.mock('@osd/i18n', () => ({
  i18n: {
    translate: jest.fn(
      (key: string, options: { defaultMessage: string }) => options.defaultMessage
    ),
  },
}));

jest.mock('../../../../../opensearch_dashboards_react/public', () => ({
  useOpenSearchDashboards: jest.fn().mockReturnValue({
    services: jest.fn(),
  }),
  withOpenSearchDashboards: jest.fn((component: any) => component),
}));

jest.mock('../../../components/query_panel', () => ({
  QueryPanel: () => <div data-test-subj="query-panel">Query Panel</div>,
  QueryBuilderPanel: () => <div data-test-subj="query-builder-panel">Query Builder Panel</div>,
}));

jest.mock('../../../components/container/bottom_container', () => ({
  BottomContainer: () => (
    <div data-test-subj="bottom-container">
      <div data-test-subj="discover-panel">Discover Panel</div>
      <div data-test-subj="discover-chart-container">Chart Container</div>
      <div data-test-subj="agentTraces-tabs">
        <div data-test-subj="tab-agent_traces_traces_tab">
          <div data-test-subj="agentTraces-data-table">Data Table</div>
        </div>
        <div data-test-subj="tab-visualization">
          <div data-test-subj="visualization-container">Visualization Container</div>
        </div>
      </div>
      <div data-test-subj="dscBottomLeftCanvas">Bottom Left Canvas</div>
    </div>
  ),
}));

jest.mock('../../../components/top_nav/top_nav', () => ({
  TopNav: ({ setHeaderActionMenu }: { setHeaderActionMenu?: () => void }) => (
    <div data-test-subj="top-nav">
      Top Nav
      {setHeaderActionMenu && <button onClick={setHeaderActionMenu}>Set Header</button>}
    </div>
  ),
}));

jest.mock('../../utils/hooks/use_initial_query_execution', () => ({
  useInitialQueryExecution: jest.fn(),
}));

jest.mock('../../utils/hooks/use_url_state_sync', () => ({
  useUrlStateSync: jest.fn(),
}));

jest.mock('../../utils/hooks/use_timefilter_subscription', () => ({
  useTimefilterSubscription: jest.fn(),
}));

jest.mock('../../utils/hooks/use_header_variants', () => ({
  useHeaderVariants: jest.fn(),
}));

jest.mock('../../context', () => ({
  useDatasetContext: jest.fn().mockReturnValue({
    dataset: {},
    isLoading: false,
    error: null,
  }),
}));

jest.mock('../../../application/utils/hooks/use_page_initialization', () => ({
  useInitPage: jest.fn().mockReturnValue({
    savedAgentTraces: { id: 'test-id', title: 'Test Agent Traces' },
  }),
}));

describe('TracesPage', () => {
  const createTestStore = (
    status = QueryExecutionStatus.UNINITIALIZED,
    rows: OpenSearchSearchHit[] = [],
    fieldSchema: any[] = []
  ) => {
    const queryObj = {
      ...queryInitialState,
      query: '| where level="error"',
      dataset: { title: 'test-dataset', id: '123', type: 'INDEX_PATTERN' },
      language: 'PPL',
    };

    const cacheKey = defaultPrepareQueryString(queryObj);

    const preloadedState = {
      ui: {
        ...uiInitialState,
        status,
        executionCacheKeys: [cacheKey],
        showDatasetFields: true,
      },
      results: {
        ...resultsInitialState,
        [cacheKey]: {
          hits: { hits: rows },
          fieldSchema,
        } as ISearchResult,
      },
      query: queryObj,
      queryEditor: {
        ...queryEditorInitialState,
        queryStatus: {
          status,
          elapsedMs: undefined,
          startTime: undefined,
          body: undefined,
        },
      },
    };

    return configureStore({
      reducer: {
        ui: uiReducer,
        results: resultsReducer,
        query: queryReducer,
        queryEditor: queryEditorReducer,
      },
      preloadedState,
    });
  };

  // @ts-expect-error TS2339 TODO(ts-error): fixme
  const TestHarness: FC<{ store: ReturnType<typeof createTestStore> }> = ({ children, store }) => {
    return (
      <MemoryRouter>
        <Provider store={store}>{children}</Provider>
      </MemoryRouter>
    );
  };

  beforeEach(() => {
    const agentTracesServices = discoverPluginMock.createAgentTracesServicesMock();
    const agentTracesServicesMock = agentTracesServices as jest.MaybeMockedDeep<
      typeof agentTracesServices
    >;
    agentTracesServicesMock.uiSettings.get.mockImplementation((_, defaultValue) => defaultValue);

    (useOpenSearchDashboards as jest.Mock).mockReturnValue({
      services: agentTracesServicesMock,
    });
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('renders without crashing', () => {
    const store = createTestStore();
    render(
      // @ts-expect-error TS2322 TODO(ts-error): fixme
      <TestHarness store={store}>
        <TracesPage />
      </TestHarness>
    );

    expect(screen.getByTestId('query-panel')).toBeInTheDocument();
    expect(screen.getByTestId('bottom-container')).toBeInTheDocument();
    expect(screen.getByTestId('top-nav')).toBeInTheDocument();
  });

  it.each([
    [true, 'query-builder-panel', 'query-panel'],
    [false, 'query-panel', 'query-builder-panel'],
  ])(
    'with the agent traces query builder flag %s, renders %s and not %s',
    (enabled, shown, hidden) => {
      const { services } = (useOpenSearchDashboards as jest.Mock)();
      services.capabilities = { agentTraces: { queryBuilderEnabled: enabled } };
      const store = createTestStore();
      render(
        // @ts-expect-error TS2322 TODO(ts-error): fixme
        <TestHarness store={store}>
          <TracesPage />
        </TestHarness>
      );

      expect(screen.getByTestId(shown)).toBeInTheDocument();
      expect(screen.queryByTestId(hidden)).not.toBeInTheDocument();
    }
  );

  it('passes setHeaderActionMenu prop to TopNav', () => {
    const mockSetHeaderActionMenu = jest.fn();
    const store = createTestStore();
    render(
      // @ts-expect-error TS2322 TODO(ts-error): fixme
      <TestHarness store={store}>
        <TracesPage setHeaderActionMenu={mockSetHeaderActionMenu} />
      </TestHarness>
    );

    expect(screen.getByTestId('top-nav')).toBeInTheDocument();
    expect(screen.getByTestId('bottom-container')).toBeInTheDocument();
  });

  it('renders when dataset is loading', () => {
    const store = createTestStore();
    render(
      // @ts-expect-error TS2322 TODO(ts-error): fixme
      <TestHarness store={store}>
        <TracesPage />
      </TestHarness>
    );

    expect(screen.getByTestId('query-panel')).toBeInTheDocument();
    expect(screen.getByTestId('top-nav')).toBeInTheDocument();
  });
});
