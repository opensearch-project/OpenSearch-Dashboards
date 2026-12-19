/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { fireEvent, render, screen } from '@testing-library/react';
import { ResizableQueryPanelAndVisualization } from './visualization_editor_bottom_left_container';
import { QueryExecutionStatus } from '../../utils/state_management/types';
import { useQueryBuilderState } from '../hooks/use_query_builder_state';
import { useVisualizationBuilder } from '../hooks/use_visualization_builder';
import {
  SourceTypeRegistryService,
  setSourceTypeRegistry,
} from '../../../services/source_type_registry';

jest.mock('../hooks/use_query_builder_state', () => ({ useQueryBuilderState: jest.fn() }));
jest.mock('../hooks/use_visualization_builder', () => ({ useVisualizationBuilder: jest.fn() }));
const mockRunEditorQuery = jest.fn();
jest.mock('../hooks/use_run_editor_query', () => ({
  useRunEditorQuery: () => mockRunEditorQuery,
}));
const mockServices = {
  data: { query: { queryString: { id: 'queryString' }, savedQueries: { id: 'savedQueries' } } },
};
jest.mock('../../../../../opensearch_dashboards_react/public', () => ({
  ...jest.requireActual('../../../../../opensearch_dashboards_react/public'),
  useOpenSearchDashboards: () => ({ services: mockServices }),
}));
const mockDiscoverNoResults = jest.fn((_props: any) => (
  <div data-test-subj="discover-no-results" />
));
jest.mock('../../legacy/discover/application/components/no_results/no_results', () => ({
  DiscoverNoResults: (props: any) => mockDiscoverNoResults(props),
}));

jest.mock('../../../components/data_transformations', () => {
  const mockObs = {
    subscribe: jest.fn().mockReturnValue({ unsubscribe: jest.fn() }),
    getValue: jest.fn().mockReturnValue([]),
  };
  const mockMapObs = {
    subscribe: jest.fn().mockReturnValue({ unsubscribe: jest.fn() }),
    getValue: jest.fn().mockReturnValue(new Map()),
  };
  return {
    useTransformationService: jest.fn().mockReturnValue({
      clearPipeline: jest.fn(),
      pipeline$: mockObs,
      getPipeline$: () => mockObs,
      stageFields$: mockMapObs,
    }),
    TransformPanel: () => null,
  };
});
jest.mock('../../../components/query_panel/utils/use_search_context', () => ({
  useSearchContext: jest.fn().mockReturnValue({}),
}));
jest.mock('./editor_panel', () => ({
  EditorPanel: ({ children, notice }: any) => (
    <div data-test-subj="editor-panel">
      {notice}
      {children}
    </div>
  ),
}));
jest.mock('./vis_editor_uninitialized', () => ({
  VisEditorUninitialized: () => <div data-test-subj="vis-uninitialized" />,
}));
jest.mock('./vis_editor_no_results', () => ({
  VisEditorNoResults: () => <div data-test-subj="vis-no-results" />,
}));
jest.mock('./vis_editor_loading_state', () => ({
  VisEditorLoadingState: () => <div data-test-subj="vis-loading" />,
}));
jest.mock('./visualization_editor_query_panel', () => ({
  QueryPanel: () => <div data-test-subj="query-panel" />,
}));
jest.mock('../../../components/tabs/error_guard/error_code_block', () => ({
  ErrorCodeBlock: ({ title, text }: any) => (
    <div data-test-subj={`error-code-block-${title}`}>{text}</div>
  ),
}));
jest.mock('../query_builder/query_builder', () => ({}));
jest.mock('../visualization_editor.scss', () => ({}), { virtual: true });
jest.mock('@osd/i18n', () => ({
  i18n: {
    translate: jest.fn((key, options) => options.defaultMessage),
  },
}));

const mockQueryEditorState$ = { getValue: jest.fn() };
const mockResultState$ = { subscribe: jest.fn().mockReturnValue({ unsubscribe: jest.fn() }) };
const mockQueryBuilder = {
  queryEditorState$: mockQueryEditorState$,
  resultState$: mockResultState$,
  updateQueryEditorState: jest.fn(),
  setOnDatasetChanged: jest.fn(),
  requiresExplicitRun: jest.fn().mockReturnValue(false),
  isSelectionStale: jest.fn().mockReturnValue(false),
  onQueryExecutionSubmit: jest.fn(),
};

const buildState = (options: Record<string, any>, dataset?: { id: string; type: string }) => ({
  queryEditorState: { queryStatus: options },
  queryState: { query: 'the query', language: 'a_language', dataset },
  datasetView: { dataView: { timeFieldName: 'the_time_field' } },
  queryBuilder: mockQueryBuilder,
  resultState: undefined,
});

const OPENSEARCH_DATASET = { id: 'index-pattern-id', type: 'INDEX_PATTERN' };
const SOURCE_DATASET = { id: 'source-dataset-id', type: 'SOURCE_TYPE' };

const registerSource = () => {
  const registry = new SourceTypeRegistryService();
  registry.register({
    id: 'my-source',
    label: 'My source',
    datasetTypes: ['SOURCE_TYPE'],
    resolveDefaultDataset: async () => undefined,
  });
  setSourceTypeRegistry(registry);
};

beforeEach(() => {
  jest.clearAllMocks();
  mockQueryBuilder.isSelectionStale.mockReturnValue(false);
  // Only the built-in OpenSearch source, as with every source type flag off.
  setSourceTypeRegistry(new SourceTypeRegistryService());
  (useVisualizationBuilder as jest.Mock).mockReturnValue({
    visualizationBuilderForEditor: {
      handleData: jest.fn(),
      renderVisualization: jest.fn().mockReturnValue(<div data-test-subj="visualization" />),
    },
  });
});

describe('ResizableQueryPanelAndVisualization', () => {
  it('renders QueryPanel', () => {
    (useQueryBuilderState as jest.Mock).mockReturnValue(
      buildState({ status: QueryExecutionStatus.UNINITIALIZED })
    );
    render(<ResizableQueryPanelAndVisualization />);
    expect(screen.getByTestId('query-panel')).toBeInTheDocument();
  });

  it('renders VisEditorUninitialized when status is UNINITIALIZED', () => {
    (useQueryBuilderState as jest.Mock).mockReturnValue(
      buildState({ status: QueryExecutionStatus.UNINITIALIZED })
    );
    render(<ResizableQueryPanelAndVisualization />);
    expect(screen.getByTestId('vis-uninitialized')).toBeInTheDocument();
  });

  it('renders VisEditorNoResults when status is NO_RESULTS', () => {
    (useQueryBuilderState as jest.Mock).mockReturnValue(
      buildState({ status: QueryExecutionStatus.NO_RESULTS })
    );
    render(<ResizableQueryPanelAndVisualization />);
    expect(screen.getByTestId('vis-no-results')).toBeInTheDocument();
  });

  it('renders VisEditorLoadingState when status is LOADING', () => {
    (useQueryBuilderState as jest.Mock).mockReturnValue(
      buildState({ status: QueryExecutionStatus.LOADING })
    );
    render(<ResizableQueryPanelAndVisualization />);
    expect(screen.getByTestId('vis-loading')).toBeInTheDocument();
  });

  it('renders error panel when status is ERROR', () => {
    (useQueryBuilderState as jest.Mock).mockReturnValue(
      buildState({
        status: QueryExecutionStatus.ERROR,
        error: {
          message: { reason: 'Query failed', details: 'syntax error', type: 'error' },
        },
      })
    );
    render(<ResizableQueryPanelAndVisualization />);
    expect(screen.getByText('Query failed')).toBeInTheDocument();
    expect(screen.getByTestId('error-code-block-Details')).toBeInTheDocument();
    expect(screen.getByTestId('error-code-block-Type')).toBeInTheDocument();
  });

  it('renders VisualizationContainer when status is READY', () => {
    (useQueryBuilderState as jest.Mock).mockReturnValue(
      buildState({ status: QueryExecutionStatus.READY })
    );
    render(<ResizableQueryPanelAndVisualization />);
    expect(screen.getByTestId('visualization')).toBeInTheDocument();
  });
});

describe("ResizableQueryPanelAndVisualization: a registered source's dataset", () => {
  const renderWith = (status: Record<string, any>, dataset = SOURCE_DATASET) => {
    (useQueryBuilderState as jest.Mock).mockReturnValue(buildState(status, dataset));
    return render(<ResizableQueryPanelAndVisualization />);
  };

  // The flags-off pin: OpenSearch keeps the editor's own states, whether or not a source is
  // registered.
  describe.each([
    ['with only OpenSearch registered', () => {}],
    ['with a source registered', registerSource],
  ])('an OpenSearch dataset %s', (_name, setUp) => {
    beforeEach(setUp);

    it.each([
      [QueryExecutionStatus.UNINITIALIZED, 'vis-uninitialized'],
      [QueryExecutionStatus.NO_RESULTS, 'vis-no-results'],
      [QueryExecutionStatus.LOADING, 'vis-loading'],
    ])('keeps the editor state for %s', (status, testSubj) => {
      renderWith({ status }, OPENSEARCH_DATASET);
      expect(screen.getByTestId(testSubj)).toBeInTheDocument();
      expect(screen.queryByTestId('discover-refreshDataButton')).not.toBeInTheDocument();
      expect(screen.queryByTestId('loadingSpinner')).not.toBeInTheDocument();
      expect(mockDiscoverNoResults).not.toHaveBeenCalled();
    });

    it.each([QueryExecutionStatus.READY, QueryExecutionStatus.ERROR])(
      'shows no stale-selection notice for %s',
      (status) => {
        mockQueryBuilder.isSelectionStale.mockReturnValue(true);
        renderWith(
          { status, error: { message: { reason: 'Query failed', details: '' } } },
          OPENSEARCH_DATASET
        );
        expect(screen.queryByTestId('exploreStaleSelectionCallout')).not.toBeInTheDocument();
      }
    );

    it("keeps the editor's error panel, titled with the reason", () => {
      renderWith(
        {
          status: QueryExecutionStatus.ERROR,
          error: { message: { reason: 'Query failed', details: 'syntax error' } },
        },
        OPENSEARCH_DATASET
      );
      expect(screen.getByRole('heading', { name: 'Query failed' })).toBeInTheDocument();
      expect(
        screen.queryByText('An error occurred while executing the query')
      ).not.toBeInTheDocument();
    });
  });

  describe('with the source registered', () => {
    beforeEach(registerSource);

    it('shows the "Start searching" prompt, whose Update runs the editor\'s text for an explicit-run dataset', () => {
      mockQueryBuilder.requiresExplicitRun.mockReturnValue(true);
      renderWith({ status: QueryExecutionStatus.UNINITIALIZED });
      expect(screen.queryByTestId('vis-uninitialized')).not.toBeInTheDocument();
      expect(screen.getByText('Start searching')).toBeInTheDocument();
      expect(
        screen.getByText(
          'Write a query, then select Update. This data source runs queries only when you start them.'
        )
      ).toBeInTheDocument();
      const button = screen.getByTestId('discover-refreshDataButton');
      expect(button).toHaveTextContent('Update');
      fireEvent.click(button);
      expect(mockRunEditorQuery).toHaveBeenCalledTimes(1);
      expect(mockQueryBuilder.onQueryExecutionSubmit).not.toHaveBeenCalled();
    });

    it('reruns the query from the prompt for a dataset that runs on its own', () => {
      mockQueryBuilder.requiresExplicitRun.mockReturnValue(false);
      renderWith({ status: QueryExecutionStatus.UNINITIALIZED });
      const button = screen.getByTestId('discover-refreshDataButton');
      expect(button).toHaveTextContent('Refresh data');
      fireEvent.click(button);
      expect(mockQueryBuilder.onQueryExecutionSubmit).toHaveBeenCalledTimes(1);
      expect(mockRunEditorQuery).not.toHaveBeenCalled();
    });

    it("shows Explore's no results for the editor's query", () => {
      renderWith({ status: QueryExecutionStatus.NO_RESULTS });
      expect(screen.getByTestId('discover-no-results')).toBeInTheDocument();
      expect(screen.queryByTestId('vis-no-results')).not.toBeInTheDocument();
      expect(mockDiscoverNoResults).toHaveBeenCalledWith({
        queryString: mockServices.data.query.queryString,
        query: { query: 'the query', language: 'a_language', dataset: SOURCE_DATASET },
        savedQuery: mockServices.data.query.savedQueries,
        timeFieldName: 'the_time_field',
      });
    });

    it("shows Explore's searching state", () => {
      renderWith({ status: QueryExecutionStatus.LOADING });
      expect(screen.getByTestId('loadingSpinner')).toBeInTheDocument();
      expect(screen.getByText('Searching')).toBeInTheDocument();
      expect(screen.queryByTestId('vis-loading')).not.toBeInTheDocument();
    });

    it("shows Explore's error panel: a stable headline, the reason under Details", () => {
      renderWith({
        status: QueryExecutionStatus.ERROR,
        error: { message: { reason: 'Query failed', details: '', type: 'error_type' } },
      });
      expect(
        screen.getByRole('heading', { name: 'An error occurred while executing the query' })
      ).toBeInTheDocument();
      expect(screen.queryByRole('heading', { name: 'Query failed' })).not.toBeInTheDocument();
      expect(screen.getByTestId('error-code-block-Details')).toHaveTextContent('Query failed');
      expect(screen.getByTestId('error-code-block-Type')).toHaveTextContent('error_type');
    });

    it("lets the source replace a state with its own, at the editor's location", () => {
      const sourceEmptyState = jest.fn((_props: any) => <div data-test-subj="source-state" />);
      const registry = new SourceTypeRegistryService();
      registry.register({
        id: 'my-source',
        label: 'My source',
        datasetTypes: ['SOURCE_TYPE'],
        resolveDefaultDataset: async () => undefined,
        languageSettings: { a_language: { tabs: ['explore_visualization_tab'] } },
        emptyState: (props) => sourceEmptyState(props),
      });
      setSourceTypeRegistry(registry);
      mockQueryBuilder.requiresExplicitRun.mockReturnValue(true);

      renderWith({ status: QueryExecutionStatus.UNINITIALIZED });
      expect(screen.getByTestId('source-state')).toBeInTheDocument();
      expect(screen.queryByTestId('discover-refreshDataButton')).not.toBeInTheDocument();
      const props = sourceEmptyState.mock.calls[0][0];
      expect(props).toMatchObject({
        location: 'visualizationEditor',
        dataset: SOURCE_DATASET,
        data: mockServices.data,
        flavor: 'logs',
      });
      // Before a run, the prompt's Update; after one, a rerun of the query.
      props.onRefresh();
      expect(mockRunEditorQuery).toHaveBeenCalledTimes(1);

      sourceEmptyState.mockClear();
      renderWith({ status: QueryExecutionStatus.LOADING });
      sourceEmptyState.mock.calls[0][0].onRefresh();
      expect(mockQueryBuilder.onQueryExecutionSubmit).toHaveBeenCalledTimes(1);
      expect(mockRunEditorQuery).toHaveBeenCalledTimes(1);
    });

    it('shows the chart once the query has results', () => {
      renderWith({ status: QueryExecutionStatus.READY });
      expect(screen.getByTestId('visualization')).toBeInTheDocument();
      expect(screen.queryByTestId('exploreStaleSelectionCallout')).not.toBeInTheDocument();
    });

    describe('after another selection is picked, until the query runs on it', () => {
      beforeEach(() => mockQueryBuilder.isSelectionStale.mockReturnValue(true));

      it("says the chart is from the previous selection, as Explore's tabs do", () => {
        renderWith({ status: QueryExecutionStatus.READY });
        expect(screen.getByTestId('exploreStaleSelectionCallout')).toHaveTextContent(
          'Results are from the previous selection. Run the query to update them.'
        );
        expect(screen.getByTestId('visualization')).toBeInTheDocument();
      });

      it('says so above the error panel too', () => {
        renderWith({
          status: QueryExecutionStatus.ERROR,
          error: { message: { reason: 'Query failed', details: '' } },
        });
        expect(screen.getByTestId('exploreStaleSelectionCallout')).toBeInTheDocument();
        expect(
          screen.getByRole('heading', { name: 'An error occurred while executing the query' })
        ).toBeInTheDocument();
      });

      it.each([
        QueryExecutionStatus.UNINITIALIZED,
        QueryExecutionStatus.LOADING,
        QueryExecutionStatus.NO_RESULTS,
      ])('says nothing over the %s state, as Explore does', (status) => {
        renderWith({ status });
        expect(screen.queryByTestId('exploreStaleSelectionCallout')).not.toBeInTheDocument();
      });
    });
  });
});
