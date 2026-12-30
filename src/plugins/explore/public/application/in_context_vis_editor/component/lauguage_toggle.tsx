/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { EuiBetaBadge, EuiContextMenuItem, EuiContextMenuPanel, EuiPopover } from '@elastic/eui';
import { i18n } from '@osd/i18n';
import classNames from 'classnames';

import '../../../components/query_panel/query_panel_widgets/language_toggle/language_toggle.scss';
import { EditorMode } from '../../utils/state_management/types';
import { SupportLanguageType } from '../query_builder/query_builder';
import { useEditorOperations } from '../hooks/use_editor_operations';
import { useQueryBuilderState } from '../hooks/use_query_builder_state';
import { useSwitchSourceType } from '../hooks/use_switch_source_type';
import { LanguagePicker } from '../../../components/query_panel/query_panel_widgets/language_toggle/language_picker';
import { useOpenSearchDashboards } from '../../../../../opensearch_dashboards_react/public';
import { ExploreServices } from '../../../types';
import {
  getSourceTypeRegistry,
  OPENSEARCH_SOURCE_TYPE_ID,
  SourceTypeDefinition,
} from '../../../services/source_type_registry';

const promptOptionText = i18n.translate('explore.queryPanelFooter.languageToggle.promptOption', {
  defaultMessage: 'AI',
});

const promQLOptionText = i18n.translate('explore.queryPanelFooter.languageToggle.promQLOption', {
  defaultMessage: 'PromQL',
});

const pplOptionText = i18n.translate('explore.queryPanelFooter.languageToggle.pplOption', {
  defaultMessage: 'PPL',
});

const sqlOptionText = i18n.translate('explore.queryPanelFooter.languageToggle.sqlOption', {
  defaultMessage: 'SQL',
});

const getLanguageDisplayLabel = (languageType: SupportLanguageType): string => {
  switch (languageType) {
    case SupportLanguageType.promQL:
      return promQLOptionText;
    case SupportLanguageType.ppl:
      return pplOptionText;
    case SupportLanguageType.ai:
      return promptOptionText;
    case SupportLanguageType.sql:
      return sqlOptionText;
    default:
      return languageType;
  }
};

export const LanguageToggle = () => {
  const { services } = useOpenSearchDashboards<ExploreServices>();
  const [isPopoverOpen, setIsPopoverOpen] = useState(false);
  const { focusEditor, switchEditorMode } = useEditorOperations();
  const { queryBuilder, queryEditorState, queryState } = useQueryBuilderState();
  const dataset = queryState?.dataset;

  // A dataset owned by a registered source type offers that source's languages (as its dataset
  // type declares them) in place of the built-in list.
  const sourceLanguages = useMemo(() => {
    if (
      !dataset ||
      getSourceTypeRegistry().getForDataset(dataset).id === OPENSEARCH_SOURCE_TYPE_ID
    ) {
      return undefined;
    }
    const datasetType = services.data.query.queryString.getDatasetService().getType(dataset.type);
    return datasetType?.supportedLanguages(dataset) ?? [];
  }, [dataset, services]);

  const getLabel = useCallback(
    (languageType: SupportLanguageType) =>
      sourceLanguages && languageType !== SupportLanguageType.ai
        ? getSourceTypeRegistry().getLanguageLabel(languageType, dataset)
        : getLanguageDisplayLabel(languageType),
    [sourceLanguages, dataset]
  );

  const [languageLabel, setlanguageLabel] = useState<string>(
    getLabel(queryEditorState.languageType)
  );
  const { clearEditor } = useEditorOperations();

  const promptModeIsAvailable = queryEditorState.promptModeIsAvailable;
  const isPromptMode = queryEditorState.editorMode === EditorMode.Prompt;
  const language = queryEditorState.languageType;

  const onButtonClick = () => setIsPopoverOpen(!isPopoverOpen);
  const closePopover = useCallback(() => setIsPopoverOpen(false), []);

  useEffect(() => {
    const switchLanguage =
      queryEditorState.editorMode === EditorMode.Prompt
        ? SupportLanguageType.ai
        : queryEditorState.languageType;

    setlanguageLabel(getLabel(switchLanguage));
  }, [queryEditorState.editorMode, queryEditorState.languageType, getLabel]);

  const onLanguageItemClick = useCallback(
    async (option: string) => {
      closePopover();

      setlanguageLabel(option as SupportLanguageType);

      if (option === promptOptionText) {
        switchEditorMode(EditorMode.Prompt);
      } else {
        switchEditorMode(EditorMode.Query);

        let languageType: SupportLanguageType;

        if (option === promQLOptionText) {
          languageType = SupportLanguageType.promQL;
        } else if (option === pplOptionText) {
          languageType = SupportLanguageType.ppl;
        } else {
          languageType = SupportLanguageType.sql;
        }

        clearEditor();
        // Switching languages triggers a new query preparation in queryBuilder
        queryBuilder.updateQueryEditorState({
          languageType,
        });
      }

      setTimeout(() => focusEditor(true), 100);
    },
    [closePopover, focusEditor, switchEditorMode, clearEditor, queryBuilder]
  );

  // The source types to offer, as the query panel's "Source type" column does: OpenSearch, the
  // registered sources whose results the editor can chart, and the active one. With more than
  // OpenSearch, the editor uses the query panel's picker; with OpenSearch alone, its own language
  // menu, as before.
  const activeSourceTypeId = getSourceTypeRegistry().getForDataset(dataset).id;
  const sourceTypes = useMemo(() => {
    const registry = getSourceTypeRegistry();
    return registry
      .getAll()
      .filter(
        (sourceType) =>
          sourceType.id === OPENSEARCH_SOURCE_TYPE_ID ||
          sourceType.id === activeSourceTypeId ||
          registry.getVisualizationFlavor(sourceType) !== undefined
      );
  }, [activeSourceTypeId]);
  const offersSourceTypes = sourceTypes.length > 1;

  const switchSourceType = useSwitchSourceType();
  const onSourceTypeClick = useCallback(
    (sourceType: SourceTypeDefinition) => {
      closePopover();
      return switchSourceType(sourceType);
    },
    [closePopover, switchSourceType]
  );

  // Each source is named as on the flavor the editor charts it on.
  const getSourceTypeLabel = useCallback((sourceType: SourceTypeDefinition) => {
    const registry = getSourceTypeRegistry();
    return registry.getLabel(sourceType, registry.getVisualizationFlavor(sourceType));
  }, []);

  const onSourceLanguageClick = useCallback(
    (languageId: string) => {
      closePopover();
      switchEditorMode(EditorMode.Query);
      clearEditor();
      // Switching languages triggers a new query preparation in queryBuilder
      queryBuilder.updateQueryEditorState({ languageType: languageId as SupportLanguageType });
      setTimeout(() => focusEditor(true), 100);
    },
    [closePopover, focusEditor, switchEditorMode, clearEditor, queryBuilder]
  );

  const items = useMemo(() => {
    if (sourceLanguages) {
      return sourceLanguages.map((languageId) => (
        <EuiContextMenuItem
          key={languageId}
          onClick={() => onSourceLanguageClick(languageId)}
          disabled={!isPromptMode && language === languageId}
          data-test-subj={`queryPanelFooterLanguageToggle-${languageId}`}
        >
          {getSourceTypeRegistry().getLanguageLabel(languageId, dataset)}
        </EuiContextMenuItem>
      ));
    }

    const output = [
      <EuiContextMenuItem
        key={pplOptionText}
        onClick={() => onLanguageItemClick(pplOptionText)}
        disabled={!isPromptMode && language === 'PPL'}
        data-test-subj={`queryPanelFooterLanguageToggle-${pplOptionText}`}
      >
        {pplOptionText}
      </EuiContextMenuItem>,
      <EuiContextMenuItem
        key={promQLOptionText}
        onClick={() => onLanguageItemClick(promQLOptionText)}
        disabled={!isPromptMode && language === 'PROMQL'}
        data-test-subj={`queryPanelFooterLanguageToggle-${promQLOptionText}`}
      >
        {promQLOptionText}
      </EuiContextMenuItem>,
    ];

    if (services.sqlSupportEnabled) {
      output.push(
        <EuiContextMenuItem
          key={sqlOptionText}
          onClick={() => onLanguageItemClick(sqlOptionText)}
          disabled={!isPromptMode && language === 'SQL'}
          data-test-subj={`queryPanelFooterLanguageToggle-${sqlOptionText}`}
        >
          {sqlOptionText}
        </EuiContextMenuItem>
      );
    }

    // whether to display AI needs to check dataset first
    if (promptModeIsAvailable) {
      output.push(
        <EuiContextMenuItem
          key={promptOptionText}
          onClick={() => onLanguageItemClick(promptOptionText)}
          disabled={isPromptMode}
          data-test-subj={`queryPanelFooterLanguageToggle-${promptOptionText}`}
        >
          {promptOptionText}
        </EuiContextMenuItem>
      );
    }

    return output;
  }, [
    onLanguageItemClick,
    onSourceLanguageClick,
    isPromptMode,
    language,
    promptModeIsAvailable,
    services.sqlSupportEnabled,
    sourceLanguages,
    dataset,
  ]);

  // The picker's languages: the source's own, else the built-in ones the menu lists.
  const pickerLanguages = useMemo(
    () =>
      sourceLanguages ?? [
        SupportLanguageType.ppl,
        SupportLanguageType.promQL,
        ...(services.sqlSupportEnabled ? [SupportLanguageType.sql] : []),
      ],
    [sourceLanguages, services.sqlSupportEnabled]
  );
  // Picking the active language in prompt mode, or AI, does what the menu's items do.
  const onPickerEditorModeClick = useCallback(
    (editorMode: EditorMode) =>
      editorMode === EditorMode.Prompt
        ? onLanguageItemClick(promptOptionText)
        : onSourceLanguageClick(language),
    [onLanguageItemClick, onSourceLanguageClick, language]
  );

  if (offersSourceTypes) {
    return (
      <LanguagePicker
        isOpen={isPopoverOpen}
        onToggle={onButtonClick}
        onClose={closePopover}
        sourceTypes={sourceTypes}
        getSourceTypeLabel={getSourceTypeLabel}
        onSelectSourceType={onSourceTypeClick}
        activeDataset={dataset}
        languages={pickerLanguages}
        language={language}
        isPromptMode={isPromptMode}
        showAI={!!promptModeIsAvailable && !sourceLanguages}
        onSelectLanguage={onSourceLanguageClick}
        onSelectEditorMode={onPickerEditorModeClick}
      />
    );
  }

  return (
    // This div is needed to allow for the gradient styling
    <div className="exploreLanguageToggle">
      <EuiPopover
        button={
          <EuiBetaBadge
            onClick={onButtonClick}
            data-test-subj="queryPanelFooterLanguageToggle"
            className={classNames('exploreLanguageToggle__button', {
              ['exploreLanguageToggle__button--aiMode']: isPromptMode,
            })}
            label={languageLabel}
          />
        }
        isOpen={isPopoverOpen}
        closePopover={closePopover}
        anchorPosition="downCenter"
        panelPaddingSize="none"
      >
        <EuiContextMenuPanel size="s" items={items} />
      </EuiPopover>
    </div>
  );
};
