/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { Provider } from 'react-redux';
import { configureStore } from '@reduxjs/toolkit';
import { useOpenSearchDashboards } from '../../../../../opensearch_dashboards_react/public';
import { LogsQueryPanel } from './logs_query_panel';
import {
  queryReducer,
  queryEditorReducer,
  legacyReducer,
  setQueryState,
} from '../../utils/state_management/slices';
import {
  setIndividualQueryStatus,
  setOverallQueryStatus,
  setPromptModeIsAvailable,
} from '../../utils/state_management/slices/query_editor/query_editor_slice';
import { QueryExecutionStatus, QueryProgress } from '../../utils/state_management/types';
import {
  SourceTypeRegistryService,
  setSourceTypeRegistry,
} from '../../../services/source_type_registry';
import type { SourceTypeVisualBuilder } from '../../../services/source_type_registry';
import { ExploreFlavor } from '../../../../common';

jest.mock('@osd/i18n', () => ({
  i18n: {
    translate: jest.fn((_key, opts) =>
      opts.defaultMessage.replace(/\{(\w+)\}/g, (match: string, name: string) =>
        opts.values?.[name] !== undefined ? String(opts.values[name]) : match
      )
    ),
  },
}));

const mockSetQuery = jest.fn();
const mockGetQuery = jest.fn(() => ({ query: '', language: 'PPL', dataset: undefined }));

jest.mock('../../../../../opensearch_dashboards_react/public', () => ({
  useOpenSearchDashboards: jest.fn(),
}));

// The data plugin's UI barrel calls withOpenSearchDashboards at import time;
// stub it so the selectors' transitive import resolves without the query bar.
jest.mock('../../../../../data/public', () => ({
  ResultStatus: {
    UNINITIALIZED: 'uninitialized',
    LOADING: 'loading',
    READY: 'ready',
    NO_RESULTS: 'none',
    ERROR: 'error',
  },
}));

// `useStreamingStatus` needs only this helper, and importing it for real pulls in the same
// createHistogramConfigs chain the PPLBuilder stub below exists to avoid.
jest.mock('../../utils/state_management/actions/query_actions', () => ({
  defaultPrepareQueryString: (query: { query: string }) => query.query,
}));

// Keep the real parsePPL/types (mode decision depends on parsePPL) but stub the
// heavy PPLBuilder, whose module pulls in the data plugin via
// createHistogramConfigs. Re-export from the leaf modules to avoid that chain.
jest.mock('./ppl_builder', () => ({
  ...jest.requireActual('./ppl_builder/parse_ppl'),
  ...jest.requireActual('./ppl_builder/types'),
  // The stub surfaces the `initialState` it mounted with and exposes a button to
  // push a builder edit whose state carries partial work buildPPL can't serialize
  // (a fieldless metric).
  PPLBuilder: ({
    initialState,
    language,
    onQueryChange,
    profile,
  }: {
    profile?: { id: string };
    initialState?: any;
    language?: Pick<SourceTypeVisualBuilder, 'build'> & { reportsBuiltQuery?: boolean };
    onQueryChange?: (query: string, state: any) => void;
  }) => {
    // Like the real builder, a language flagged `reportsBuiltQuery` reports the query its rows
    // build whenever that query (or the language) changes.
    const ReactActual = jest.requireActual('react');
    const built = language?.build({
      searchExpression: '',
      filters: [],
      aggregations: [],
      groupBy: { fields: [] },
      ...initialState,
    });
    ReactActual.useEffect(() => {
      if (language?.reportsBuiltQuery && built !== undefined) onQueryChange?.(built, initialState);
    }, [built]);
    return (
      <div data-test-subj="pplBuilderStub">
        Builder
        <span data-test-subj="stubInitialState">{JSON.stringify(initialState)}</span>
        <span data-test-subj="stubProfileId">{profile?.id ?? 'none'}</span>
        <span data-test-subj="stubBuiltQuery">
          {/* Some tests seed a partial state; fill the rest so PPL's build can read it. */}
          {language?.build({
            searchExpression: '',
            filters: [],
            aggregations: [],
            groupBy: { fields: [] },
            ...initialState,
          })}
        </span>
        <button
          type="button"
          data-test-subj="stubAddPartialMetric"
          onClick={() =>
            // A fieldless metric compiles to nothing, so the emitted query is just
            // the search expression; the partial work lives only in state.
            onQueryChange?.('service="web-store"', {
              searchExpression: 'service="web-store"',
              aggregations: [{ id: 'ag-partial', fn: 'avg' }],
              groupBy: { fields: [] },
            })
          }
        >
          add partial metric
        </button>
      </div>
    );
  },
}));

// Surface whether the analyze props were passed through (vs. gated to `undefined`
// in visual builder mode).
jest.mock('../../../components/query_panel/query_panel_widgets', () => ({
  QueryPanelWidgets: ({
    onToggleAnalyze,
    modeToggle,
  }: {
    onToggleAnalyze?: () => void;
    modeToggle?: React.ReactNode;
  }) => (
    <div data-test-subj="query-panel-widgets">
      Widgets
      {onToggleAnalyze !== undefined && <span data-test-subj="widgets-analyze-enabled" />}
      {modeToggle}
    </div>
  ),
}));
jest.mock('../../../components/query_panel/query_panel_editor', () => ({
  ExploreQueryPanelEditor: () => <div data-test-subj="code-editor-stub">Code Editor</div>,
}));
jest.mock('../../../components/query_panel/query_panel_generated_query', () => ({
  QueryPanelGeneratedQuery: () => <div />,
}));
jest.mock('../../../components/query_panel/actions/ppl_execute_query_action', () => ({
  usePPLExecuteQueryAction: jest.fn(),
}));
// The action module builds PPL-lint-fix tool definitions from the data plugin at
// load time and registers/cleans up assistant actions on mount/unmount; neither
// is exercised here, so stub the hook.
jest.mock('../../../components/query_panel/actions/ppl_lint_fix_action', () => ({
  usePPLLintFixAction: jest.fn(),
}));
// Stubbed to a no-op thunk; the real action pulls in createHistogramConfigs
// (data plugin) at module load.
jest.mock('../../utils/state_management/actions/query_editor', () => ({
  onEditorRunActionCreator: jest.fn(() => () => {}),
}));
// Shared editor-text state so the Code round-trip is realistic: what the builder
// pushes via setEditorText is what getEditorText reads back.
const mockEditorText = { current: '' };
const mockSwitchEditorMode = jest.fn();
jest.mock('../../../application/hooks', () => ({
  useSetEditorTextWithQuery: () => jest.fn(),
  useEditorRef: () => ({ current: null }),
  useEditorText: () => () => mockEditorText.current,
  useEditorFocus: () => jest.fn(),
  useLanguageSwitch: () => mockSwitchEditorMode,
}));
jest.mock(
  '../../../application/hooks/editor_hooks/use_set_editor_text/use_set_editor_text',
  () => ({
    useSetEditorText: () => (text: string) => {
      mockEditorText.current = text;
    },
  })
);

const makeStore = (
  query: string,
  savedSearch?: string,
  language = 'PPL',
  dataset: Record<string, string> = { id: '1', title: 'logs' }
) =>
  configureStore({
    reducer: { query: queryReducer, queryEditor: queryEditorReducer, legacy: legacyReducer },
    preloadedState: {
      query: { query, language, dataset },
      legacy: { savedSearch },
    } as any,
  });

/** Mirrors the shape `useStreamingStatus` reads: streaming progress under the results cacheKey. */
const makeStreamingStore = (streaming?: Record<string, unknown>, loading = true) =>
  configureStore({
    reducer: { query: queryReducer, queryEditor: queryEditorReducer, legacy: legacyReducer },
    preloadedState: {
      query: { query: 'source = logs', language: 'PPL', dataset: { id: '1', title: 'logs' } },
      queryEditor: {
        queryStatusMap: loading ? { 'source = logs': { status: 'loading', streaming } } : {},
        overallQueryStatus: { status: loading ? 'loading' : 'ready' },
        promptModeIsAvailable: false,
        promptToQueryIsLoading: false,
        editorMode: 'single-query',
        lastExecutedPrompt: '',
      },
      legacy: {},
    } as any,
  });

const setupServices = () => {
  (useOpenSearchDashboards as jest.Mock).mockReturnValue({
    services: {
      uiSettings: { get: jest.fn() },
      data: {
        query: {
          queryString: {
            getQuery: mockGetQuery,
            setQuery: mockSetQuery,
            getInitialQueryByDataset: jest.fn(() => ({ query: 'source = logs' })),
          },
        },
      },
    },
  });
};

const renderPanel = (
  query: string,
  savedSearch?: string,
  props: React.ComponentProps<typeof LogsQueryPanel> = {}
) =>
  render(
    <Provider store={makeStore(query, savedSearch)}>
      <LogsQueryPanel {...props} />
    </Provider>
  );

describe('LogsQueryPanel', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    setupServices();
    mockEditorText.current = '';
    mockGetQuery.mockReturnValue({ query: '', language: 'PPL', dataset: { id: '1' } as any });
  });

  it('defaults a fresh query to code mode', () => {
    renderPanel('');
    expect(screen.getByTestId('code-editor-stub')).toBeInTheDocument();
    expect(screen.queryByTestId('pplBuilderStub')).not.toBeInTheDocument();
  });

  it('opens a parseable query in code mode', () => {
    renderPanel('source = logs service="web-store"');
    expect(screen.getByTestId('code-editor-stub')).toBeInTheDocument();
    expect(screen.queryByTestId('pplBuilderStub')).not.toBeInTheDocument();
  });

  it('opens an unparseable query in code mode', () => {
    renderPanel('source = logs | sort field');
    expect(screen.getByTestId('code-editor-stub')).toBeInTheDocument();
    expect(screen.queryByTestId('pplBuilderStub')).not.toBeInTheDocument();
  });

  it('can switch to Builder from Code for a representable query and back', () => {
    renderPanel('source = logs service="web-store"');
    expect(screen.getByTestId('code-editor-stub')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('pplBuilderModeToggle-builder'));
    expect(screen.getByTestId('pplBuilderStub')).toBeInTheDocument();
    expect(screen.queryByTestId('code-editor-stub')).not.toBeInTheDocument();

    fireEvent.click(screen.getByTestId('pplBuilderModeToggle-code'));
    expect(screen.getByTestId('code-editor-stub')).toBeInTheDocument();
    expect(screen.queryByTestId('pplBuilderStub')).not.toBeInTheDocument();
  });

  describe('Prompt option', () => {
    const renderWithPrompt = (available: boolean) => {
      const store = makeStore('source = logs service="web-store"');
      act(() => {
        store.dispatch(setPromptModeIsAvailable(available));
      });
      render(
        <Provider store={store}>
          <LogsQueryPanel />
        </Provider>
      );
    };

    it('hides the Prompt option when AI is not available', () => {
      renderWithPrompt(false);
      expect(screen.queryByTestId('pplBuilderModeToggle-prompt')).not.toBeInTheDocument();
    });

    it('shows the Prompt option and enters prompt mode when it is selected', () => {
      renderWithPrompt(true);
      expect(screen.getByTestId('pplBuilderModeToggle-prompt')).toBeInTheDocument();
      fireEvent.click(screen.getByTestId('seg-pplBuilderModeToggle-prompt'));
      expect(mockSwitchEditorMode).toHaveBeenCalledWith('prompt');
    });
  });

  // Renders the panel while a query is loading, optionally with the progress a source reported.
  const renderLoading = (progress?: QueryProgress) => {
    const store = makeStore('fields @message');
    act(() => {
      store.dispatch(
        setOverallQueryStatus({
          status: QueryExecutionStatus.LOADING,
          elapsedMs: undefined,
          startTime: Date.now(),
        })
      );
      store.dispatch(
        setIndividualQueryStatus({
          cacheKey: 'rows',
          status: { status: QueryExecutionStatus.LOADING, progress },
        })
      );
    });
    render(
      <Provider store={store}>
        <LogsQueryPanel />
      </Provider>
    );
  };

  it.each([
    [{ recordsMatched: 1200, recordsScanned: 50000 }, 'Scanning… 1,200 matched of 50,000 scanned'],
    [{ recordsMatched: 1200 }, 'Scanning… 1,200 matched'],
    [{ recordsScanned: 50000 }, 'Scanning… 50,000 scanned'],
  ])('shows the scan counts a source reports (%o)', (progress, label) => {
    renderLoading(progress);

    expect(screen.getByTestId('exploreQueryPanelScanProgress')).toHaveTextContent(label);
    // Announced to screen readers as it updates.
    const scan = screen.getByTestId('exploreQueryPanelScanProgress');
    expect(screen.getAllByRole('status')).toContain(scan);
    expect(scan).toHaveAttribute('aria-live', 'polite');
  });

  it.each([
    ['no progress', undefined],
    ['progress without counts', {}],
  ])('shows only the loading bar for %s', (_case, progress) => {
    renderLoading(progress);

    expect(screen.getByTestId('exploreQueryPanelIsLoading')).toBeInTheDocument();
    expect(screen.queryByTestId('exploreQueryPanelScanProgress')).not.toBeInTheDocument();
  });

  it("hides the Builder toggle for a source's language without visual builder support", () => {
    const registry = new SourceTypeRegistryService();
    registry.register({
      id: 'fake',
      label: 'Fake',
      datasetTypes: ['FAKE'],
      flavors: [ExploreFlavor.Logs],
      resolveDefaultDataset: async () => undefined,
      languageSettings: { FakeQL: {} },
    });
    setSourceTypeRegistry(registry);
    try {
      render(
        <Provider
          store={makeStore('fields @message', undefined, 'FakeQL', {
            id: 'fake-1',
            title: 'fake',
            type: 'FAKE',
          })}
        >
          <LogsQueryPanel />
        </Provider>
      );
      expect(screen.getByTestId('code-editor-stub')).toBeInTheDocument();
      expect(screen.queryByTestId('pplBuilderModeToggle-builder')).not.toBeInTheDocument();
    } finally {
      setSourceTypeRegistry(new SourceTypeRegistryService());
    }
  });

  describe("a source's own visual builder translation", () => {
    // FakeQL's builder shows only the "Search for" text: `find <text>`.
    const fakeVisualBuilder: SourceTypeVisualBuilder = {
      build: (state) => `find ${state.searchExpression}`,
      parse: (query) => {
        const match = query.match(/^find (.*)$/);
        return {
          canBuild: !!match,
          state: {
            searchExpression: match?.[1] ?? '',
            filters: [],
            aggregations: [],
            groupBy: { fields: [] },
          },
        };
      },
      aggregationColumn: () => null,
      filterText: () => null,
    };

    const renderFakeQL = (query: string) =>
      render(
        <Provider
          store={makeStore(query, undefined, 'FakeQL', {
            id: 'fake-1',
            title: 'fake',
            type: 'FAKE',
          })}
        >
          <LogsQueryPanel />
        </Provider>
      );

    beforeEach(() => {
      const registry = new SourceTypeRegistryService();
      registry.register({
        id: 'fake',
        label: 'Fake',
        datasetTypes: ['FAKE'],
        flavors: [ExploreFlavor.Logs],
        resolveDefaultDataset: async () => undefined,
        languageSettings: { FakeQL: { visualBuilder: fakeVisualBuilder } },
      });
      setSourceTypeRegistry(registry);
    });

    afterEach(() => setSourceTypeRegistry(new SourceTypeRegistryService()));

    const registerFake = (visualBuilder: SourceTypeVisualBuilder) => {
      const registry = new SourceTypeRegistryService();
      registry.register({
        id: 'fake',
        label: 'Fake',
        datasetTypes: ['FAKE'],
        flavors: [ExploreFlavor.Logs],
        resolveDefaultDataset: async () => undefined,
        languageSettings: { FakeQL: { visualBuilder } },
      });
      setSourceTypeRegistry(registry);
    };
    const renderFakeQLWithPageProfile = (query: string) =>
      render(
        <Provider
          store={makeStore(query, undefined, 'FakeQL', {
            id: 'fake-1',
            title: 'fake',
            type: 'FAKE',
          })}
        >
          <LogsQueryPanel builderProfile={{ id: 'page' } as any} />
        </Provider>
      );

    it("uses the page's profile when the source brings none", () => {
      renderFakeQLWithPageProfile('find error');
      fireEvent.click(screen.getByTestId('pplBuilderModeToggle-builder'));
      expect(screen.getByTestId('stubProfileId')).toHaveTextContent('page');
    });

    it("uses the source's own profile in place of the page's", () => {
      registerFake({ ...fakeVisualBuilder, profile: { id: 'source' } as any });
      renderFakeQLWithPageProfile('find error');
      fireEvent.click(screen.getByTestId('pplBuilderModeToggle-builder'));
      expect(screen.getByTestId('stubProfileId')).toHaveTextContent('source');
    });

    it('uses no profile when the source says null', () => {
      registerFake({ ...fakeVisualBuilder, profile: null });
      renderFakeQLWithPageProfile('find error');
      fireEvent.click(screen.getByTestId('pplBuilderModeToggle-builder'));
      expect(screen.getByTestId('stubProfileId')).toHaveTextContent('none');
    });

    it('opens the builder with the query as the translation reads it', () => {
      renderFakeQL('find error');
      fireEvent.click(screen.getByTestId('pplBuilderModeToggle-builder'));

      expect(screen.getByTestId('pplBuilderStub')).toBeInTheDocument();
      expect(JSON.parse(screen.getByTestId('stubInitialState').textContent ?? '')).toEqual(
        expect.objectContaining({ searchExpression: 'error' })
      );
      // The builder is handed the translation, so it writes FakeQL rather than PPL.
      expect(screen.getByTestId('stubBuiltQuery')).toHaveTextContent('find error');
    });

    it('re-reads the query in a new language instead of rewriting it, when only the language changes', () => {
      // Two languages whose builders report the query their rows build, as the real one does.
      const prefixed = (prefix: string): SourceTypeVisualBuilder =>
        ({
          ...fakeVisualBuilder,
          build: (state) => `${prefix} ${state.searchExpression}`,
          parse: (query) => ({
            ...fakeVisualBuilder.parse(query.replace(new RegExp(`^${prefix} `), 'find ')),
            canBuild: query.startsWith(`${prefix} `),
          }),
          reportsBuiltQuery: true,
        }) as SourceTypeVisualBuilder;
      const registry = new SourceTypeRegistryService();
      registry.register({
        id: 'fake',
        label: 'Fake',
        datasetTypes: ['FAKE'],
        flavors: [ExploreFlavor.Logs],
        resolveDefaultDataset: async () => undefined,
        languageSettings: {
          FakeQL: { visualBuilder: prefixed('find') },
          OtherQL: { visualBuilder: prefixed('other') },
        },
      });
      setSourceTypeRegistry(registry);
      const store = makeStore('find error', undefined, 'FakeQL', {
        id: 'fake-1',
        title: 'fake',
        type: 'FAKE',
      });
      render(
        <Provider store={store}>
          <LogsQueryPanel />
        </Provider>
      );
      fireEvent.click(screen.getByTestId('pplBuilderModeToggle-builder'));
      mockSetQuery.mockClear();

      // Same text, another language: OtherQL can't read `find error`, so Code, with the text kept.
      act(() => {
        store.dispatch(setQueryState({ ...store.getState().query, language: 'OtherQL' }));
      });

      expect(screen.queryByTestId('pplBuilderStub')).not.toBeInTheDocument();
      expect(screen.getByTestId('code-editor-stub')).toBeInTheDocument();
      expect(mockSetQuery).not.toHaveBeenCalled();
    });

    it("disables the Builder option for a query the translation can't read", () => {
      // Valid PPL, but not FakeQL's builder syntax.
      renderFakeQL('source = logs service="web-store"');

      expect(screen.getByTestId('pplBuilderModeToggle-builder')).toBeDisabled();
    });
  });

  it('disables the Builder option for an unrepresentable query in Code mode', () => {
    renderPanel('source = logs | sort field');
    expect(screen.getByTestId('code-editor-stub')).toBeInTheDocument();
    expect(screen.getByTestId('pplBuilderModeToggle-builder')).toBeDisabled();
  });

  it('preserves partial builder work across a Code round-trip when the code is unedited', () => {
    renderPanel('service="web-store"');
    fireEvent.click(screen.getByTestId('pplBuilderModeToggle-builder'));
    expect(screen.getByTestId('pplBuilderStub')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('stubAddPartialMetric'));

    // Toggle to Code and back WITHOUT editing the code.
    fireEvent.click(screen.getByTestId('pplBuilderModeToggle-code'));
    fireEvent.click(screen.getByTestId('pplBuilderModeToggle-builder'));

    // The preserved state is restored verbatim; a re-parse would drop the metric.
    const initial = JSON.parse(screen.getByTestId('stubInitialState').textContent || '{}');
    expect(initial.aggregations).toEqual([{ id: 'ag-partial', fn: 'avg' }]);
  });

  it('preserves partial work when Monaco returns the same query with a trailing newline / CRLF', () => {
    renderPanel('service="web-store"');
    fireEvent.click(screen.getByTestId('pplBuilderModeToggle-builder'));
    fireEvent.click(screen.getByTestId('stubAddPartialMetric'));
    fireEvent.click(screen.getByTestId('pplBuilderModeToggle-code'));

    // A trailing newline / CRLF from Monaco must NOT count as an edit: the
    // preserved snapshot should still be restored rather than lossily re-parsed.
    mockEditorText.current = 'service="web-store"\r\n';
    fireEvent.click(screen.getByTestId('pplBuilderModeToggle-builder'));

    const initial = JSON.parse(screen.getByTestId('stubInitialState').textContent || '{}');
    expect(initial.aggregations).toEqual([{ id: 'ag-partial', fn: 'avg' }]);
  });

  it('re-parses (dropping partial work) when the code was edited before switching back', () => {
    renderPanel('service="web-store"');
    fireEvent.click(screen.getByTestId('pplBuilderModeToggle-builder'));
    fireEvent.click(screen.getByTestId('stubAddPartialMetric'));
    fireEvent.click(screen.getByTestId('pplBuilderModeToggle-code'));

    // Edited code no longer matches the builder's output, so it is authoritative:
    // the preserved snapshot is dropped in favor of re-parsing.
    mockEditorText.current = 'service="web-store" | stats count()';
    fireEvent.click(screen.getByTestId('pplBuilderModeToggle-builder'));

    const initial = JSON.parse(screen.getByTestId('stubInitialState').textContent || '{}');
    expect(initial.aggregations).toEqual([{ id: expect.any(String), fn: 'count' }]);
  });

  describe('analyze mode gating', () => {
    const noop = () => {};

    it('reports code mode via onModeChange when opening a query', () => {
      const onModeChange = jest.fn();
      // Every query now opens in code mode.
      renderPanel('source = logs | sort field', undefined, { onModeChange });
      expect(onModeChange).toHaveBeenLastCalledWith(true);
    });

    it('reports the mode change when toggling between code and builder', () => {
      const onModeChange = jest.fn();
      renderPanel('source = logs service="web-store"', undefined, { onModeChange });
      // Opens in code mode.
      expect(onModeChange).toHaveBeenLastCalledWith(true);

      fireEvent.click(screen.getByTestId('pplBuilderModeToggle-builder'));
      expect(onModeChange).toHaveBeenLastCalledWith(false);

      fireEvent.click(screen.getByTestId('pplBuilderModeToggle-code'));
      expect(onModeChange).toHaveBeenLastCalledWith(true);
    });

    const analyzeStub = (enabled = true) =>
      ({
        enabled,
        isOpen: false,
        hasResult: false,
        isLoading: false,
        result: undefined,
        isShown: false,
        toggle: jest.fn(),
        refresh: jest.fn(),
        close: jest.fn(),
      }) as React.ComponentProps<typeof LogsQueryPanel>['analyze'];

    it('no longer puts Inspect query in the top row: it is in the footer', () => {
      renderPanel('source = logs | sort field', undefined, { analyze: analyzeStub() });
      expect(screen.queryByTestId('widgets-analyze-enabled')).not.toBeInTheDocument();
    });

    it('shows the status footer with Inspect query in code mode and in the visual builder', () => {
      const analyze = analyzeStub();
      renderPanel('source = logs service="web-store"', undefined, { analyze });
      expect(screen.getByTestId('exploreQueryStatus')).toBeInTheDocument();
      expect(screen.getByTestId('exploreAnalyzeButton')).toBeInTheDocument();
      fireEvent.click(screen.getByTestId('exploreAnalyzeButton'));
      // Code mode: the page analyzes the query it holds.
      expect(analyze!.toggle).toHaveBeenLastCalledWith(undefined);

      fireEvent.click(screen.getByTestId('pplBuilderModeToggle-builder'));
      expect(screen.getByTestId('exploreQueryStatus')).toBeInTheDocument();
      fireEvent.click(screen.getByTestId('exploreAnalyzeButton'));
      // Builder mode: the builder's draft is handed over.
      expect(analyze!.toggle).toHaveBeenLastCalledWith(expect.any(String));
    });

    it('keeps the status line, without Inspect query, when the analyze flag is off', () => {
      renderPanel('source = logs | sort field', undefined, { analyze: analyzeStub(false) });
      expect(screen.getByTestId('exploreQueryStatus')).toBeInTheDocument();
      expect(screen.queryByTestId('exploreAnalyzeButton')).not.toBeInTheDocument();
    });

    it('keeps the status line when there is no analyze at all', () => {
      renderPanel('source = logs | sort field');
      expect(screen.getByTestId('exploreQueryStatus')).toBeInTheDocument();
      expect(screen.queryByTestId('exploreAnalyzeButton')).not.toBeInTheDocument();
    });
  });

  describe('loading indicator', () => {
    it('replaces the generic loading bar with streaming progress while polling', () => {
      render(
        <Provider
          store={makeStreamingStore({
            isPolling: true,
            fractionDone: 0.42,
            total: 100,
            rowsFetched: 10,
          })}
        >
          <LogsQueryPanel />
        </Provider>
      );

      expect(screen.getByTestId('exploreQueryPanelStreamingProgress')).toBeInTheDocument();
      expect(screen.queryByTestId('exploreQueryPanelIsLoading')).not.toBeInTheDocument();
      expect(screen.getByTestId('exploreStreamingAnnouncer')).toHaveTextContent(
        'Query running, 25% done'
      );
    });

    it('keeps the streaming bar when the engine reports no fraction', () => {
      render(
        <Provider
          store={makeStreamingStore({
            isPolling: true,
            fractionDone: -1,
            total: 100,
            rowsFetched: 10,
          })}
        >
          <LogsQueryPanel />
        </Provider>
      );

      expect(screen.getByTestId('exploreQueryPanelStreamingProgress')).toBeInTheDocument();
      expect(screen.queryByTestId('exploreQueryPanelIsLoading')).not.toBeInTheDocument();
    });

    it('uses the generic loading bar when no streaming query is in flight', () => {
      render(
        <Provider store={makeStreamingStore(undefined, true)}>
          <LogsQueryPanel />
        </Provider>
      );

      expect(screen.getByTestId('exploreQueryPanelIsLoading')).toBeInTheDocument();
      expect(screen.queryByTestId('exploreQueryPanelStreamingProgress')).not.toBeInTheDocument();
    });

    it('shows no bar at all once nothing is loading', () => {
      render(
        <Provider store={makeStreamingStore(undefined, false)}>
          <LogsQueryPanel />
        </Provider>
      );

      expect(screen.queryByTestId('exploreQueryPanelIsLoading')).not.toBeInTheDocument();
      expect(screen.queryByTestId('exploreQueryPanelStreamingProgress')).not.toBeInTheDocument();
    });
  });
});
