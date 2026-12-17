/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { useSelector } from 'react-redux';
import { EuiPanel, EuiProgress } from '@elastic/eui';
import { ExploreQueryPanelEditor } from './query_panel_editor';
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
import { useEditorFocus, useLanguageSwitch } from '../../application/hooks';
import { ModeButtonGroup } from '../../application/pages/logs/ppl_builder/mode_button_group';
import { usePromptModeToggle } from '../../application/pages/logs/ppl_builder/use_prompt_mode_toggle';
import { QueryStatusFooter } from '../analyze/query_status_footer';
import { getLanguageTitle } from '../analyze/language_title';
import { useOpenSearchDashboards } from '../../../../opensearch_dashboards_react/public';
import type { ExploreServices } from '../../types';
import type { AnalyzeQuery } from '../analyze/use_analyze_query';
import { QueryPanelGeneratedQuery } from './query_panel_generated_query';
import { usePPLExecuteQueryAction } from './actions/ppl_execute_query_action';
import { usePPLLintFixAction } from './actions/ppl_lint_fix_action';
import { useSetEditorTextWithQuery } from '../../application/hooks';
import { usePageStreamingStatus } from '../streaming/use_streaming_status';
import { StreamingAnnouncer, StreamingProgressBar } from '../streaming/streaming_progress';
import './query_panel.scss';

interface QueryPanelProps {
  /**
   * Inspect query (PPL analyze) in the status line under the query, and Prompt in the mode toggle
   * in place of the Ask AI link: the pages without a visual builder get the same as the ones with.
   */
  analyze?: AnalyzeQuery;
  /** Offers Prompt as a choice of the Code / Prompt toggle, and drops the Ask AI link. */
  promptInModeToggle?: boolean;
  analyzeIsOpen?: boolean;
  onToggleAnalyze?: () => void;
  hasAnalyzeResult?: boolean;
}

const noop = () => {};

const QueryPanel = ({
  analyze,
  promptInModeToggle,
  analyzeIsOpen,
  onToggleAnalyze,
  hasAnalyzeResult,
}: QueryPanelProps) => {
  const queryIsLoading = useSelector(selectIsLoading);
  const promptToQueryIsLoading = useSelector(selectPromptToQueryIsLoading);
  const isLoading = queryIsLoading || promptToQueryIsLoading;
  const { streaming, isPolling: isStreaming } = usePageStreamingStatus();

  const { services } = useOpenSearchDashboards<ExploreServices>();
  const isPromptMode = useSelector(selectIsPromptEditorMode);
  const queryLanguage = useSelector(selectQueryLanguage);
  const isQueryEditorDirty = useSelector(selectIsQueryEditorDirty);
  const overallQueryStatus = useSelector(selectOverallQueryStatus);
  const promptModeIsAvailable = useSelector(selectPromptModeIsAvailable);
  const focusOnEditor = useEditorFocus();
  const switchEditorMode = useLanguageSwitch();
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
  // With no Prompt to choose there is nothing to toggle, so the toggle is not shown.
  const showModeToggle = Boolean(promptInModeToggle && promptOption);

  // Hook for updating editor text with query
  const setEditorTextWithQuery = useSetEditorTextWithQuery();

  // Register the PPL execute query action for assistant integration
  usePPLExecuteQueryAction(setEditorTextWithQuery);
  usePPLLintFixAction(setEditorTextWithQuery);

  return (
    <EuiPanel paddingSize="s" borderRadius="none" className="exploreQueryPanel">
      <QueryPanelWidgets
        analyzeIsOpen={analyzeIsOpen}
        onToggleAnalyze={onToggleAnalyze}
        hasAnalyzeResult={hasAnalyzeResult}
        askAIInModeToggle={promptInModeToggle}
        modeToggle={
          showModeToggle ? (
            <ModeButtonGroup
              mode="code"
              onChange={onModeToggleChange}
              prompt={promptOption}
              hideBuilder
            />
          ) : undefined
        }
      />
      <div className="exploreQueryPanel__editorsWrapper">
        <ExploreQueryPanelEditor />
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
      {isStreaming ? (
        <StreamingProgressBar streaming={streaming} />
      ) : (
        isLoading && (
          <EuiProgress
            size="xs"
            color="accent"
            position="absolute"
            data-test-subj="exploreQueryPanelIsLoading"
          />
        )
      )}
      <StreamingAnnouncer streaming={streaming} />
    </EuiPanel>
  );
};

export { QueryPanel };
