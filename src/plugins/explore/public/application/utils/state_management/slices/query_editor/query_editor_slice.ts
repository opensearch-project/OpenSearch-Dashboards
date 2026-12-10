/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { createSlice, PayloadAction } from '@reduxjs/toolkit';
import { EditorMode, QueryExecutionStatus, QueryResultStatus } from '../../types';
import { DEFAULT_EDITOR_MODE } from '../../constants';

export type QueryExecutionButtonStatus = 'UPDATE' | 'REFRESH' | 'DISABLED';

export interface QueryStatusMap {
  [cacheKey: string]: QueryResultStatus;
}

export interface QueryEditorSliceState {
  queryStatusMap: QueryStatusMap;
  overallQueryStatus: QueryResultStatus;
  editorMode: EditorMode;
  promptModeIsAvailable: boolean;
  promptToQueryIsLoading: boolean;
  summaryAgentIsAvailable: boolean;
  lastExecutedPrompt: string;
  lastExecutedTranslatedQuery: string;
  queryExecutionButtonStatus: QueryExecutionButtonStatus;
  dateRange?: { from: string; to: string };
  isQueryEditorDirty: boolean;
  hasUserInitiatedQuery: boolean;
  /**
   * A run the person asked for from Run, Refresh, Update or Cmd/Ctrl+Enter is under way, and the
   * visual builder folds to its summary when it settles with results. Set once the run is going to
   * execute, and consumed by the builder when the run settles; never set by auto-refresh, a new
   * time range or a dataset change.
   */
  foldBuilderAfterRun: boolean;
  breakdownField?: string;
  /**
   * The results shown are from the previous dataset selection: kept on a refinement for a dataset
   * type that requires an explicit Run, until the next run.
   */
  isSelectionStale?: boolean;
}

const initialState: QueryEditorSliceState = {
  queryStatusMap: {},
  overallQueryStatus: {
    status: QueryExecutionStatus.UNINITIALIZED,
    elapsedMs: undefined,
    startTime: undefined,
  },
  editorMode: DEFAULT_EDITOR_MODE,
  promptModeIsAvailable: false,
  promptToQueryIsLoading: false,
  summaryAgentIsAvailable: false,
  lastExecutedPrompt: '',
  lastExecutedTranslatedQuery: '',
  queryExecutionButtonStatus: 'REFRESH',
  dateRange: undefined,
  isQueryEditorDirty: false,
  hasUserInitiatedQuery: false,
  foldBuilderAfterRun: false,
  isSelectionStale: false,
};

const queryEditorSlice = createSlice({
  name: 'queryEditor',
  initialState,
  reducers: {
    setQueryEditorState: (_, action: PayloadAction<QueryEditorSliceState>) => {
      return action.payload;
    },

    setIndividualQueryStatus: (
      state,
      action: PayloadAction<{
        cacheKey: string;
        status: QueryResultStatus;
      }>
    ) => {
      const { cacheKey, status } = action.payload;
      state.queryStatusMap[cacheKey] = status;
    },

    setOverallQueryStatus: (state, action: PayloadAction<QueryResultStatus>) => {
      state.overallQueryStatus = action.payload;
    },

    updateOverallQueryStatus: (state, action: PayloadAction<Partial<QueryResultStatus>>) => {
      state.overallQueryStatus = {
        ...state.overallQueryStatus,
        ...action.payload,
      };
    },

    clearQueryStatusMapByKey: (state, action: PayloadAction<string>) => {
      const cacheKey = action.payload;
      if (state.queryStatusMap[cacheKey]) {
        delete state.queryStatusMap[cacheKey];
      }
    },

    clearQueryStatusMap: (state) => {
      state.queryStatusMap = {};
      state.overallQueryStatus = {
        status: QueryExecutionStatus.UNINITIALIZED,
        elapsedMs: undefined,
        startTime: undefined,
        error: undefined,
      };
    },

    // Legacy actions for backward compatibility
    setQueryStatus: (state, action: PayloadAction<QueryResultStatus>) => {
      state.overallQueryStatus = action.payload;
    },
    updateQueryStatus: (state, action: PayloadAction<Partial<QueryResultStatus>>) => {
      state.overallQueryStatus = { ...state.overallQueryStatus, ...action.payload };
    },

    // Keep existing actions unchanged
    setEditorMode: (state, action: PayloadAction<EditorMode>) => {
      state.editorMode = action.payload;
    },
    setPromptModeIsAvailable: (state, action: PayloadAction<boolean>) => {
      state.promptModeIsAvailable = action.payload;
    },
    setPromptToQueryIsLoading: (state, action: PayloadAction<boolean>) => {
      state.promptToQueryIsLoading = action.payload;
    },
    setSummaryAgentIsAvailable: (state, action: PayloadAction<boolean>) => {
      state.summaryAgentIsAvailable = action.payload;
    },
    setLastExecutedPrompt: (state, action: PayloadAction<string>) => {
      state.lastExecutedPrompt = action.payload;
    },
    resetEditorMode: (state) => {
      state.editorMode = DEFAULT_EDITOR_MODE;
    },
    setLastExecutedTranslatedQuery: (state, action: PayloadAction<string>) => {
      state.lastExecutedTranslatedQuery = action.payload;
    },
    clearLastExecutedData: (state) => {
      state.lastExecutedPrompt = '';
      state.lastExecutedTranslatedQuery = '';
    },
    setQueryExecutionButtonStatus: (state, action: PayloadAction<QueryExecutionButtonStatus>) => {
      state.queryExecutionButtonStatus = action.payload;
    },
    setDateRange: (state, action: PayloadAction<{ from: string; to: string }>) => {
      state.dateRange = action.payload;
    },
    setIsQueryEditorDirty: (state, action: PayloadAction<boolean>) => {
      state.isQueryEditorDirty = action.payload;
    },
    setHasUserInitiatedQuery: (state, action: PayloadAction<boolean>) => {
      state.hasUserInitiatedQuery = action.payload;
    },
    setFoldBuilderAfterRun: (state, action: PayloadAction<boolean>) => {
      state.foldBuilderAfterRun = action.payload;
    },
    setBreakdownField: (state, action: PayloadAction<string | undefined>) => {
      state.breakdownField = action.payload;
    },
    setIsSelectionStale: (state, action: PayloadAction<boolean>) => {
      state.isSelectionStale = action.payload;
    },
  },
});

export const {
  setQueryEditorState,
  setIndividualQueryStatus,
  setOverallQueryStatus,
  updateOverallQueryStatus,
  clearQueryStatusMapByKey,
  clearQueryStatusMap,
  setQueryStatus,
  updateQueryStatus,
  resetEditorMode,
  setEditorMode,
  setLastExecutedPrompt,
  setLastExecutedTranslatedQuery,
  setPromptModeIsAvailable,
  setPromptToQueryIsLoading,
  clearLastExecutedData,
  setSummaryAgentIsAvailable,
  setQueryExecutionButtonStatus,
  setDateRange,
  setIsQueryEditorDirty,
  setHasUserInitiatedQuery,
  setFoldBuilderAfterRun,
  setBreakdownField,
  setIsSelectionStale,
} = queryEditorSlice.actions;
export const queryEditorReducer = queryEditorSlice.reducer;
export const queryEditorInitialState = initialState;
