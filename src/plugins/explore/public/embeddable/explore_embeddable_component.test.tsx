/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { render, screen } from '@testing-library/react';
import { ExploreEmbeddableComponent } from './explore_embeddable_component';
import { ExploreEmbeddableContent, ExploreEmbeddableViewProps } from './explore_embeddable_state';
import { CommonVisualizationRender } from '../components/visualizations/visualization_render';

// Settings the panel reads; tests override entries and `beforeEach` resets them.
const mockUiSettings: Record<string, unknown> = {};

// One services object, as the real getServices returns, so a memo on it behaves as in the app.
const mockServices = {
  uiSettings: {
    get: jest.fn((key: string) => {
      if (key === 'discover:sampleSize') return 500;
      return key in mockUiSettings ? mockUiSettings[key] : false;
    }),
  },
};

jest.mock('../application/legacy/discover/opensearch_dashboards_services', () => ({
  getDocViewsRegistry: jest.fn(() => ({
    getDocViewsSorted: jest.fn(() => []),
  })),
  getServices: jest.fn(() => mockServices),
}));

jest.mock('../components/data_table/data_table', () => ({
  DataTable: jest.fn((props) => (
    <div data-test-subj="mockDataGridTable">
      <div data-test-subj="mockColumns">{JSON.stringify(props.columns)}</div>
      <div data-test-subj="mockRows">{JSON.stringify(props.rows)}</div>
    </div>
  )),
}));

jest.mock('../components/visualizations/table/table_vis', () => ({
  TableVis: jest.fn(() => <div data-test-subj="mockTableVis">Table Visualization</div>),
}));

jest.mock('../components/visualizations/visualization_render', () => ({
  CommonVisualizationRender: jest.fn(() => (
    <div data-test-subj="mockChartRender">Chart Visualization</div>
  )),
}));

jest.mock('../helpers/data_table_helper', () => ({
  getLegacyDisplayedColumns: jest.fn((columns) =>
    columns.map((column: string, index: number) => ({
      name: column,
      displayName: column,
      isSortable: true,
      isRemoveable: true,
      colLeftIdx: index - 1,
      colRightIdx: index + 1,
    }))
  ),
}));

jest.mock('../../../visualizations/public', () => ({
  VisualizationNoResults: jest.fn(() => <div data-test-subj="mockNoResults">No results</div>),
  VisualizationRequestError: jest.fn(({ error }) => (
    <div data-test-subj="mockRequestError">{error}</div>
  )),
}));

describe('ExploreEmbeddableComponent', () => {
  const onAddColumn = jest.fn();
  const onRemoveColumn = jest.fn();
  const onFilter = jest.fn();
  const onSelectTimeRange = jest.fn();

  const logContent: ExploreEmbeddableContent = {
    kind: 'logs',
    dataset: { id: 'test-index' } as any,
    sampleSize: 500,
    rows: [
      {
        _index: 'test-index',
        _id: '1',
        _score: null,
        _source: { field1: 'value1' },
      },
      {
        _index: 'test-index',
        _id: '2',
        _score: null,
        _source: { field1: 'value2' },
      },
    ],
    hits: 2,
  };

  const chartContent: ExploreEmbeddableContent = {
    kind: 'chart',
    query: {
      language: 'SQL',
      dataset: { id: 'panel-dataset', type: 'INDEXES', title: 'logs' },
    },
    data: {
      transformedData: [{ value: 10 }],
      numericalColumns: [],
      categoricalColumns: [],
      dateColumns: [],
      unknownColumns: [],
    },
    config: {
      type: 'bar',
      styles: {} as any,
    },
    timeRange: { from: 'now-15m', to: 'now' },
  };

  const renderView = (
    state: ExploreEmbeddableViewProps['state'],
    overrides: Partial<ExploreEmbeddableViewProps> = {}
  ) =>
    render(
      <ExploreEmbeddableComponent
        state={state}
        selectedColumns={['column1', 'column2']}
        hideTimeColumn={false}
        onAddColumn={onAddColumn}
        onRemoveColumn={onRemoveColumn}
        onFilter={onFilter}
        onSelectTimeRange={onSelectTimeRange}
        {...overrides}
      />
    );

  beforeEach(() => {
    jest.clearAllMocks();
    Object.keys(mockUiSettings).forEach((key) => delete mockUiSettings[key]);
  });

  test('renders log content from a ready state', () => {
    renderView({ status: 'ready', content: logContent });

    expect(screen.getByTestId('mockDataGridTable')).toBeInTheDocument();
    expect(screen.getByTestId('mockColumns')).toHaveTextContent('column1');
    expect(screen.getByTestId('mockColumns')).toHaveTextContent('column2');
  });

  test('renders chart content from a ready state', () => {
    renderView({ status: 'ready', content: chartContent });

    expect(screen.getByTestId('mockChartRender')).toBeInTheDocument();
    expect(CommonVisualizationRender).toHaveBeenCalledWith(
      expect.objectContaining({ query: chartContent.query }),
      expect.anything()
    );
  });

  test('renders table content from a ready state', () => {
    const tableContent: ExploreEmbeddableContent = {
      kind: 'table',
      rows: [{ col1: 'val1' }],
      columns: [],
      config: {
        type: 'table',
        styles: {} as any,
      },
    };

    renderView({ status: 'ready', content: tableContent });

    expect(screen.getByTestId('mockTableVis')).toBeInTheDocument();
  });

  test('renders no results for empty ready content', () => {
    renderView({
      status: 'ready',
      content: { ...logContent, rows: [], hits: 0 },
    });

    expect(screen.getByTestId('mockNoResults')).toBeInTheDocument();
  });

  test('renders an error instead of content', () => {
    renderView({
      status: 'error',
      error: {
        name: 'QueryError',
        message: 'PPL query failed: syntax error',
      },
    });

    expect(screen.getByTestId('mockRequestError')).toHaveTextContent(
      'PPL query failed: syntax error'
    );
    expect(screen.queryByTestId('mockDataGridTable')).not.toBeInTheDocument();
  });

  test('renders a loading state, not "No results", while the first run is pending', () => {
    renderView({ status: 'loading' });

    expect(screen.getByTestId('exploreEmbeddableLoading')).toBeInTheDocument();
    expect(screen.queryByTestId('mockNoResults')).not.toBeInTheDocument();
    expect(screen.queryByTestId('mockDataGridTable')).not.toBeInTheDocument();
  });

  test('passes dashboard variables to the table visualization', () => {
    const { TableVis } = jest.requireMock('../components/visualizations/table/table_vis');
    const variables = [{ name: 'service', value: 'checkout' }] as any;

    renderView(
      {
        status: 'ready',
        content: {
          kind: 'table',
          rows: [{ col1: 'val1' }],
          columns: [],
          config: { type: 'table', styles: {} as any },
        },
      },
      { variables }
    );

    expect((TableVis as jest.Mock).mock.calls[0][0].variables).toBe(variables);
  });

  describe('logs table columns', () => {
    // A dataset whose mapping knows only the time field, like one that isn't an index pattern
    // and learns its fields from the results.
    const createDataset = (fieldNames: string[] = ['@timestamp']) =>
      ({
        id: 'logs-dataset',
        timeFieldName: '@timestamp',
        fields: {
          getAll: () => fieldNames.map((name) => ({ name })),
          getByName: (name: string) => (fieldNames.includes(name) ? { name } : undefined),
        },
        getFieldByName: (name: string) => (fieldNames.includes(name) ? { name } : undefined),
        flattenHit: (hit: any) => ({ ...hit._source }),
      }) as any;

    const logRows = [
      {
        _index: 'logs',
        _id: '1',
        _score: null,
        _source: { '@timestamp': '2026-01-01T00:00:00Z', '@message': 'first' },
      },
      {
        _index: 'logs',
        _id: '2',
        _score: null,
        _source: { '@timestamp': '2026-01-01T00:01:00Z', '@message': 'second' },
      },
    ];

    const logsState = (
      rows: Array<Record<string, any>> = logRows,
      dataset = createDataset()
    ): ExploreEmbeddableViewProps['state'] => ({
      status: 'ready',
      content: { ...logContent, dataset, rows: rows as any, hits: rows.length },
    });

    const renderedColumnNames = () =>
      JSON.parse(screen.getByTestId('mockColumns').textContent || '[]').map(
        (column: { name: string }) => column.name
      );

    describe('for a dataset that needs an explicit Run', () => {
      // Discover's column processing is for a dataset that needs an explicit Run.
      const explicitRun = { requiresExplicitRun: true };

      beforeEach(() => {
        mockUiSettings.defaultColumns = ['_source'];
        mockUiSettings['discover:modifyColumnsOnSwitch'] = true;
      });

      test('falls back to _source when no saved column is in the dataset or the results', () => {
        renderView(logsState(), {
          ...explicitRun,
          selectedColumns: ['body', 'severityText', 'resource.attributes.service.name'],
        });

        expect(renderedColumnNames()).toEqual(['_source']);
      });

      test('keeps a saved column that the results carry, even if the dataset does not map it', () => {
        renderView(logsState(), { ...explicitRun, selectedColumns: ['body', '@message'] });

        expect(renderedColumnNames()).toEqual(['@message']);
      });

      test('keeps saved columns that the dataset maps', () => {
        renderView(
          logsState(
            [{ _id: '1', _source: { '@timestamp': '2026-01-01T00:00:00Z', level: 'ERROR' } }],
            createDataset(['@timestamp', 'level', 'service'])
          ),
          { ...explicitRun, selectedColumns: ['level', 'service'] }
        );

        expect(renderedColumnNames()).toEqual(['level', 'service']);
      });

      test('keeps every saved column when columns are not adjusted to the dataset', () => {
        mockUiSettings['discover:modifyColumnsOnSwitch'] = false;

        renderView(logsState(), { ...explicitRun, selectedColumns: ['body', 'severityText'] });

        expect(renderedColumnNames()).toEqual(['body', 'severityText']);
      });

      test('follows new rows and selected columns', () => {
        const dataset = createDataset();
        const rows = [
          {
            _id: '1',
            _source: { '@timestamp': '2026-01-01T00:00:00Z', '@message': 'a', level: 'E' },
          },
        ];
        const { rerender } = renderView(logsState([], dataset), {
          ...explicitRun,
          selectedColumns: ['body', '@message'],
        });
        const rerenderView = (
          state: ExploreEmbeddableViewProps['state'],
          selectedColumns: string[]
        ) =>
          rerender(
            <ExploreEmbeddableComponent
              state={state}
              selectedColumns={selectedColumns}
              hideTimeColumn={false}
              requiresExplicitRun={true}
              onFilter={onFilter}
            />
          );

        const withRows = logsState(rows, dataset);
        rerenderView(withRows, ['body', '@message']);
        expect(renderedColumnNames()).toEqual(['@message']);

        rerenderView(withRows, ['@message', 'level']);
        expect(renderedColumnNames()).toEqual(['@message', 'level']);

        rerenderView(withRows, ['level']);
        expect(renderedColumnNames()).toEqual(['level']);
      });

      test('honours the hide-time-column and short-dots settings', () => {
        const { getLegacyDisplayedColumns } = jest.requireMock('../helpers/data_table_helper');
        mockUiSettings['doc_table:hideTimeColumn'] = true;
        mockUiSettings['shortDots:enable'] = false;

        renderView(logsState(), explicitRun);

        const [, , isShortDots, hideTimeField] = (getLegacyDisplayedColumns as jest.Mock).mock
          .calls[0];
        expect(isShortDots).toBe(false);
        expect(hideTimeField).toBe(true);
      });
    });

    describe('for another dataset, as before', () => {
      test('shows the saved columns, including ones the dataset and results lack', () => {
        renderView(logsState(), { selectedColumns: ['body', 'severityText'] });

        expect(renderedColumnNames()).toEqual(['body', 'severityText']);
      });

      test('passes the short-dots and hide-time-column settings in their own places', () => {
        const { getLegacyDisplayedColumns } = jest.requireMock('../helpers/data_table_helper');
        const dataset = createDataset();
        const state = logsState(logRows, dataset);
        const selectedColumns = ['body'];
        mockUiSettings['shortDots:enable'] = true;

        const { rerender } = renderView(state, { selectedColumns, hideTimeColumn: true });
        // (columns, indexPattern, isShortDots, hideTimeField)
        expect(getLegacyDisplayedColumns).toHaveBeenLastCalledWith(
          selectedColumns,
          dataset,
          true,
          true
        );

        mockUiSettings['shortDots:enable'] = false;
        rerender(
          <ExploreEmbeddableComponent
            state={state}
            selectedColumns={selectedColumns}
            hideTimeColumn={false}
            onFilter={onFilter}
          />
        );
        expect(getLegacyDisplayedColumns).toHaveBeenLastCalledWith(
          selectedColumns,
          dataset,
          false,
          false
        );
      });

      // Removing the last column from a panel leaves none: the document shows, as in Discover.
      test('shows _source when no column is left', () => {
        renderView(logsState(), { selectedColumns: [] });

        expect(renderedColumnNames()).toEqual(['_source']);
      });
    });
  });
});
