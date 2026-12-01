/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ResizableQueryPanelAndVisualization } from './visualization_editor_bottom_left_container';
import { QueryExecutionStatus } from '../../utils/state_management/types';
import { useQueryBuilderState } from '../hooks/use_query_builder_state';
import { useVisualizationBuilder } from '../hooks/use_visualization_builder';
import { useTransformationService } from '../../../components/data_transformations';
import { useDatasetFeatureSupport } from '../../utils/hooks/use_dataset_feature_support';

jest.mock('../hooks/use_query_builder_state', () => ({ useQueryBuilderState: jest.fn() }));
jest.mock('../../utils/hooks/use_dataset_feature_support', () => ({
  useDatasetFeatureSupport: jest.fn(),
}));
jest.mock('../hooks/use_visualization_builder', () => ({ useVisualizationBuilder: jest.fn() }));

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
    TransformPanel: () => <div data-test-subj="transform-panel" />,
  };
});
jest.mock('../../../components/query_panel/utils/use_search_context', () => ({
  useSearchContext: jest.fn().mockReturnValue({}),
}));
jest.mock('./editor_panel', () => ({
  EditorPanel: ({ children }: any) => <div data-test-subj="editor-panel">{children}</div>,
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
};

const buildState = (
  options: Record<string, any>,
  { activeBottomPanelTab, dataset }: { activeBottomPanelTab?: string; dataset?: unknown } = {}
) => ({
  queryState: { query: '', language: 'PPL', dataset },
  queryEditorState: { queryStatus: options, activeBottomPanelTab },
  queryBuilder: mockQueryBuilder,
  resultState: undefined,
});

beforeEach(() => {
  jest.clearAllMocks();
  (useDatasetFeatureSupport as jest.Mock).mockReturnValue({ supported: true });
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

describe('ResizableQueryPanelAndVisualization Transformations', () => {
  const acmeLogs = { id: 'acme-logs-1', title: 'acme-logs-1', type: 'acme-logs' };

  it("checks the query's dataset for Transformations support", () => {
    (useQueryBuilderState as jest.Mock).mockReturnValue(
      buildState({ status: QueryExecutionStatus.READY }, { dataset: acmeLogs })
    );
    render(<ResizableQueryPanelAndVisualization />);
    expect(useDatasetFeatureSupport).toHaveBeenCalledWith(
      acmeLogs,
      'visualization.transformations'
    );
  });

  it('opens Transformations from the Transform tab when the dataset supports them', () => {
    (useQueryBuilderState as jest.Mock).mockReturnValue(
      buildState({ status: QueryExecutionStatus.READY })
    );
    render(<ResizableQueryPanelAndVisualization />);

    const tab = screen.getByTestId('transformPanelTab');
    expect(tab).not.toBeDisabled();
    fireEvent.click(tab);

    expect(screen.getByTestId('transform-panel')).toBeInTheDocument();
    expect(screen.queryByTestId('query-panel')).not.toBeInTheDocument();
    expect(mockQueryBuilder.updateQueryEditorState).toHaveBeenCalledWith({
      activeBottomPanelTab: 'TRANSFORM_TAB',
    });
  });

  it("disables the Transform tab, with the type's reason as its tooltip, when the dataset doesn't support them", async () => {
    (useDatasetFeatureSupport as jest.Mock).mockReturnValue({
      supported: false,
      display: 'disabled',
      reason: 'acme-logs results are already final.',
    });
    (useQueryBuilderState as jest.Mock).mockReturnValue(
      buildState({ status: QueryExecutionStatus.READY }, { dataset: acmeLogs })
    );
    render(<ResizableQueryPanelAndVisualization />);

    // aria-disabled, not disabled: the tab stays in the tab order, so the reason can be read.
    const tab = screen.getByTestId('transformPanelTab');
    expect(tab).toHaveAttribute('aria-disabled', 'true');
    expect(tab).not.toBeDisabled();
    fireEvent.click(tab);
    expect(screen.getByTestId('query-panel')).toBeInTheDocument();
    expect(screen.queryByTestId('transform-panel')).not.toBeInTheDocument();

    fireEvent.focus(tab);
    await waitFor(() =>
      expect(screen.getByText('acme-logs results are already final.')).toBeInTheDocument()
    );
    expect(
      document.getElementById(tab.getAttribute('aria-describedby') as string)
    ).toHaveTextContent('acme-logs results are already final.');
  });

  it("opens on the Query tab when the saved tab is Transform and the dataset doesn't support them", () => {
    (useDatasetFeatureSupport as jest.Mock).mockReturnValue({
      supported: false,
      display: 'disabled',
    });
    (useQueryBuilderState as jest.Mock).mockReturnValue(
      buildState(
        { status: QueryExecutionStatus.READY },
        { activeBottomPanelTab: 'TRANSFORM_TAB', dataset: acmeLogs }
      )
    );
    render(<ResizableQueryPanelAndVisualization />);

    expect(screen.getByTestId('query-panel')).toBeInTheDocument();
    expect(screen.queryByTestId('transform-panel')).not.toBeInTheDocument();
    expect(mockQueryBuilder.updateQueryEditorState).toHaveBeenLastCalledWith({
      activeBottomPanelTab: 'QUERY_TAB',
    });
    expect(mockQueryBuilder.updateQueryEditorState).not.toHaveBeenCalledWith({
      activeBottomPanelTab: 'TRANSFORM_TAB',
    });
  });

  it("still applies a saved pipeline when the dataset doesn't support Transformations", () => {
    (useDatasetFeatureSupport as jest.Mock).mockReturnValue({
      supported: false,
      display: 'disabled',
    });
    (useQueryBuilderState as jest.Mock).mockReturnValue(
      buildState({ status: QueryExecutionStatus.READY }, { dataset: acmeLogs })
    );
    render(<ResizableQueryPanelAndVisualization />);

    // The service that applies the pipeline is still set up on the editor's visualization.
    const { visualizationBuilderForEditor } = (useVisualizationBuilder as jest.Mock).mock.results[0]
      .value;
    expect(useTransformationService).toHaveBeenCalledWith(
      visualizationBuilderForEditor,
      expect.anything()
    );
  });

  it('opens on the saved Transform tab when the dataset supports them', () => {
    (useQueryBuilderState as jest.Mock).mockReturnValue(
      buildState({ status: QueryExecutionStatus.READY }, { activeBottomPanelTab: 'TRANSFORM_TAB' })
    );
    render(<ResizableQueryPanelAndVisualization />);

    expect(screen.getByTestId('transform-panel')).toBeInTheDocument();
    expect(screen.queryByTestId('query-panel')).not.toBeInTheDocument();
  });
});
