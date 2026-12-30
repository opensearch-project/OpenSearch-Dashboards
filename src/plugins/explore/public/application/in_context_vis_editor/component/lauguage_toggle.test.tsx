/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { LanguageToggle } from './lauguage_toggle';
import { EditorMode } from '../../utils/state_management/types';
import { useQueryBuilderState } from '../hooks/use_query_builder_state';
import { useEditorOperations } from '../hooks/use_editor_operations';
import { useOpenSearchDashboards } from '../../../../../opensearch_dashboards_react/public';
import {
  SourceTypeRegistryService,
  setSourceTypeRegistry,
} from '../../../services/source_type_registry';
import { ExploreFlavor } from '../../../../common';

jest.mock('../hooks/use_query_builder_state', () => ({ useQueryBuilderState: jest.fn() }));
jest.mock('../hooks/use_editor_operations', () => ({ useEditorOperations: jest.fn() }));
const mockSwitchSourceType = jest.fn();
jest.mock('../hooks/use_switch_source_type', () => ({
  useSwitchSourceType: () => mockSwitchSourceType,
}));
jest.mock('../../../../../opensearch_dashboards_react/public', () => ({
  ...jest.requireActual('../../../../../opensearch_dashboards_react/public'),
  useOpenSearchDashboards: jest.fn(),
}));
jest.mock('../query_builder/query_builder', () => ({
  SupportLanguageType: { ppl: 'PPL', promQL: 'PROMQL', ai: 'AI', sql: 'SQL' },
}));
// The query panel's picker reads the language titles and the docs links from Explore's services.
const mockGetServices = jest.fn();
jest.mock('../../../services/services', () => ({ getServices: () => mockGetServices() }));

const mockUpdateQueryEditorState = jest.fn();
const mockSwitchEditorMode = jest.fn();
const mockClearEditor = jest.fn();
const mockFocusEditor = jest.fn();

const buildQueryBuilderState = (options: Record<string, any> = {}, dataset?: object) => ({
  queryState: { query: '', language: options.languageType ?? 'PPL', dataset },
  queryEditorState: {
    languageType: 'PPL',
    editorMode: EditorMode.Query,
    promptModeIsAvailable: false,
    ...options,
  },
  queryBuilder: { updateQueryEditorState: mockUpdateQueryEditorState },
});

// A source type registered by another plugin, with its own dataset type and languages.
const SOURCE_DATASET = { id: 'my-dataset', title: 'my-dataset', type: 'MY_SOURCE_TYPE' };
const mockSupportedLanguages = jest.fn(() => ['my_language', 'my_other_language']);
// The registered titles of the built-in languages (the picker's test subjects use them).
const LANGUAGE_TITLES: Record<string, string> = { PPL: 'PPL', PROMQL: 'PromQL', SQL: 'SQL' };
const mockGetDatasetType = (type: string) =>
  type === 'MY_SOURCE_TYPE'
    ? { supportedLanguages: mockSupportedLanguages, meta: { icon: { type: 'myDatasetIcon' } } }
    : undefined;

let registry: SourceTypeRegistryService;
let sqlSupportEnabled: boolean;

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  sqlSupportEnabled = false;
  registry = new SourceTypeRegistryService();
  // Its language shows on the Logs tab only (the default on Logs), so its results don't chart.
  registry.register({
    id: 'my-source',
    label: 'My source',
    datasetTypes: ['MY_SOURCE_TYPE'],
    resolveDefaultDataset: async () => undefined,
    languageSettings: {
      my_language: { label: 'My Language' },
      my_other_language: { label: 'My Other Language' },
    },
  });
  setSourceTypeRegistry(registry);
  const data = {
    query: {
      queryString: {
        getDatasetService: () => ({ getType: mockGetDatasetType }),
        getLanguageService: () => ({
          getLanguage: (id: string) =>
            LANGUAGE_TITLES[id] ? { title: LANGUAGE_TITLES[id] } : undefined,
        }),
      },
    },
  };
  (useOpenSearchDashboards as jest.Mock).mockImplementation(() => ({
    services: { sqlSupportEnabled, data },
  }));
  mockGetServices.mockImplementation(() => ({
    data,
    docLinks: { links: { noDocumentation: { sqlPplIndex: { base: 'https://docs.test/' } } } },
  }));
  (useQueryBuilderState as jest.Mock).mockReturnValue(buildQueryBuilderState());
  (useEditorOperations as jest.Mock).mockReturnValue({
    switchEditorMode: mockSwitchEditorMode,
    clearEditor: mockClearEditor,
    focusEditor: mockFocusEditor,
  });
});

afterEach(() => {
  jest.useRealTimers();
});

const openPopover = () => {
  fireEvent.click(screen.getByTestId('queryPanelFooterLanguageToggle'));
};

describe('LanguageToggle', () => {
  it('renders the toggle button', () => {
    render(<LanguageToggle />);
    expect(screen.getByTestId('queryPanelFooterLanguageToggle')).toBeInTheDocument();
  });

  it('shows PPL label when language is PPL', () => {
    render(<LanguageToggle />);
    expect(screen.getByTestId('queryPanelFooterLanguageToggle')).toHaveTextContent('PPL');
  });

  it('shows PromQL label when language is PROMQL', () => {
    (useQueryBuilderState as jest.Mock).mockReturnValue(
      buildQueryBuilderState({ languageType: 'PROMQL' })
    );
    render(<LanguageToggle />);
    expect(screen.getByTestId('queryPanelFooterLanguageToggle')).toHaveTextContent('PromQL');
  });

  it('shows AI label when in prompt mode', () => {
    (useQueryBuilderState as jest.Mock).mockReturnValue(
      buildQueryBuilderState({ editorMode: EditorMode.Prompt })
    );
    render(<LanguageToggle />);
    expect(screen.getByTestId('queryPanelFooterLanguageToggle')).toHaveTextContent('AI');
  });

  it('opens popover on button click', () => {
    render(<LanguageToggle />);
    expect(screen.queryByTestId('queryPanelFooterLanguageToggle-PPL')).not.toBeInTheDocument();
    openPopover();
    expect(screen.getByTestId('queryPanelFooterLanguageToggle-PPL')).toBeInTheDocument();
    expect(screen.getByTestId('queryPanelFooterLanguageToggle-PromQL')).toBeInTheDocument();
  });

  it('does not show AI option when promptModeIsAvailable is false', () => {
    render(<LanguageToggle />);
    openPopover();
    expect(screen.queryByTestId('queryPanelFooterLanguageToggle-AI')).not.toBeInTheDocument();
  });

  it('shows AI option when promptModeIsAvailable is true', () => {
    (useQueryBuilderState as jest.Mock).mockReturnValue(
      buildQueryBuilderState({ promptModeIsAvailable: true })
    );
    render(<LanguageToggle />);
    openPopover();
    expect(screen.getByTestId('queryPanelFooterLanguageToggle-AI')).toBeInTheDocument();
  });

  it('disables PPL option when already on PPL', () => {
    render(<LanguageToggle />);
    openPopover();
    expect(screen.getByTestId('queryPanelFooterLanguageToggle-PPL')).toBeDisabled();
  });

  it('disables PromQL option when already on PROMQL', () => {
    (useQueryBuilderState as jest.Mock).mockReturnValue(
      buildQueryBuilderState({ languageType: 'PROMQL' })
    );
    render(<LanguageToggle />);
    openPopover();
    expect(screen.getByTestId('queryPanelFooterLanguageToggle-PromQL')).toBeDisabled();
  });

  it('disables AI option when already in prompt mode', () => {
    (useQueryBuilderState as jest.Mock).mockReturnValue(
      buildQueryBuilderState({ editorMode: EditorMode.Prompt, promptModeIsAvailable: true })
    );
    render(<LanguageToggle />);
    openPopover();
    expect(screen.getByTestId('queryPanelFooterLanguageToggle-AI')).toBeDisabled();
  });

  it('switches to PromQL and updates languageType when PromQL is clicked', () => {
    render(<LanguageToggle />);
    openPopover();
    fireEvent.click(screen.getByTestId('queryPanelFooterLanguageToggle-PromQL'));
    expect(mockSwitchEditorMode).toHaveBeenCalledWith(EditorMode.Query);
    expect(mockUpdateQueryEditorState).toHaveBeenCalledWith({ languageType: 'PROMQL' });
    expect(mockClearEditor).toHaveBeenCalled();
  });

  it('switches to prompt mode when AI is clicked', () => {
    (useQueryBuilderState as jest.Mock).mockReturnValue(
      buildQueryBuilderState({ promptModeIsAvailable: true })
    );
    render(<LanguageToggle />);
    openPopover();
    fireEvent.click(screen.getByTestId('queryPanelFooterLanguageToggle-AI'));
    expect(mockSwitchEditorMode).toHaveBeenCalledWith(EditorMode.Prompt);
    expect(mockUpdateQueryEditorState).not.toHaveBeenCalled();
  });

  it('focuses editor after language switch', async () => {
    render(<LanguageToggle />);
    openPopover();
    fireEvent.click(screen.getByTestId('queryPanelFooterLanguageToggle-PromQL'));
    await waitFor(() => jest.advanceTimersByTime(100));
    expect(mockFocusEditor).toHaveBeenCalledWith(true);
  });

  describe('on a registered source type dataset', () => {
    const renderForSource = (options: Record<string, any> = {}) => {
      (useQueryBuilderState as jest.Mock).mockReturnValue(
        buildQueryBuilderState({ languageType: 'my_language', ...options }, SOURCE_DATASET)
      );
      return render(<LanguageToggle />);
    };

    it("shows the source's label for the current language", () => {
      renderForSource();
      expect(screen.getByTestId('queryPanelFooterLanguageToggle')).toHaveTextContent('My Language');
    });

    it("lists the dataset type's languages instead of the built-in ones", () => {
      renderForSource({ promptModeIsAvailable: true });
      openPopover();
      expect(mockSupportedLanguages).toHaveBeenCalledWith(SOURCE_DATASET);
      expect(screen.getByTestId('queryPanelFooterLanguageToggle-my_language')).toHaveTextContent(
        'My Language'
      );
      expect(
        screen.getByTestId('queryPanelFooterLanguageToggle-my_other_language')
      ).toHaveTextContent('My Other Language');
      expect(screen.queryByTestId('queryPanelFooterLanguageToggle-PPL')).not.toBeInTheDocument();
      expect(screen.queryByTestId('queryPanelFooterLanguageToggle-PromQL')).not.toBeInTheDocument();
      expect(screen.queryByTestId('queryPanelFooterLanguageToggle-AI')).not.toBeInTheDocument();
    });

    it('marks the current language as current, as the query panel does', () => {
      renderForSource();
      openPopover();
      expect(screen.getByTestId('queryPanelFooterLanguageToggle-my_language')).toHaveAttribute(
        'aria-current',
        'true'
      );
      expect(
        screen.getByTestId('queryPanelFooterLanguageToggle-my_other_language')
      ).not.toHaveAttribute('aria-current');
      // Picking it again changes nothing.
      fireEvent.click(screen.getByTestId('queryPanelFooterLanguageToggle-my_language'));
      expect(mockUpdateQueryEditorState).not.toHaveBeenCalled();
    });

    it('switches to the chosen language id', () => {
      renderForSource();
      openPopover();
      fireEvent.click(screen.getByTestId('queryPanelFooterLanguageToggle-my_other_language'));
      expect(mockSwitchEditorMode).toHaveBeenCalledWith(EditorMode.Query);
      expect(mockClearEditor).toHaveBeenCalled();
      expect(mockUpdateQueryEditorState).toHaveBeenCalledWith({
        languageType: 'my_other_language',
      });
    });
  });

  it('keeps the built-in list on an OpenSearch dataset', () => {
    (useQueryBuilderState as jest.Mock).mockReturnValue(
      buildQueryBuilderState({}, { id: 'logs', title: 'logs', type: 'INDEX_PATTERN' })
    );
    render(<LanguageToggle />);
    openPopover();
    expect(screen.getByTestId('queryPanelFooterLanguageToggle-PPL')).toBeInTheDocument();
    expect(screen.getByTestId('queryPanelFooterLanguageToggle-PromQL')).toBeInTheDocument();
    expect(mockSupportedLanguages).not.toHaveBeenCalled();
  });

  describe('source types', () => {
    // A registered source whose language shows the Visualization tab, so the editor can chart it.
    const chartingSource = {
      id: 'charting-source',
      label: 'Charting source',
      datasetTypes: ['CHARTING_TYPE'],
      order: 10,
      icon: 'chartingIcon',
      resolveDefaultDataset: async () => undefined,
      languageSettings: {
        charting_language: { tabs: ['logs', 'explore_visualization_tab'] },
      },
    };

    // The editor's own menu: its context menu panels (the class is eui- or oui-prefixed by version).
    const PANEL = '.euiContextMenuPanel, .ouiContextMenuPanel';
    const menuPanels = () => Array.from(document.querySelectorAll<HTMLElement>(PANEL));
    const testSubjects = (container: Element, selector: string) =>
      Array.from(container.querySelectorAll(selector)).map((element) =>
        element.getAttribute('data-test-subj')
      );

    it('keeps its own language menu, as before, while OpenSearch is the only source that charts', () => {
      sqlSupportEnabled = true;
      (useQueryBuilderState as jest.Mock).mockReturnValue(
        buildQueryBuilderState({ promptModeIsAvailable: true })
      );
      render(<LanguageToggle />);
      // The badge, not the query panel's pill.
      const trigger = screen.getByTestId('queryPanelFooterLanguageToggle');
      expect(trigger.closest('.exploreLanguageToggle')).not.toBeNull();
      expect(document.querySelector('.exploreLanguagePicker')).toBeNull();
      expect(screen.queryByTestId('queryPanelFooterSourceTypeIcon')).not.toBeInTheDocument();
      openPopover();
      expect(screen.queryByText('Source type')).not.toBeInTheDocument();
      expect(screen.queryByText('Query language')).not.toBeInTheDocument();
      expect(screen.queryByTestId('queryPanelFooterSourceType-OpenSearch')).not.toBeInTheDocument();
      expect(screen.queryByTestId('queryPanelFooterSourceType-My source')).not.toBeInTheDocument();
      expect(screen.queryByTestId('exploreQueryPanelLearnMore')).not.toBeInTheDocument();
      // One panel with the language items only, in the order they had before source types.
      expect(menuPanels()).toHaveLength(1);
      expect(testSubjects(menuPanels()[0], 'button')).toEqual([
        'queryPanelFooterLanguageToggle-PPL',
        'queryPanelFooterLanguageToggle-PromQL',
        'queryPanelFooterLanguageToggle-SQL',
        'queryPanelFooterLanguageToggle-AI',
      ]);
      expect(mockSwitchSourceType).not.toHaveBeenCalled();
    });

    it('uses the query panel picker when a registered source charts', () => {
      registry.register(chartingSource);
      render(<LanguageToggle />);
      // The query panel's pill, with the active source's icon (OpenSearch without a dataset).
      const trigger = screen.getByTestId('queryPanelFooterLanguageToggle');
      expect(trigger.closest('.exploreLanguagePicker')).not.toBeNull();
      expect(trigger).toHaveAttribute('aria-expanded', 'false');
      expect(trigger).toHaveTextContent('PPL');
      expect(screen.getByTestId('queryPanelFooterSourceTypeIcon')).toHaveAttribute(
        'data-euiicon-type',
        'logoOpenSearch'
      );
      openPopover();
      expect(trigger).toHaveAttribute('aria-expanded', 'true');
      expect(menuPanels()).toHaveLength(0);
      // The two labelled columns: OpenSearch and the sources that chart, then OpenSearch's languages.
      const sourceGroup = screen.getByRole('group', { name: 'Source type' });
      const languageGroup = screen.getByRole('group', { name: 'Query language' });
      expect(testSubjects(sourceGroup, 'button')).toEqual([
        'queryPanelFooterSourceType-OpenSearch',
        'queryPanelFooterSourceType-Charting source',
      ]);
      expect(screen.getByTestId('queryPanelFooterSourceType-OpenSearch')).toHaveAttribute(
        'aria-current',
        'true'
      );
      expect(screen.getByTestId('queryPanelFooterSourceType-Charting source')).not.toHaveAttribute(
        'aria-current'
      );
      expect(testSubjects(languageGroup, 'button')).toEqual([
        'queryPanelFooterLanguageToggle-PPL',
        'queryPanelFooterLanguageToggle-PromQL',
      ]);
      expect(screen.getByTestId('queryPanelFooterLanguageToggle-PPL')).toHaveAttribute(
        'aria-current',
        'true'
      );
      expect(screen.getByTestId('exploreQueryPanelLearnMore')).toBeInTheDocument();
    });

    it("offers the AI chip with OpenSearch's languages, and switches modes as the menu does", () => {
      registry.register(chartingSource);
      (useQueryBuilderState as jest.Mock).mockReturnValue(
        buildQueryBuilderState({ promptModeIsAvailable: true })
      );
      render(<LanguageToggle />);
      openPopover();
      fireEvent.click(screen.getByTestId('queryPanelFooterLanguageToggle-AI'));
      expect(mockSwitchEditorMode).toHaveBeenCalledWith(EditorMode.Prompt);
      expect(mockUpdateQueryEditorState).not.toHaveBeenCalled();
    });

    it('goes back to query mode on the current language from prompt mode', () => {
      registry.register(chartingSource);
      (useQueryBuilderState as jest.Mock).mockReturnValue(
        buildQueryBuilderState({ editorMode: EditorMode.Prompt, promptModeIsAvailable: true })
      );
      render(<LanguageToggle />);
      expect(screen.getByTestId('queryPanelFooterLanguageToggle')).toHaveTextContent('AI');
      openPopover();
      expect(screen.getByTestId('queryPanelFooterLanguageToggle-AI')).toHaveAttribute(
        'aria-current',
        'true'
      );
      fireEvent.click(screen.getByTestId('queryPanelFooterLanguageToggle-PPL'));
      expect(mockSwitchEditorMode).toHaveBeenCalledWith(EditorMode.Query);
      expect(mockUpdateQueryEditorState).toHaveBeenCalledWith({ languageType: 'PPL' });
    });

    // Back to query mode in the active language itself, not in PPL: the picker's path for the
    // active chip goes through the language switch, not the built-in menu's items.
    it.each([
      ["a registered source's language", 'my_language', 'my_language', SOURCE_DATASET],
      ['PromQL', 'PROMQL', 'PromQL', undefined],
    ])(
      'goes back to query mode in the active language from prompt mode: %s',
      (_name, languageType, chipTitle, dataset) => {
        registry.register(chartingSource);
        (useQueryBuilderState as jest.Mock).mockReturnValue(
          buildQueryBuilderState(
            { languageType, editorMode: EditorMode.Prompt, promptModeIsAvailable: true },
            dataset
          )
        );
        render(<LanguageToggle />);
        openPopover();
        fireEvent.click(screen.getByTestId(`queryPanelFooterLanguageToggle-${chipTitle}`));
        expect(mockSwitchEditorMode).toHaveBeenCalledWith(EditorMode.Query);
        expect(mockUpdateQueryEditorState).toHaveBeenCalledTimes(1);
        expect(mockUpdateQueryEditorState).toHaveBeenCalledWith({ languageType });
        expect(mockSwitchEditorMode).not.toHaveBeenCalledWith(EditorMode.Prompt);
      }
    );

    it('switches to the picked source and closes the picker', () => {
      registry.register(chartingSource);
      render(<LanguageToggle />);
      openPopover();
      fireEvent.click(screen.getByTestId('queryPanelFooterSourceType-Charting source'));
      expect(mockSwitchSourceType).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'charting-source' })
      );
      expect(screen.getByTestId('queryPanelFooterLanguageToggle')).toHaveAttribute(
        'aria-expanded',
        'false'
      );
      // Only the switch changes the editor; the language handlers stay untouched.
      expect(mockUpdateQueryEditorState).not.toHaveBeenCalled();
      expect(mockSwitchEditorMode).not.toHaveBeenCalled();
    });

    it("introduces a registered source's languages as the source's, with its icon", () => {
      registry.register(chartingSource);
      (useQueryBuilderState as jest.Mock).mockReturnValue(
        buildQueryBuilderState({ languageType: 'my_language' }, SOURCE_DATASET)
      );
      render(<LanguageToggle />);
      // My source sets no icon of its own: its dataset type's.
      expect(screen.getByTestId('queryPanelFooterSourceTypeIcon')).toHaveAttribute(
        'data-euiicon-type',
        'myDatasetIcon'
      );
      openPopover();
      expect(
        screen.getByRole('group', { name: 'Query language for My source' })
      ).toBeInTheDocument();
    });

    it("offers OpenSearch on a registered source's dataset, and keeps the active source listed", () => {
      registry.register(chartingSource);
      (useQueryBuilderState as jest.Mock).mockReturnValue(
        buildQueryBuilderState({ languageType: 'my_language' }, SOURCE_DATASET)
      );
      render(<LanguageToggle />);
      openPopover();
      // My source doesn't chart, but it is the active one.
      expect(screen.getByTestId('queryPanelFooterSourceType-My source')).toHaveAttribute(
        'aria-current',
        'true'
      );
      expect(screen.getByTestId('queryPanelFooterSourceType-OpenSearch')).not.toHaveAttribute(
        'aria-current'
      );
      expect(screen.getByTestId('queryPanelFooterSourceType-Charting source')).not.toHaveAttribute(
        'aria-current'
      );
      // The source's own languages are listed below.
      expect(screen.getByTestId('queryPanelFooterLanguageToggle-my_language')).toBeInTheDocument();
      expect(screen.queryByTestId('queryPanelFooterLanguageToggle-PPL')).not.toBeInTheDocument();
      // The active source can't be picked again.
      fireEvent.click(screen.getByTestId('queryPanelFooterSourceType-My source'));
      expect(mockSwitchSourceType).not.toHaveBeenCalled();
      fireEvent.click(screen.getByTestId('queryPanelFooterSourceType-OpenSearch'));
      expect(mockSwitchSourceType).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'opensearch' })
      );
    });

    it('names each source as on the flavor the editor charts it on', () => {
      registry.register({
        ...chartingSource,
        // Charted on Metrics, where it has a name of its own.
        flavors: [ExploreFlavor.Metrics],
        flavorLabels: { [ExploreFlavor.Metrics]: 'Charting metrics' },
        languageSettings: { charting_language: {} },
      });
      render(<LanguageToggle />);
      openPopover();
      expect(screen.getByTestId('queryPanelFooterSourceType-Charting source')).toHaveTextContent(
        'Charting metrics'
      );
    });
  });
});
