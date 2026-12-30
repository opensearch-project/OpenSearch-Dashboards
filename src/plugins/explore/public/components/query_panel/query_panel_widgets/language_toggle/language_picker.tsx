/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { useMemo } from 'react';
import { EuiIcon, EuiPopover, htmlIdGenerator } from '@elastic/eui';
import { i18n } from '@osd/i18n';
import classNames from 'classnames';
import type { Dataset } from '../../../../../../data/common';
import { EditorMode } from '../../../../application/utils/state_management/types';
import { getServices } from '../../../../services/services';
import {
  getSourceTypeRegistry,
  OPENSEARCH_SOURCE_TYPE_ID,
  SourceTypeDefinition,
} from '../../../../services/source_type_registry';
import { LanguageLearnMoreLink } from '../learn_more_link';
import './language_toggle.scss';

const promptOptionText = i18n.translate('explore.queryPanelFooter.languageToggle.promptOption', {
  defaultMessage: 'AI',
});

const sourceTypeSectionTitle = i18n.translate(
  'explore.queryPanelFooter.languageToggle.sourceTypeSectionTitle',
  {
    defaultMessage: 'Source type',
  }
);

const queryLanguageSectionTitle = i18n.translate(
  'explore.queryPanelFooter.languageToggle.queryLanguageSectionTitle',
  {
    defaultMessage: 'Query language',
  }
);

const queryLanguageForSourceSectionTitle = (source: string) =>
  i18n.translate('explore.queryPanelFooter.languageToggle.queryLanguageForSourceSectionTitle', {
    defaultMessage: 'Query language for {source}',
    values: { source },
  });

const openPickerAriaLabel = i18n.translate('explore.queryPanelFooter.languageToggle.ariaLabel', {
  defaultMessage: 'Select source type and query language',
});

export interface LanguagePickerProps {
  /** Whether the panel is open. */
  isOpen: boolean;
  /** The pill was clicked. */
  onToggle: () => void;
  /** Escape or a click outside the panel. */
  onClose: () => void;
  /** The "Source type" column, in order. With one entry it shows as the selected one. */
  sourceTypes: SourceTypeDefinition[];
  /** A source's name in the column and in the "Query language for ..." title. */
  getSourceTypeLabel: (sourceType: SourceTypeDefinition) => string;
  /** A source other than the active one was picked. */
  onSelectSourceType: (sourceType: SourceTypeDefinition) => void;
  /** The active dataset: its source is the selected one, and it names and describes the languages. */
  activeDataset?: Dataset;
  /** The language ids to offer, already narrowed to what the active dataset can run. */
  languages: string[];
  /** The active language id. */
  language: string;
  isPromptMode: boolean;
  /** Offers the AI chip (prompt mode). */
  showAI: boolean;
  /** A language other than the active one was picked. */
  onSelectLanguage: (languageId: string) => void;
  /** Query: the active language was picked in prompt mode. Prompt: the AI chip was picked. */
  onSelectEditorMode: (editorMode: EditorMode) => void;
}

/**
 * The query panel's source type and query language picker: a pill with the active source's icon
 * and language, which opens a "Source type" column and the languages of the active source. It
 * holds no query state: the caller passes the active dataset and language, the entries to offer,
 * and what to do on a pick. Explore's query panel drives it from its store (LanguageToggle), and
 * another editor can drive it from its own state.
 */
export const LanguagePicker = ({
  isOpen,
  onToggle,
  onClose,
  sourceTypes,
  getSourceTypeLabel,
  onSelectSourceType,
  activeDataset,
  languages: supportedLanguages,
  language,
  isPromptMode,
  showAI,
  onSelectLanguage: onLanguageClick,
  onSelectEditorMode: onItemClick,
}: LanguagePickerProps) => {
  const languageService = getServices().data.query.queryString.getLanguageService();

  const languageTitle = useMemo(() => {
    return getSourceTypeRegistry().getLanguageLabel(language, activeDataset);
  }, [language, activeDataset]);

  const activeSourceTypeId = getSourceTypeRegistry().getForDataset(activeDataset).id;

  const badgeLabel = isPromptMode ? promptOptionText : languageTitle;

  // A source that describes its languages (so e.g. OpenSearch SQL and another source's SQL read
  // differently) gets them as a list of rows, each with its name, tag and description, so they can
  // be compared before picking one. Otherwise they stay compact chips.
  const languageGuides = useMemo(
    () =>
      supportedLanguages.map((langId) => ({
        langId,
        guide: getSourceTypeRegistry().getLanguageGuide(langId, activeDataset),
      })),
    [supportedLanguages, activeDataset]
  );
  const describesLanguages = languageGuides.some(({ guide }) => !!guide.description || !!guide.tag);

  // A registered source's languages are introduced as that source's ("Query language for ...").
  const queryLanguageTitle = useMemo(() => {
    const registry = getSourceTypeRegistry();
    const activeSource = registry.getForDataset(activeDataset);
    return activeSource.id === OPENSEARCH_SOURCE_TYPE_ID
      ? queryLanguageSectionTitle
      : queryLanguageForSourceSectionTitle(getSourceTypeLabel(activeSource));
  }, [activeDataset, getSourceTypeLabel]);

  // The active source's icon, else the one its dataset type declares for the dataset picker.
  const triggerIcon = useMemo(() => {
    const registry = getSourceTypeRegistry();
    const sourceType = registry.get(activeSourceTypeId);
    if (sourceType?.icon) return sourceType.icon;
    const typeConfig = activeDataset
      ? getServices().data.query.queryString.getDatasetService().getType(activeDataset.type)
      : undefined;
    return (
      typeConfig?.meta?.icon?.type ?? registry.get(OPENSEARCH_SOURCE_TYPE_ID)?.icon ?? 'database'
    );
  }, [activeSourceTypeId, activeDataset]);

  // The two columns are labelled groups, so the section headings are announced
  // as the group name rather than as loose text before the controls.
  const sourceTypeTitleId = useMemo(() => htmlIdGenerator('exploreLanguagePickerSourceType')(), []);
  const queryLanguageTitleId = useMemo(
    () => htmlIdGenerator('exploreLanguagePickerQueryLanguage')(),
    []
  );

  const languageChips = useMemo(() => {
    // A chip is selected exactly when it is the mode the editor is already in.
    // Selection is announced with `aria-current` rather than by disabling the
    // chip: a disabled button is announced as unavailable rather than as the
    // current choice, and drops out of the tab order. Clicking the selected chip
    // remains a no-op, as it was when the chip was disabled.
    // `supportedLanguages` is already narrowed to the active dataset type's languages (by the
    // caller), so each source shows only the languages it can run.
    return supportedLanguages.map((langId) => {
      // The test subject keeps the registered title so it doesn't change with a source's label.
      const title = languageService.getLanguage(langId)?.title ?? langId;
      const label = getSourceTypeRegistry().getLanguageLabel(langId, activeDataset);
      const guide = languageGuides.find((g) => g.langId === langId)?.guide;
      const isSelected = !isPromptMode && langId === language;
      return (
        <button
          type="button"
          key={langId}
          onClick={() => {
            if (isSelected) return;
            // Same language, but the editor is in prompt mode: go back to query mode.
            if (langId === language) {
              onItemClick(EditorMode.Query);
            } else {
              onLanguageClick(langId);
            }
          }}
          aria-current={isSelected ? 'true' : undefined}
          className={classNames(
            describesLanguages ? 'exploreLanguagePicker__language' : 'exploreLanguagePicker__chip',
            {
              ['exploreLanguagePicker__language--selected']: describesLanguages && isSelected,
              ['exploreLanguagePicker__chip--selected']: !describesLanguages && isSelected,
            }
          )}
          data-test-subj={`queryPanelFooterLanguageToggle-${title}`}
        >
          {describesLanguages ? (
            <>
              <span className="exploreLanguagePicker__languageHeader">
                <span className="exploreLanguagePicker__languageName">{label}</span>
                {guide?.tag && (
                  <span
                    className="exploreLanguagePicker__languageTag"
                    data-test-subj={`queryPanelFooterLanguageTag-${title}`}
                  >
                    {guide.tag}
                  </span>
                )}
              </span>
              {guide?.description && (
                <span
                  className="exploreLanguagePicker__languageDescription"
                  data-test-subj={`queryPanelFooterLanguageRowDescription-${title}`}
                >
                  {guide.description}
                </span>
              )}
            </>
          ) : (
            label
          )}
        </button>
      );
    });
  }, [
    supportedLanguages,
    languageGuides,
    describesLanguages,
    languageService,
    isPromptMode,
    language,
    onItemClick,
    onLanguageClick,
    activeDataset,
  ]);

  const aiChip = useMemo(() => {
    if (!showAI) {
      return null;
    }

    return (
      <button
        type="button"
        onClick={() => {
          if (isPromptMode) return;
          onItemClick(EditorMode.Prompt);
        }}
        aria-current={isPromptMode ? 'true' : undefined}
        className={classNames('exploreLanguagePicker__chip', 'exploreLanguagePicker__chip--ai', {
          ['exploreLanguagePicker__chip--selected']: isPromptMode,
        })}
        data-test-subj="queryPanelFooterLanguageToggle-AI"
      >
        {promptOptionText}
      </button>
    );
  }, [showAI, isPromptMode, onItemClick]);

  return (
    // This div is needed to allow for the gradient styling
    <div className="exploreLanguagePicker">
      <EuiPopover
        button={
          <button
            type="button"
            onClick={onToggle}
            // A disclosure button: `aria-expanded` alone. `aria-haspopup` is
            // deliberately absent — its `true` value means "menu", and the panel
            // is a labelled group of buttons, not a menu with roving focus.
            aria-expanded={isOpen}
            aria-label={openPickerAriaLabel}
            data-test-subj="queryPanelFooterLanguageToggle"
            className={classNames('exploreLanguagePicker__trigger', {
              ['exploreLanguagePicker__trigger--aiMode']: isPromptMode,
              // Keep the hover outline while the popover is open, so moving the
              // pointer off the button and into the panel does not drop it.
              ['exploreLanguagePicker__trigger--open']: isOpen,
            })}
          >
            <EuiIcon type={triggerIcon} size="m" data-test-subj="queryPanelFooterSourceTypeIcon" />
            <span className="exploreLanguagePicker__triggerLabel">{badgeLabel}</span>
            <EuiIcon type="arrowDown" size="s" className="exploreLanguagePicker__triggerCaret" />
          </button>
        }
        isOpen={isOpen}
        closePopover={onClose}
        anchorPosition="downLeft"
        panelPaddingSize="none"
        hasArrow={false}
        // Without an arrow OuiPopover drops to an 8px gap, most of which the
        // open trigger's 3px halo eats, so the panel reads as touching the
        // pill. The extra 4px lands its top edge at the query editor below.
        offset={4}
        // Focus stays on the trigger. With the default focus trap the popover
        // focuses the first focusable child on open, so a chip the user did not
        // pick came up looking pre-highlighted. This branch of OuiPopover still
        // closes on Escape and on an outside click.
        ownFocus={false}
      >
        <div className="exploreLanguagePicker__panel">
          <div
            className="exploreLanguagePicker__section exploreLanguagePicker__section--sourceType"
            role="group"
            aria-labelledby={sourceTypeTitleId}
          >
            <div className="exploreLanguagePicker__sectionTitle" id={sourceTypeTitleId}>
              {sourceTypeSectionTitle}
            </div>
            {sourceTypes.length > 1 ? (
              sourceTypes.map((sourceType) => {
                const isSelected = sourceType.id === activeSourceTypeId;
                return (
                  <button
                    type="button"
                    key={sourceType.id}
                    onClick={() => {
                      if (isSelected) return;
                      onSelectSourceType(sourceType);
                    }}
                    aria-current={isSelected ? 'true' : undefined}
                    className={classNames('exploreLanguagePicker__sourceType', {
                      ['exploreLanguagePicker__sourceType--selected']: isSelected,
                    })}
                    data-test-subj={`queryPanelFooterSourceType-${sourceType.label}`}
                  >
                    {getSourceTypeLabel(sourceType)}
                  </button>
                );
              })
            ) : (
              // Only OpenSearch is available: render it as the selected, non-interactive entry
              // rather than a list with one choice.
              <div
                className="exploreLanguagePicker__sourceType exploreLanguagePicker__sourceType--selected"
                aria-current="true"
                data-test-subj={`queryPanelFooterSourceType-${sourceTypes[0]?.label}`}
              >
                {sourceTypes[0] && getSourceTypeLabel(sourceTypes[0])}
              </div>
            )}
          </div>
          <div
            className="exploreLanguagePicker__section"
            role="group"
            aria-labelledby={queryLanguageTitleId}
          >
            <div
              className="exploreLanguagePicker__sectionTitle exploreLanguagePicker__sectionTitle--flush"
              id={queryLanguageTitleId}
            >
              {queryLanguageTitle}
            </div>
            {describesLanguages ? (
              <>
                <div className="exploreLanguagePicker__languages">{languageChips}</div>
                {aiChip && <div className="exploreLanguagePicker__chips">{aiChip}</div>}
              </>
            ) : (
              // One wrapping row: the AI chip flows with the languages rather than being pinned
              // to its own line.
              <div className="exploreLanguagePicker__chips">
                {languageChips}
                {aiChip}
              </div>
            )}
            <LanguageLearnMoreLink
              language={language}
              isPromptMode={isPromptMode}
              dataset={activeDataset}
            />
          </div>
        </div>
      </EuiPopover>
    </div>
  );
};
