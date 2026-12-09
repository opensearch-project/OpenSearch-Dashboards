/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { EuiFlexGroup, EuiFlexItem, EuiPanel, EuiProgress } from '@elastic/eui';
import {
  ModeButtonGroup,
  PPLBuilder,
  pplVisualBuilder,
  QueryStatusFooter,
  getLanguageTitle,
  usePromptModeToggle,
  useBuilderCollapse,
  useBuilderMode,
} from '../../../../explore/public';
import type { AnalyzeQuery } from '../../../../explore/public';
import { AGENT_TRACES_PROFILE } from '../../application/query_builder/agent_traces_profile';
import { useOpenSearchDashboards } from '../../../../opensearch_dashboards_react/public';
import { AgentTracesServices } from '../../types';
import { QueryPanelEditor } from './query_panel_editor';
import { QueryPanelWidgets } from './query_panel_widgets';
import { QueryPanelGeneratedQuery } from './query_panel_generated_query';
import { usePPLExecuteQueryAction } from './actions/ppl_execute_query_action';
import {
  useEditorFocus,
  useEditorRef,
  useEditorText,
  useLanguageSwitch,
  useSetEditorText,
  useSetEditorTextWithQuery,
} from '../../application/hooks';
import { useDatasetContext } from '../../application/context';
import {
  selectIsLoading,
  selectIsQueryEditorDirty,
  selectFoldBuilderAfterRun,
  selectOverallQueryStatus,
  selectPromptModeIsAvailable,
  selectQueryLanguage,
  selectIsPromptEditorMode,
  selectPromptToQueryIsLoading,
  selectQueryString,
} from '../../application/utils/state_management/selectors';
import {
  setFoldBuilderAfterRun,
  setIsQueryEditorDirty,
} from '../../application/utils/state_management/slices/query_editor/query_editor_slice';
import { EditorMode, QueryExecutionStatus } from '../../application/utils/state_management/types';
import { onEditorRunActionCreator } from '../../application/utils/state_management/actions/query_editor';
import './query_panel.scss';

/**
 * Agent Traces query panel with the Code / Builder toggle, behind
 * `explore.agentTracesQueryBuilder.enabled`. The mode and draft handling is Explore's
 * `useBuilderMode`, the same as the Logs and Traces pages, driven by this plugin's own editor hooks.
 */
interface QueryBuilderPanelProps {
  /** Reports whether the builder (not the code editor) is on screen, so the container can fit it. */
  onBuilderActiveChange?: (active: boolean) => void;
  /** Tells the page when the builder is folded to its summary, so the panel can follow it. */
  onBuilderCollapsedChange?: (collapsed: boolean) => void;
  /** Inspect query (PPL analyze), shown in the footer in every mode. Absent when it is off. */
  analyze?: AnalyzeQuery;
}

export const QueryBuilderPanel: React.FC<QueryBuilderPanelProps> = ({
  onBuilderActiveChange,
  onBuilderCollapsedChange,
  analyze,
}) => {
  const { services } = useOpenSearchDashboards<AgentTracesServices>();
  const dispatch = useDispatch();
  const { dataset } = useDatasetContext();
  const queryIsLoading = useSelector(selectIsLoading);
  const promptToQueryIsLoading = useSelector(selectPromptToQueryIsLoading);
  const isLoading = queryIsLoading || promptToQueryIsLoading;
  const isPromptMode = useSelector(selectIsPromptEditorMode);
  const reduxQuery = useSelector(selectQueryString);
  const queryLanguage = useSelector(selectQueryLanguage);
  const isQueryEditorDirty = useSelector(selectIsQueryEditorDirty);

  const editorRef = useEditorRef();
  const getEditorText = useEditorText();
  const setEditorText = useSetEditorText();
  const setEditorTextWithQuery = useSetEditorTextWithQuery();
  usePPLExecuteQueryAction(setEditorTextWithQuery);

  const markEditorDirty = useCallback(() => dispatch(setIsQueryEditorDirty(true)), [dispatch]);

  const {
    showBuilder,
    builderKey,
    builderState,
    mode,
    mountedBuilderLanguage,
    builderQueryRef,
    onBuilderChange,
    handleModeChange,
    builderDisabled,
    modeToggleTooltip,
  } = useBuilderMode({
    language: pplVisualBuilder,
    reduxQuery,
    isPromptMode,
    isCodeOnlyLanguage: false,
    editor: { editorRef, getEditorText, setEditorText },
    queryString: services.data.query.queryString,
    onDraftChange: markEditorDirty,
  });

  useEffect(() => {
    onBuilderActiveChange?.(showBuilder);
  }, [showBuilder, onBuilderActiveChange]);

  // The builder collapses to a summary when a run finishes, and opens when it is clicked.
  const overallQueryStatus = useSelector(selectOverallQueryStatus);
  const foldBuilderAfterRun = useSelector(selectFoldBuilderAfterRun);
  const { collapsed, expand, foldBack } = useBuilderCollapse(
    isLoading,
    // Only results fold it: a failed, stopped or replaced run leaves it open to be fixed.
    overallQueryStatus?.status === QueryExecutionStatus.READY ||
      overallQueryStatus?.status === QueryExecutionStatus.NO_RESULTS,
    showBuilder,
    foldBuilderAfterRun,
    () => dispatch(setFoldBuilderAfterRun(false))
  );

  useEffect(() => {
    onBuilderCollapsedChange?.(collapsed);
  }, [collapsed, onBuilderCollapsedChange]);

  // Prompt is the third choice of the Code / Builder toggle, and the one the Ask AI link was.
  const promptModeIsAvailable = useSelector(selectPromptModeIsAvailable);
  const focusOnEditor = useEditorFocus();
  const switchEditorMode = useLanguageSwitch();
  const { prompt: promptOption, onChange: onModeToggleChange } = usePromptModeToggle({
    handleModeChange,
    isPromptMode,
    promptAvailable: promptModeIsAvailable,
    enterPrompt: () => {
      setTimeout(focusOnEditor);
      switchEditorMode(EditorMode.Prompt);
    },
    leavePrompt: () => switchEditorMode(EditorMode.Query),
  });

  // Cmd/Ctrl+Enter runs the current draft.
  const handleRun = useCallback(() => {
    // @ts-expect-error TS2345 TODO(ts-error): fixme
    dispatch(onEditorRunActionCreator(services, builderQueryRef.current, { foldBuilder: true }));
    analyze?.refresh(builderQueryRef.current);
  }, [dispatch, services, builderQueryRef, analyze]);

  return (
    <EuiPanel paddingSize="s" borderRadius="none" className="agentTracesQueryPanel">
      <QueryPanelWidgets
        askAIInModeToggle
        modeToggle={
          <ModeButtonGroup
            mode={mode}
            onChange={onModeToggleChange}
            builderDisabled={builderDisabled && !isPromptMode}
            tooltip={modeToggleTooltip}
            prompt={promptOption}
          />
        }
      />
      <EuiFlexGroup
        className="agentTracesQueryPanel__contentRow"
        gutterSize="s"
        alignItems="flexStart"
        responsive={false}
      >
        <EuiFlexItem>
          {showBuilder ? (
            <PPLBuilder
              key={builderKey}
              initialState={builderState}
              language={mountedBuilderLanguage}
              datasetOverride={dataset}
              onQueryChange={onBuilderChange}
              onRun={handleRun}
              profile={AGENT_TRACES_PROFILE}
              collapsed={collapsed}
              onExpand={expand}
              // Esc folds it back, unless the query was changed since it ran.
              onFoldBack={() => {
                if (!isQueryEditorDirty) foldBack();
              }}
            />
          ) : (
            <div className="agentTracesQueryPanel__editorsWrapper">
              <QueryPanelEditor />
              <QueryPanelGeneratedQuery />
            </div>
          )}
        </EuiFlexItem>
      </EuiFlexGroup>
      {/* The line stays whether or not Inspect query is on: edited / up to date is the builder's. */}
      <QueryStatusFooter
        language={getLanguageTitle(services.data.query.queryString, queryLanguage)}
        running={isLoading}
        edited={isQueryEditorDirty}
        ranAt={overallQueryStatus?.startTime}
        canInspect={
          Boolean(analyze?.enabled) &&
          String(queryLanguage).toLowerCase() === 'ppl' &&
          !isPromptMode
        }
        inspectOpen={Boolean(analyze?.isOpen)}
        // The builder's draft is not held by the page, so it is handed over; in Code mode the
        // page analyzes the query it holds.
        onInspect={() => analyze?.toggle(showBuilder ? builderQueryRef.current : undefined)}
      />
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
