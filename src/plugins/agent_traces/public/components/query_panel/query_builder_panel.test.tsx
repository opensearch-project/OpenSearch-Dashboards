/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { QueryBuilderPanel } from './query_builder_panel';

const mockDispatch = jest.fn();
let mockBuilderMode: any;

jest.mock('react-redux', () => ({
  useDispatch: () => mockDispatch,
  useSelector: jest.fn(() => false),
}));

jest.mock('../../../../explore/public', () => ({
  pplVisualBuilder: {},
  useBuilderMode: jest.fn(() => mockBuilderMode),
  PPLBuilder: ({ onRun }: { onRun: () => void }) => (
    <button data-test-subj="pplBuilder" onClick={onRun}>
      builder
    </button>
  ),
  ModeButtonGroup: ({ onChange }: { onChange: (mode: string) => void }) => (
    <button data-test-subj="modeToggle" onClick={() => onChange('builder')}>
      toggle
    </button>
  ),
}));

jest.mock('../../../../opensearch_dashboards_react/public', () => ({
  withOpenSearchDashboards: (component: unknown) => component,
  useOpenSearchDashboards: () => ({
    services: { data: { query: { queryString: { getQuery: jest.fn(), setQuery: jest.fn() } } } },
  }),
}));

jest.mock('./query_panel_editor', () => ({
  QueryPanelEditor: () => <div data-test-subj="query-panel-editor" />,
}));
jest.mock('./query_panel_generated_query', () => ({
  QueryPanelGeneratedQuery: () => <div data-test-subj="query-panel-generated-query" />,
}));
jest.mock('./query_panel_widgets', () => ({
  QueryPanelWidgets: ({ modeToggle }: { modeToggle?: React.ReactNode }) => (
    <div data-test-subj="query-panel-widgets">{modeToggle}</div>
  ),
}));
jest.mock('./actions/ppl_execute_query_action', () => ({ usePPLExecuteQueryAction: jest.fn() }));
jest.mock('../../application/hooks', () => ({
  useEditorRef: () => ({ current: null }),
  useEditorText: () => () => '',
  useSetEditorText: () => jest.fn(),
  useSetEditorTextWithQuery: () => jest.fn(),
}));
jest.mock('../../application/context', () => ({
  useDatasetContext: () => ({ dataset: { id: 'ds' } }),
}));
jest.mock('../../application/utils/state_management/actions/query_editor', () => ({
  onEditorRunActionCreator: jest.fn((...args) => ({ type: 'run', args })),
}));

const baseMode = {
  mode: 'code',
  showBuilder: false,
  builderKey: 0,
  builderState: {},
  mountedBuilderLanguage: {},
  builderQueryRef: { current: 'source = t | stats count()' },
  onBuilderChange: jest.fn(),
  handleModeChange: jest.fn(),
  builderDisabled: false,
  modeToggleTooltip: undefined,
};

describe('QueryBuilderPanel', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockBuilderMode = { ...baseMode };
  });

  it('shows the code editor and the mode toggle in Code mode', () => {
    render(<QueryBuilderPanel />);
    expect(screen.getByTestId('query-panel-editor')).toBeInTheDocument();
    expect(screen.queryByTestId('pplBuilder')).not.toBeInTheDocument();
    expect(screen.getByTestId('modeToggle')).toBeInTheDocument();
  });

  it('hands mode changes to the shared hook', () => {
    render(<QueryBuilderPanel />);
    fireEvent.click(screen.getByTestId('modeToggle'));
    expect(baseMode.handleModeChange).toHaveBeenCalledWith('builder');
  });

  it('shows the builder instead of the editor in Builder mode and runs its draft', () => {
    mockBuilderMode = { ...baseMode, mode: 'builder', showBuilder: true };
    render(<QueryBuilderPanel />);
    expect(screen.queryByTestId('query-panel-editor')).not.toBeInTheDocument();
    fireEvent.click(screen.getByTestId('pplBuilder'));
    expect(mockDispatch).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'run',
        args: [expect.anything(), 'source = t | stats count()'],
      })
    );
  });
});
