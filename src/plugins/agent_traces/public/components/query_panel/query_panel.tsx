/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { useSelector } from 'react-redux';
import { EuiPanel, EuiProgress } from '@elastic/eui';
import {
  ModeButtonGroup,
  QueryStatusFooter,
  getLanguageTitle,
  usePromptModeToggle,
} from '../../../../explore/public';
import type { AnalyzeQuery } from '../../../../explore/public';
import { useOpenSearchDashboards } from '../../../../opensearch_dashboards_react/public';
import { AgentTracesServices } from '../../types';
import { QueryPanelEditor } from './query_panel_editor';
import { QueryPanelWidgets } from './query_panel_widgets';
import {
  selectIsLoading,
  selectIsPromptEditorMode,
  selectIsQueryEditorDirty,
  selectOverallQueryStatus,
  selectPromptModeIsAvailable,
  selectPromptToQueryIsLoading,
  selectQueryLanguage,
} from '../../application/utils/state_management/selectors';
import { EditorMode } from '../../application/utils/state_management/types';
import { QueryPanelGeneratedQuery } from './query_panel_generated_query';
import { usePPLExecuteQueryAction } from './actions/ppl_execute_query_action';
import {
  useEditorFocus,
  useLanguageSwitch,
  useSetEditorTextWithQuery,
} from '../../application/hooks';
import './query_panel.scss';

const noop = () => {};

interface QueryPanelProps {
  /** Inspect query (PPL analyze) in the status line under the query. Absent when it is off. */
  analyze?: AnalyzeQuery;
}

const QueryPanel = ({ analyze }: QueryPanelProps) => {
  const queryIsLoading = useSelector(selectIsLoading);
  const promptToQueryIsLoading = useSelector(selectPromptToQueryIsLoading);
  const isLoading = queryIsLoading || promptToQueryIsLoading;

  const { services } = useOpenSearchDashboards<AgentTracesServices>();
  const isPromptMode = useSelector(selectIsPromptEditorMode);
  const queryLanguage = useSelector(selectQueryLanguage);
  const isQueryEditorDirty = useSelector(selectIsQueryEditorDirty);
  const overallQueryStatus = useSelector(selectOverallQueryStatus);
  const promptModeIsAvailable = useSelector(selectPromptModeIsAvailable);
  const focusOnEditor = useEditorFocus();
  const switchEditorMode = useLanguageSwitch();
  // Prompt is a choice of a Code / Prompt toggle, as it is beside the builder, and replaces the
  // Ask AI link. With no Prompt to choose there is nothing to toggle.
  const { prompt: promptOption, onChange: onModeToggleChange } = usePromptModeToggle({
    handleModeChange: noop,
    isPromptMode,
    promptAvailable: promptModeIsAvailable,
    enterPrompt: () => {
      setTimeout(focusOnEditor);
      switchEditorMode(EditorMode.Prompt);
    },
    leavePrompt: () => switchEditorMode(EditorMode.Query),
  });

  // Hook for updating editor text with query
  const setEditorTextWithQuery = useSetEditorTextWithQuery();

  // Register the PPL execute query action for assistant integration
  usePPLExecuteQueryAction(setEditorTextWithQuery);

  return (
    <EuiPanel paddingSize="s" borderRadius="none" className="agentTracesQueryPanel">
      <QueryPanelWidgets
        askAIInModeToggle
        modeToggle={
          promptOption ? (
            <ModeButtonGroup
              mode="code"
              onChange={onModeToggleChange}
              prompt={promptOption}
              hideBuilder
            />
          ) : undefined
        }
      />
      <div className="agentTracesQueryPanel__editorsWrapper">
        <QueryPanelEditor />
        <QueryPanelGeneratedQuery />
      </div>
      {analyze?.enabled && (
        <QueryStatusFooter
          language={getLanguageTitle(services.data.query.queryString, queryLanguage)}
          running={isLoading}
          edited={isQueryEditorDirty}
          ranAt={overallQueryStatus?.startTime}
          canInspect={String(queryLanguage).toLowerCase() === 'ppl' && !isPromptMode}
          inspectOpen={analyze.isOpen}
          onInspect={() => analyze.toggle()}
        />
      )}
      {isLoading && (
        <EuiProgress
          size="xs"
          color="accent"
          position="absolute"
          data-test-subj="agentTracesQueryPanelIsLoading"
        />
      )}
    </EuiPanel>
  );
};

export { QueryPanel };
