/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { createSlice, PayloadAction } from '@reduxjs/toolkit';
import { SearchResponse } from 'elasticsearch';

import { IFieldType } from '../../../../../../../../../src/plugins/data/common';
import type { QueryWarning } from '../../../../../../explore/public';

export interface ISearchResult extends SearchResponse<any> {
  elapsedMs: number;
  fieldSchema?: Array<Partial<IFieldType>>;
  /** Partial-result warnings the PPL response carried (HTTP 200, but the rows are incomplete). */
  warnings?: QueryWarning[];
}

export interface ResultsState {
  [cacheKey: string]: ISearchResult;
}

const initialState: ResultsState = {};

const resultsSlice = createSlice({
  name: 'results',
  initialState,
  reducers: {
    setResultsState: (_, action: PayloadAction<ResultsState>) => {
      return { ...action.payload };
    },
    setResults: (state, action: PayloadAction<{ cacheKey: string; results: ISearchResult }>) => {
      const { cacheKey, results } = action.payload;
      state[cacheKey] = results;
    },
    clearResults: () => {
      return {};
    },
    clearResultsByKey: (state, action: PayloadAction<string>) => {
      const cacheKey = action.payload;
      delete state[cacheKey];
    },
  },
});

export const { setResultsState, setResults, clearResults, clearResultsByKey } =
  resultsSlice.actions;
export const resultsReducer = resultsSlice.reducer;
export const resultsInitialState = resultsSlice.getInitialState();
