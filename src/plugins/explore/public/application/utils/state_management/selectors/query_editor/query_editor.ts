/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { createSelector } from '@reduxjs/toolkit';
import { RootState } from '../../store';
import { EditorMode, QueryExecutionStatus } from '../../types';

const selectState = (state: RootState) => state.queryEditor;

export const selectQueryStatusMap = createSelector([selectState], (state) => state.queryStatusMap);

export const selectQueryStatusMapByKey = createSelector(
  [selectQueryStatusMap, (_, cacheKey: string) => cacheKey],
  (statusMap, cacheKey) => statusMap[cacheKey]
);

/** Scan progress of the query streaming partial rows, if any. Only row queries stream. */
export const selectQueryProgress = createSelector([selectQueryStatusMap], (statusMap) => {
  for (const status of Object.values(statusMap)) {
    if (status?.progress) return status.progress;
  }
  return undefined;
});

export const selectOverallQueryStatus = createSelector(
  [selectState],
  (state) => state.overallQueryStatus
);

export const selectQueryStatus = selectOverallQueryStatus;

export const selectExecutionStatus = createSelector(
  [selectOverallQueryStatus],
  (overallStatus) => overallStatus.status
);

/**
 * Some query is still in flight. Read from the status map rather than the overall status, which
 * turns ERROR when one query fails while others run on.
 */
export const selectIsLoading = createSelector([selectQueryStatusMap], (statusMap) =>
  Object.values(statusMap).some((status) => status?.status === QueryExecutionStatus.LOADING)
);

export const selectPromptModeIsAvailable = createSelector(
  [selectState],
  (state) => state.promptModeIsAvailable
);

export const selectPromptToQueryIsLoading = createSelector(
  [selectState],
  (state) => state.promptToQueryIsLoading
);

export const selectSummaryAgentIsAvailable = createSelector(
  [selectState],
  (state) => state.summaryAgentIsAvailable
);

export const selectEditorMode = createSelector([selectState], (state) => state.editorMode);

export const selectIsPromptEditorMode = createSelector([selectEditorMode], (editorMode) => {
  return editorMode === EditorMode.Prompt;
});

export const selectLastExecutedPrompt = createSelector(
  [selectState],
  (state) => state.lastExecutedPrompt
);

export const selectLastExecutedTranslatedQuery = createSelector(
  [selectState],
  (state) => state.lastExecutedTranslatedQuery
);

export const selectDateRange = createSelector([selectState], (state) => state.dateRange);

export const selectQueryExecutionButtonStatus = createSelector(
  [selectState],
  (state) => state.queryExecutionButtonStatus
);

export const selectIsQueryEditorDirty = createSelector(
  [selectState],
  (state) => state.isQueryEditorDirty
);

/** The builder folds when the run in progress settles with results (see the slice). */
export const selectFoldBuilderAfterRun = createSelector([selectState], (state) => {
  return state.foldBuilderAfterRun;
});

export const selectHasUserInitiatedQuery = createSelector([selectState], (state) => {
  return state.hasUserInitiatedQuery;
});

/** A query the user started is still running, so the run control offers Stop. */
export const selectIsUserQueryRunning = createSelector(
  [selectIsLoading, selectHasUserInitiatedQuery],
  (isLoading, hasUserInitiatedQuery) => isLoading && hasUserInitiatedQuery
);
