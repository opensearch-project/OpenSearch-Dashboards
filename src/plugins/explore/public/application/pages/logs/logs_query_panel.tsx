/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useMemo } from 'react';
import { i18n } from '@osd/i18n';
import { useSelector, useDispatch } from 'react-redux';
import { EuiFlexGroup, EuiFlexItem, EuiPanel, EuiProgress, EuiText } from '@elastic/eui';
import { useOpenSearchDashboards } from '../../../../../opensearch_dashboards_react/public';
import { ExploreServices } from '../../../types';
import { QueryPanelWidgets } from '../../../components/query_panel/query_panel_widgets';
import { ExploreQueryPanelEditor } from '../../../components/query_panel/query_panel_editor';
import { QueryPanelGeneratedQuery } from '../../../components/query_panel/query_panel_generated_query';
import { usePPLExecuteQueryAction } from '../../../components/query_panel/actions/ppl_execute_query_action';
import { usePPLLintFixAction } from '../../../components/query_panel/actions/ppl_lint_fix_action';
import {
  useEditorFocus,
  useEditorRef,
  useEditorText,
  useLanguageSwitch,
  useSetEditorTextWithQuery,
} from '../../../application/hooks';
import { usePageStreamingStatus } from '../../../components/streaming/use_streaming_status';
import {
  StreamingAnnouncer,
  StreamingProgressBar,
} from '../../../components/streaming/streaming_progress';
import { useSetEditorText } from '../../../application/hooks/editor_hooks/use_set_editor_text/use_set_editor_text';
import {
  selectIsLoading,
  selectIsPromptEditorMode,
  selectPromptModeIsAvailable,
  selectPromptToQueryIsLoading,
  selectDataset,
  selectQueryLanguage,
  selectQueryProgress,
  selectIsQueryEditorDirty,
  selectFoldBuilderAfterRun,
  selectOverallQueryStatus,
  selectQueryString,
} from '../../../application/utils/state_management/selectors';
import {
  EditorMode,
  QueryExecutionStatus,
  QueryProgress,
} from '../../../application/utils/state_management/types';
import {
  setFoldBuilderAfterRun,
  setIsQueryEditorDirty,
} from '../../../application/utils/state_management/slices/query_editor/query_editor_slice';
import { onEditorRunActionCreator } from '../../../application/utils/state_management/actions/query_editor';
import { PPLBuilder } from './ppl_builder';
import type { BuilderProfile } from './ppl_builder/profile';
import { pplVisualBuilder, resolveVisualBuilder } from './ppl_builder/visual_builder_language';
import { ModeButtonGroup } from './ppl_builder/mode_button_group';
import { useBuilderMode } from './ppl_builder/use_builder_mode';
import { usePromptModeToggle } from './ppl_builder/use_prompt_mode_toggle';
import { QueryStatusFooter } from '../../../components/analyze/query_status_footer';
import { getLanguageTitle } from '../../../components/analyze/language_title';
import type { AnalyzeQuery } from '../../../components/analyze/use_analyze_query';
import { useBuilderCollapse } from './ppl_builder/use_builder_collapse';
import '../../../components/query_panel/query_panel.scss';

// Counts a progressive source reports while it is still scanning, as a
// "scanning… N records matched" line.
const scanProgressLabel = ({ recordsMatched, recordsScanned }: QueryProgress): string | null => {
  if (typeof recordsMatched === 'number' && typeof recordsScanned === 'number') {
    return i18n.translate('explore.logsQueryPanel.scanProgressMatchedScanned', {
      defaultMessage: 'Scanning… {matched} matched of {scanned} scanned',
      values: {
        matched: recordsMatched.toLocaleString(),
        scanned: recordsScanned.toLocaleString(),
      },
    });
  }
  if (typeof recordsMatched === 'number') {
    return i18n.translate('explore.logsQueryPanel.scanProgressMatched', {
      defaultMessage: 'Scanning… {matched} matched',
      values: { matched: recordsMatched.toLocaleString() },
    });
  }
  if (typeof recordsScanned === 'number') {
    return i18n.translate('explore.logsQueryPanel.scanProgressScanned', {
      defaultMessage: 'Scanning… {scanned} scanned',
      values: { scanned: recordsScanned.toLocaleString() },
    });
  }
  // Progress with no counts adds nothing over the bar itself.
  return null;
};

/**
 * Logs query panel with a PPL visual builder / code toggle.
 *
 * The QueryStringManager draft (NOT Redux) is the working source of truth while
 * editing — mirroring `MetricsQueryPanel`. Builder edits deliberately do NOT
 * dispatch `setQueryState`: the Redux query string is the results cacheKey (see
 * `useTabResults`), so mutating it per keystroke re-keys results and blanks the
 * table/histogram until the next run.
 */
interface LogsQueryPanelProps {
  /** Inspect query (PPL analyze), shown in the footer in every mode. Absent when it is off. */
  analyze?: AnalyzeQuery;
  // Reports the live editor mode up, so the page can size the panel to the builder.
  onModeChange?: (isCode: boolean) => void;
  /** Tells the page when the builder is folded to its summary, so the panel can follow it. */
  onCollapsedChange?: (collapsed: boolean) => void;
  // Workspace setting: allow only the visual builder. Code is used solely as a
  // read-only fallback for queries the builder can't represent; the Code/Builder
  // toggle and AI generation are hidden.
  builderOnlyMode?: boolean;
  // Curates the builder for the page's data (Logs, Traces). A source whose visual builder brings
  // its own profile (or null, for none) uses that instead.
  builderProfile?: BuilderProfile;
}

export const LogsQueryPanel: React.FC<LogsQueryPanelProps> = ({
  analyze,
  onModeChange,
  onCollapsedChange,
  builderOnlyMode = false,
  builderProfile,
}) => {
  const { services } = useOpenSearchDashboards<ExploreServices>();
  const dispatch = useDispatch();
  const queryIsLoading = useSelector(selectIsLoading);
  const promptToQueryIsLoading = useSelector(selectPromptToQueryIsLoading);
  const isLoading = queryIsLoading || promptToQueryIsLoading;
  const { streaming, isPolling: isStreaming } = usePageStreamingStatus();
  const isPromptMode = useSelector(selectIsPromptEditorMode);
  const reduxQuery = useSelector(selectQueryString);
  const queryProgress = useSelector(selectQueryProgress);
  // Changes each time a query finishes, so the builder asks its language for fields again (a
  // source can learn fields from results). Null while a query runs.
  const overallQueryStatus = useSelector(selectOverallQueryStatus);
  const foldBuilderAfterRun = useSelector(selectFoldBuilderAfterRun);
  const isQueryEditorDirty = useSelector(selectIsQueryEditorDirty);
  const fieldsRefreshKey =
    overallQueryStatus?.status === QueryExecutionStatus.LOADING
      ? null
      : `${overallQueryStatus?.status}:${overallQueryStatus?.startTime ?? ''}`;
  const scanProgress = queryProgress ? scanProgressLabel(queryProgress) : null;
  // The builder writes the query's language: PPL, or a source's own translation. Languages with
  // neither are code-only: the Builder toggle is hidden and the editor stays in Code mode.
  const queryLanguage = useSelector(selectQueryLanguage);
  const queryDataset = useSelector(selectDataset);
  const visualBuilder = useMemo(
    () => resolveVisualBuilder(queryLanguage, queryDataset),
    [queryLanguage, queryDataset]
  );
  const isCodeOnlyLanguage = !visualBuilder;
  // A code-only language never shows the builder, so PPL only stands in for it.
  const builderLanguage = visualBuilder ?? pplVisualBuilder;
  const editorRef = useEditorRef();
  const getEditorText = useEditorText();
  const setEditorTextWithQuery = useSetEditorTextWithQuery();
  const setEditorText = useSetEditorText();
  usePPLExecuteQueryAction(setEditorTextWithQuery);
  usePPLLintFixAction(setEditorTextWithQuery);

  const { queryString } = services.data.query;

  const markEditorDirty = useCallback(() => dispatch(setIsQueryEditorDirty(true)), [dispatch]);

  const {
    mode,
    showBuilder,
    builderKey,
    builderState,
    mountedBuilderLanguage,
    builderQueryRef,
    onBuilderChange,
    handleModeChange,
    builderDisabled,
    modeToggleTooltip,
  } = useBuilderMode({
    language: builderLanguage,
    reduxQuery,
    isPromptMode,
    isCodeOnlyLanguage,
    builderOnlyMode,
    editor: { editorRef, getEditorText, setEditorText },
    queryString,
    onDraftChange: markEditorDirty,
  });
  // The source's own curation when it has one (null: none at all), else the page's. Read from the
  // language the builder is mounted with, which switches a render after the query's language.
  const profile =
    mountedBuilderLanguage.profile !== undefined
      ? (mountedBuilderLanguage.profile ?? undefined)
      : builderProfile;

  // Report the live editor mode up, so the page can size the panel to the builder.
  // The builder collapses to a summary when a run finishes, and opens when it is clicked.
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
    onCollapsedChange?.(collapsed);
  }, [collapsed, onCollapsedChange]);
  // Prompt is the third choice of the Code / Builder toggle, and the one the Ask AI link was.
  const promptModeIsAvailable = useSelector(selectPromptModeIsAvailable);
  const focusOnEditor = useEditorFocus();
  const switchEditorMode = useLanguageSwitch();
  const { prompt: promptOption, onChange: onModeToggleChange } = usePromptModeToggle({
    handleModeChange,
    isPromptMode,
    promptAvailable: promptModeIsAvailable && !builderOnlyMode,
    enterPrompt: () => {
      setTimeout(focusOnEditor);
      switchEditorMode(EditorMode.Prompt);
    },
    leavePrompt: () => switchEditorMode(EditorMode.Query),
  });
  const isCodeMode = !showBuilder;
  useEffect(() => {
    onModeChange?.(isCodeMode);
  }, [isCodeMode, onModeChange]);

  // In builder-only mode, code is only ever the read-only fallback for a query
  // the builder can't represent, so the editor is never editable.
  const editors = (
    <div className="exploreQueryPanel__editorsWrapper">
      <ExploreQueryPanelEditor
        readOnly={builderOnlyMode}
        readOnlyTooltip={
          builderOnlyMode
            ? i18n.translate('explore.logsQueryPanel.readOnlyCodeTooltip', {
                defaultMessage:
                  'This query cannot be shown in the query builder and is read-only. Start a new query to edit.',
              })
            : undefined
        }
      />
      <QueryPanelGeneratedQuery />
    </div>
  );

  // Cmd/Ctrl+Enter runs the current draft. The execution layer
  // (`addPPLSourceClause`) supplies the source clause when the query lacks one.
  const handleRun = useCallback(() => {
    // @ts-expect-error TS2345 TODO(ts-error): fixme
    dispatch(onEditorRunActionCreator(services, builderQueryRef.current, { foldBuilder: true }));
    analyze?.refresh(builderQueryRef.current);
  }, [dispatch, services, builderQueryRef, analyze]);

  return (
    <EuiPanel paddingSize="s" borderRadius="none" className="exploreQueryPanel">
      <EuiFlexGroup
        className="exploreQueryPanel__widgetsRow"
        gutterSize="none"
        alignItems="center"
        responsive={false}
      >
        <EuiFlexItem>
          <QueryPanelWidgets
            hideAskAI={builderOnlyMode}
            askAIInModeToggle={!isCodeOnlyLanguage}
            builderOnly={builderOnlyMode}
            modeToggle={
              !builderOnlyMode && !isCodeOnlyLanguage ? (
                <ModeButtonGroup
                  mode={mode}
                  onChange={onModeToggleChange}
                  builderDisabled={builderDisabled && !isPromptMode}
                  tooltip={modeToggleTooltip}
                  prompt={promptOption}
                />
              ) : undefined
            }
          />
        </EuiFlexItem>
      </EuiFlexGroup>

      {/* `editors` must stay in ONE reconciliation slot across prompt and code
          modes: remounting `<QueryPanelEditor/>` mid-type drops the AI prompt and
          the query never runs. `showBuilder` is already false in prompt mode. */}
      <EuiFlexGroup
        className="exploreQueryPanel__contentRow"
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
              fieldsRefreshKey={fieldsRefreshKey}
              onQueryChange={onBuilderChange}
              onRun={handleRun}
              profile={profile}
              collapsed={collapsed}
              onExpand={expand}
              // Esc folds it back, unless the query was changed since it ran.
              onFoldBack={() => {
                if (!isQueryEditorDirty) foldBack();
              }}
            />
          ) : (
            editors
          )}
        </EuiFlexItem>
      </EuiFlexGroup>

      {/* The line stays whether or not Inspect query is on: edited / up to date is the builder's. */}
      <QueryStatusFooter
        language={getLanguageTitle(queryString, queryLanguage)}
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
        // page analyzes the query it holds, as it always did.
        onInspect={() => analyze?.toggle(showBuilder ? builderQueryRef.current : undefined)}
      />

      {isStreaming ? (
        <StreamingProgressBar streaming={streaming} />
      ) : (
        isLoading && (
          <>
            {/* Indeterminate: a polling source reports what it scanned, not what's left. */}
            <EuiProgress
              size="xs"
              color="accent"
              position="absolute"
              data-test-subj="exploreQueryPanelIsLoading"
            />
            {scanProgress && (
              <EuiText
                size="xs"
                color="subdued"
                role="status"
                aria-live="polite"
                data-test-subj="exploreQueryPanelScanProgress"
              >
                {scanProgress}
              </EuiText>
            )}
          </>
        )
      )}
      <StreamingAnnouncer streaming={streaming} />
    </EuiPanel>
  );
};
