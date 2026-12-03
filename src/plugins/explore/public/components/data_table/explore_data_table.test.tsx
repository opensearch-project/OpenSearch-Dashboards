/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { act, render, screen } from '@testing-library/react';
import { Provider } from 'react-redux';
import { configureStore } from '@reduxjs/toolkit';
import * as useFlavorHooks from '../../helpers/use_flavor_id/use_flavor_id';
import { ExploreDataTable } from './explore_data_table';
import {
  setExpandAllJson,
  setShowJsonFormat,
  setWrapCellText,
  UIState,
} from '../../application/utils/state_management/slices';
import {
  legacyReducer,
  uiReducer,
  queryReducer,
  resultsReducer,
  resultsCache,
  clearResultsCache,
} from '../../application/utils/state_management/slices';
import { ExploreFlavor } from '../../../common';

// Mock the hooks and services
jest.mock('../../../../opensearch_dashboards_react/public', () => ({
  useOpenSearchDashboards: jest.fn(() => ({
    services: {
      uiSettings: {
        get: jest.fn((setting) => {
          switch (setting) {
            case 'defaultColumns':
              return ['_source'];
            case 'doc_table:hideTimeColumn':
              return false;
            case 'discover:modifyColumnsOnSwitch':
              return true;
            case 'discover:sampleSize':
              return 500;
            case 'shortDots:enable':
              return false;
            default:
              return undefined;
          }
        }),
      },
    },
  })),
  withOpenSearchDashboards: jest.fn((component) => component),
}));

jest.mock('../../application/hooks', () => ({
  useChangeQueryEditor: jest.fn(() => ({
    onAddFilter: jest.fn(),
  })),
}));

jest.mock('../../application/context', () => ({
  useDatasetContext: jest.fn(() => ({
    dataset: {
      id: 'test-dataset',
      title: 'Test Dataset',
      timeFieldName: '@timestamp',
      fields: {
        getByName: jest.fn(() => ({ type: 'string', filterable: true })),
      },
      flattenHit: jest.fn(() => ({})),
      formatField: jest.fn(() => 'formatted-value'),
    },
  })),
}));

jest.mock('../../application/legacy/discover/opensearch_dashboards_services', () => ({
  getDocViewsRegistry: jest.fn(() => ({
    registry: [],
  })),
}));

// The props the last DataTable render got, so a test can read the row layout key and call
// scrollContainerBy.
let mockLastDataTableProps: any;
jest.mock('./data_table', () => ({
  DataTable: (props: { rows: any[] }) => {
    mockLastDataTableProps = props;
    // Reads the Table settings the way the cells do, so the test can see what reaches them.
    const { useContext } = jest.requireActual('react');
    const { JsonTreeSettingsContext } = jest.requireActual('../json_tree/json_tree');
    const { showJsonFormat, expandAllJson } = useContext(JsonTreeSettingsContext);
    return (
      <div
        data-test-subj="data-table"
        data-json-tree-settings={`${showJsonFormat},${expandAllJson}`}
      >
        Data Table with {props.rows.length} rows
      </div>
    );
  },
}));

jest.mock('../../helpers/view_component_utils/filter_columns', () => ({
  filterColumns: jest.fn((columns) => columns || ['_source']),
}));

jest.mock('../../helpers/data_table_helper', () => ({
  getLegacyDisplayedColumns: jest.fn((columns) => columns),
}));

jest.mock('../../application/utils/state_management/actions/query_actions', () => ({
  defaultPrepareQueryString: jest.fn(() => 'test-cache-key'),
  defaultResultsProcessor: jest.fn(() => ({
    fieldCounts: { field1: 10, field2: 5 },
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
        _type: '_doc',
        _score: 1.0,
        _source: { message: 'test message', '@timestamp': '2023-01-01T00:00:00Z' },
      },
    ],
    total: 1,
    max_score: 1.0,
  },
  fieldSchema: [],
};

describe('ExploreDataTable', () => {
  const createMockStore = (hasResults = true, uiState: Partial<UIState> = {}) => {
    if (hasResults) {
      resultsCache.set('test-cache-key', fullTestResult as any);
    }
    return configureStore({
      reducer: {
        legacy: legacyReducer,
        ui: uiReducer,
        query: queryReducer,
        results: resultsReducer,
      },
      preloadedState: {
        legacy: {
          savedSearch: 'test-search',
          savedQuery: undefined,
          columns: ['@timestamp', 'message'],
          sort: [],
          interval: '1h',
          isDirty: false,
          lineCount: undefined,
        },
        // @ts-expect-error TS2741 TODO(ts-error): fixme
        ui: {
          activeTabId: 'logs',
          showHistogram: true,
          ...uiState,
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
        results: hasResults
          ? {
              'test-cache-key': {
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

  const renderComponent = (hasResults = true) => {
    const store = createMockStore(hasResults);
    return render(
      <Provider store={store}>
        <ExploreDataTable />
      </Provider>
    );
  };

  beforeEach(() => {
    jest.spyOn(useFlavorHooks, 'useFlavorId').mockReturnValue(ExploreFlavor.Logs);
  });

  afterEach(() => {
    clearResultsCache();
  });

  const drawnSettings = () => screen.getByTestId('data-table').dataset.jsonTreeSettings;

  it('passes both JSON switches from the store to the cells, each off by default', () => {
    const store = createMockStore();
    render(
      <Provider store={store}>
        <ExploreDataTable />
      </Provider>
    );
    expect(drawnSettings()).toBe('false,false');

    act(() => {
      store.dispatch(setShowJsonFormat(true));
    });
    expect(drawnSettings()).toBe('true,false');
    act(() => {
      store.dispatch(setExpandAllJson(true));
    });
    expect(drawnSettings()).toBe('true,true');
    act(() => {
      store.dispatch(setShowJsonFormat(false));
    });
    expect(drawnSettings()).toBe('false,true');
  });

  it('gives the table a new row layout key when a JSON switch changes, and keeps it otherwise', () => {
    const store = createMockStore(true, { showJsonFormat: true });
    render(
      <Provider store={store}>
        <ExploreDataTable />
      </Provider>
    );
    const keyAtStart = mockLastDataTableProps.rowLayoutKey;

    act(() => {
      store.dispatch(setWrapCellText(true));
    });
    expect(mockLastDataTableProps.rowLayoutKey).toBe(keyAtStart);

    act(() => {
      store.dispatch(setExpandAllJson(true));
    });
    const keyAfterExpandAll = mockLastDataTableProps.rowLayoutKey;
    expect(keyAfterExpandAll).not.toBe(keyAtStart);

    act(() => {
      store.dispatch(setShowJsonFormat(false));
    });
    expect(mockLastDataTableProps.rowLayoutKey).not.toBe(keyAfterExpandAll);
  });

  it('scrolls its container by the amount the table asks for', () => {
    renderComponent();
    const container = screen.getByTestId('discoverTable');
    container.scrollTop = 1000;

    act(() => {
      mockLastDataTableProps.scrollContainerBy(-930);
    });

    expect(container.scrollTop).toBe(70);
  });

  it('renders the explore data table container', () => {
    renderComponent();
    expect(screen.getByTestId('discoverTable')).toBeInTheDocument();
  });

  it('renders data table with results when data is available', () => {
    renderComponent(true);
    expect(screen.getByTestId('data-table')).toBeInTheDocument();
    expect(screen.getByText('Data Table with 1 rows')).toBeInTheDocument();
  });

  it('renders data table with no results when no data is available', () => {
    renderComponent(false);
    expect(screen.getByTestId('data-table')).toBeInTheDocument();
    expect(screen.getByText('Data Table with 0 rows')).toBeInTheDocument();
  });

  it('applies correct container properties', () => {
    renderComponent();
    const container = screen.getByTestId('discoverTable');
    expect(container).toHaveAttribute('data-render-complete', 'true');
    expect(container).toHaveAttribute('data-shared-item', '');
    expect(container).toHaveAttribute('data-title', 'test-search');
    expect(container).toHaveAttribute('data-description', 'test-search');
    expect(container).toHaveClass('eui-xScrollWithShadows');
  });
});
