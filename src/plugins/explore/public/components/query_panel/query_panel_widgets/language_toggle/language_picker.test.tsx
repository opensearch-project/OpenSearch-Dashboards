/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { LanguagePicker, LanguagePickerProps } from './language_picker';
import { EditorMode } from '../../../../application/utils/state_management/types';
import {
  SourceTypeDefinition,
  SourceTypeRegistryService,
  setSourceTypeRegistry,
} from '../../../../services/source_type_registry';

jest.mock('../../../../services/services', () => ({
  getServices: () => ({
    docLinks: {
      links: {
        noDocumentation: {
          sqlPplIndex: { base: 'https://docs.test/', ppl: 'https://docs.test/ppl' },
        },
      },
    },
    data: {
      query: {
        queryString: {
          getLanguageService: () => ({
            getLanguage: (id: string) => (id === 'PPL' ? { title: 'PPL' } : undefined),
          }),
          getDatasetService: () => ({ getType: () => undefined }),
        },
      },
    },
  }),
}));

const OTHER_DATASET = { id: 'other', title: 'other', type: 'OTHER_TYPE' };

describe('LanguagePicker', () => {
  let registry: SourceTypeRegistryService;
  let other: SourceTypeDefinition;

  const renderPicker = (props: Partial<LanguagePickerProps> = {}) => {
    const allProps: LanguagePickerProps = {
      isOpen: true,
      onToggle: jest.fn(),
      onClose: jest.fn(),
      sourceTypes: registry.getAll(),
      getSourceTypeLabel: (sourceType) => `${sourceType.label} label`,
      onSelectSourceType: jest.fn(),
      activeDataset: undefined,
      languages: ['PPL', 'other_language'],
      language: 'PPL',
      isPromptMode: false,
      showAI: true,
      onSelectLanguage: jest.fn(),
      onSelectEditorMode: jest.fn(),
      ...props,
    };
    render(<LanguagePicker {...allProps} />);
    return allProps;
  };

  beforeEach(() => {
    registry = new SourceTypeRegistryService();
    other = {
      id: 'other',
      label: 'Other',
      icon: 'otherIcon',
      datasetTypes: ['OTHER_TYPE'],
      resolveDefaultDataset: async () => undefined,
      languageSettings: { other_language: { label: 'Other language' } },
    };
    registry.register(other);
    setSourceTypeRegistry(registry);
  });

  it('is controlled: the caller opens and closes it', () => {
    const props = renderPicker({ isOpen: false });
    expect(screen.queryByRole('group', { name: 'Source type' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByTestId('queryPanelFooterLanguageToggle'));
    expect(props.onToggle).toHaveBeenCalledTimes(1);
    // Still closed until the caller says otherwise.
    expect(screen.queryByRole('group', { name: 'Source type' })).not.toBeInTheDocument();
  });

  it("names the sources with the caller's labels, in the column and the languages' title", () => {
    renderPicker({ activeDataset: OTHER_DATASET, language: 'other_language' });
    expect(screen.getByTestId('queryPanelFooterSourceType-OpenSearch')).toHaveTextContent(
      'OpenSearch label'
    );
    expect(screen.getByTestId('queryPanelFooterSourceType-Other')).toHaveTextContent('Other label');
    expect(
      screen.getByRole('group', { name: 'Query language for Other label' })
    ).toBeInTheDocument();
    // The active source's own icon, and its name for the language on the pill.
    expect(screen.getByTestId('queryPanelFooterSourceTypeIcon')).toHaveAttribute(
      'data-euiicon-type',
      'otherIcon'
    );
    expect(screen.getByTestId('queryPanelFooterLanguageToggle')).toHaveTextContent(
      'Other language'
    );
  });

  it('shows a single source as the selected, non-interactive entry', () => {
    renderPicker({ sourceTypes: registry.getAll().slice(0, 1) });
    const entry = screen.getByTestId('queryPanelFooterSourceType-OpenSearch');
    expect(entry.tagName).not.toBe('BUTTON');
    expect(entry).toHaveAttribute('aria-current', 'true');
  });

  it('reports picks of another source or language, and ignores the current ones', () => {
    const props = renderPicker();
    fireEvent.click(screen.getByTestId('queryPanelFooterSourceType-OpenSearch'));
    fireEvent.click(screen.getByTestId('queryPanelFooterLanguageToggle-PPL'));
    expect(props.onSelectSourceType).not.toHaveBeenCalled();
    expect(props.onSelectLanguage).not.toHaveBeenCalled();
    expect(props.onSelectEditorMode).not.toHaveBeenCalled();

    fireEvent.click(screen.getByTestId('queryPanelFooterSourceType-Other'));
    expect(props.onSelectSourceType).toHaveBeenCalledWith(other);
    fireEvent.click(screen.getByTestId('queryPanelFooterLanguageToggle-other_language'));
    expect(props.onSelectLanguage).toHaveBeenCalledWith('other_language');
    fireEvent.click(screen.getByTestId('queryPanelFooterLanguageToggle-AI'));
    expect(props.onSelectEditorMode).toHaveBeenCalledWith(EditorMode.Prompt);
  });

  it('returns to query mode when the current language is picked in prompt mode', () => {
    const props = renderPicker({ isPromptMode: true });
    expect(screen.getByTestId('queryPanelFooterLanguageToggle')).toHaveTextContent('AI');
    expect(screen.getByTestId('queryPanelFooterLanguageToggle-AI')).toHaveAttribute(
      'aria-current',
      'true'
    );
    // No documentation link in prompt mode.
    expect(screen.queryByTestId('exploreQueryPanelLearnMore')).not.toBeInTheDocument();
    fireEvent.click(screen.getByTestId('queryPanelFooterLanguageToggle-PPL'));
    expect(props.onSelectEditorMode).toHaveBeenCalledWith(EditorMode.Query);
    expect(props.onSelectLanguage).not.toHaveBeenCalled();
  });

  it("links the active language's documentation", () => {
    renderPicker({ language: 'PPL' });
    const pplLink = screen.getByTestId('exploreQueryPanelLearnMore');
    expect(pplLink).toHaveTextContent('Learn more about PPL');
    expect(pplLink).toHaveAttribute('href', 'https://docs.test/ppl');
    cleanup();

    renderPicker({ activeDataset: OTHER_DATASET, language: 'other_language' });
    const otherLink = screen.getByTestId('exploreQueryPanelLearnMore');
    expect(otherLink).toHaveTextContent('Learn more about Other language');
    expect(otherLink).toHaveAttribute('href', 'https://docs.test/');
  });

  it('leaves the AI chip out unless asked for', () => {
    renderPicker({ showAI: false });
    expect(screen.queryByTestId('queryPanelFooterLanguageToggle-AI')).not.toBeInTheDocument();
    expect(screen.getByTestId('exploreQueryPanelLearnMore')).toBeInTheDocument();
  });
});
