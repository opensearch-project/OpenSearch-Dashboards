/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import type { AnyAction, Dispatch } from 'redux';
import type { ExploreServices } from '../../types';
import type { AppDispatch } from './state_management/store';
import {
  onEditorRunActionCreator,
  OnEditorRunOptions,
} from './state_management/actions/query_editor/on_editor_run/on_editor_run';
import { runPPLAnalyzeWithSource } from './languages';

/** The part of the editor ref this reads: the text typed in the query editor. */
interface EditorTextRef {
  current: { getValue: () => string } | null;
}

/**
 * Runs what is typed in the query editor, as TopNav's Update does: the editor's text (or the
 * committed query when no editor is mounted), then a refresh of the PPL analyze panel if it is
 * open, with the same text. For an explicit-run dataset the query is only staged in the editor,
 * so every "Update" entry point has to run the editor's text, not the committed query.
 */
export const runEditorQuery = (
  // A plain `useDispatch()` result is accepted: the store has the thunk middleware.
  dispatch: Dispatch<AnyAction> | AppDispatch,
  services: ExploreServices,
  editorRef: EditorTextRef,
  options?: OnEditorRunOptions
): void => {
  const { queryString, timefilter } = services.data.query;
  const editorText = editorRef.current?.getValue() ?? String(queryString.getQuery().query || '');
  (dispatch as AppDispatch)(onEditorRunActionCreator(services, editorText, options));

  // Sourced from the editor rather than the query bar's own state so it stays in sync with what
  // actually ran.
  const currentQuery = queryString.getQuery();
  runPPLAnalyzeWithSource({
    query: { ...currentQuery, query: editorText },
    http: services.http,
    timefilter: timefilter.timefilter,
    onlyIfOpen: true,
  });
};
