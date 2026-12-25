/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { QueryBuilderPanel } from './query_builder_panel';

const mockDispatch = jest.fn();
let mockBuilderMode: any;
let mockUseBuilderModeOptions: any;
let mockPromptToggleOptions: any;
const mockSwitchEditorMode = jest.fn();
let mockState = {
  loading: false,
  promptLoading: false,
  prompt: false,
  promptAvailable: false,
  query: 'source = t',
};

jest.mock('react-redux', () => ({
  useDispatch: () => mockDispatch,
  useSelector: (selector: (state: unknown) => unknown) => selector(mockState),
}));

jest.mock('../../application/utils/state_management/selectors', () => ({
  selectIsLoading: (state: typeof mockState) => state.loading,
  selectOverallQueryStatus: () => ({ status: 'ready' }),
  selectIsQueryEditorDirty: () => false,
  selectFoldBuilderAfterRun: () => false,
  selectQueryLanguage: () => 'PPL',
  selectPromptToQueryIsLoading: (state: typeof mockState) => state.promptLoading,
  selectIsPromptEditorMode: (state: typeof mockState) => state.prompt,
  selectPromptModeIsAvailable: (state: typeof mockState) => state.promptAvailable,
  selectQueryString: (state: typeof mockState) => state.query,
}));

jest.mock('../../../../explore/public', () => ({
  pplVisualBuilder: {},
  useBuilderCollapse: () => ({ collapsed: false, expand: jest.fn() }),
  getLanguageTitle: (_queryString: unknown, id: string) => String(id).toUpperCase(),
  usePromptModeToggle: jest.fn((options: any) => {
    mockPromptToggleOptions = options;
    return {
      prompt:
        options.promptAvailable || options.isPromptMode
          ? { selected: options.isPromptMode, onSelect: options.enterPrompt }
          : undefined,
      onChange: options.handleModeChange,
    };
  }),
  QueryStatusFooter: ({
    canInspect,
    onInspect,
  }: {
    canInspect: boolean;
    onInspect: () => void;
  }) => (
    <div data-test-subj="queryStatusFooter">
      {canInspect && <button data-test-subj="exploreAnalyzeButton" onClick={onInspect} />}
    </div>
  ),
  useBuilderMode: jest.fn((options: unknown) => {
    mockUseBuilderModeOptions = options;
    return mockBuilderMode;
  }),
  PPLBuilder: ({ onRun, profile }: { onRun: () => void; profile: { id: string } }) => (
    <button data-test-subj="pplBuilder" data-profile={profile?.id} onClick={onRun}>
      builder
    </button>
  ),
  ModeButtonGroup: ({
    onChange,
    prompt,
  }: {
    onChange: (mode: string) => void;
    prompt?: { selected: boolean; onSelect: () => void };
  }) => (
    <div>
      <button data-test-subj="modeToggle" onClick={() => onChange('builder')}>
        toggle
      </button>
      {prompt && (
        <button
          data-test-subj="modeTogglePrompt"
          aria-pressed={prompt.selected}
          onClick={prompt.onSelect}
        >
          prompt
        </button>
      )}
    </div>
  ),
}));

jest.mock('../../application/query_builder/agent_traces_profile', () => ({
  AGENT_TRACES_PROFILE: { id: 'agentTraces' },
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
  useEditorFocus: () => jest.fn(),
  useLanguageSwitch: () => mockSwitchEditorMode,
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
    mockState = {
      loading: false,
      promptLoading: false,
      prompt: false,
      promptAvailable: false,
      query: 'source = t',
    };
    mockSwitchEditorMode.mockClear();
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

  it('shows the builder, curated for agents, instead of the editor in Builder mode', () => {
    mockBuilderMode = { ...baseMode, mode: 'builder', showBuilder: true };
    render(<QueryBuilderPanel />);
    expect(screen.queryByTestId('query-panel-editor')).not.toBeInTheDocument();
    expect(screen.getByTestId('pplBuilder')).toHaveAttribute('data-profile', 'agentTraces');
  });

  it("runs the builder's draft, not the last-run query", () => {
    mockBuilderMode = { ...baseMode, mode: 'builder', showBuilder: true };
    render(<QueryBuilderPanel />);
    fireEvent.click(screen.getByTestId('pplBuilder'));
    expect(mockDispatch).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'run',
        args: [expect.anything(), 'source = t | stats count()', { foldBuilder: true }],
      })
    );
  });

  it('tells the container whether the builder is on screen', () => {
    const onBuilderActiveChange = jest.fn();
    const { rerender } = render(
      <QueryBuilderPanel onBuilderActiveChange={onBuilderActiveChange} />
    );
    expect(onBuilderActiveChange).toHaveBeenLastCalledWith(false);
    mockBuilderMode = { ...baseMode, mode: 'builder', showBuilder: true };
    rerender(<QueryBuilderPanel onBuilderActiveChange={onBuilderActiveChange} />);
    expect(onBuilderActiveChange).toHaveBeenLastCalledWith(true);
  });

  it('keeps the mode toggle in prompt mode, with Prompt as the one that is on', () => {
    mockState = { ...mockState, prompt: true };
    render(<QueryBuilderPanel />);
    expect(screen.getByTestId('modeToggle')).toBeInTheDocument();
    expect(screen.getByTestId('modeTogglePrompt')).toHaveAttribute('aria-pressed', 'true');
    expect(mockUseBuilderModeOptions.isPromptMode).toBe(true);
  });

  it('offers Prompt where the AI is available, and not where it is not', () => {
    mockState = { ...mockState, promptAvailable: true };
    const { unmount } = render(<QueryBuilderPanel />);
    expect(screen.getByTestId('modeTogglePrompt')).toHaveAttribute('aria-pressed', 'false');
    unmount();
    mockState = { ...mockState, promptAvailable: false };
    render(<QueryBuilderPanel />);
    expect(screen.queryByTestId('modeTogglePrompt')).not.toBeInTheDocument();
  });

  it('enters Prompt mode from the toggle, and leaves it back to the query', () => {
    mockState = { ...mockState, promptAvailable: true };
    render(<QueryBuilderPanel />);
    fireEvent.click(screen.getByTestId('modeTogglePrompt'));
    expect(mockSwitchEditorMode).toHaveBeenLastCalledWith('prompt');
    mockPromptToggleOptions.leavePrompt();
    expect(mockSwitchEditorMode).toHaveBeenLastCalledWith('query');
  });

  it.each([
    ['a query', { loading: true }],
    ['a prompt', { promptLoading: true }],
  ])('shows progress while %s runs', (_name, change) => {
    mockState = { ...mockState, ...change };
    render(<QueryBuilderPanel />);
    expect(screen.getByTestId('agentTracesQueryPanelIsLoading')).toBeInTheDocument();
  });

  it('shows no progress when nothing runs', () => {
    render(<QueryBuilderPanel />);
    expect(screen.queryByTestId('agentTracesQueryPanelIsLoading')).not.toBeInTheDocument();
  });

  it('marks the query edited when the builder changes it', () => {
    render(<QueryBuilderPanel />);
    mockUseBuilderModeOptions.onDraftChange();
    expect(mockDispatch).toHaveBeenCalledWith(
      expect.objectContaining({
        payload: true,
        type: expect.stringContaining('setIsQueryEditorDirty'),
      })
    );
  });

  it('gives the shared hook the app-wide PPL builder language and the query last run', () => {
    render(<QueryBuilderPanel />);
    expect(mockUseBuilderModeOptions).toMatchObject({
      reduxQuery: 'source = t',
      isCodeOnlyLanguage: false,
    });
  });
});
