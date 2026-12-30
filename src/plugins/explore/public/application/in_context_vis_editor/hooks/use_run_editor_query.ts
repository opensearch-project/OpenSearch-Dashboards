/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback } from 'react';
import { Query, TimeRange } from '../../../../../data/common';
import { EditorMode } from '../../utils/state_management/types';
import { QueryEditorState, SupportLanguageType } from '../query_builder/query_builder';
import { useEditorOperations } from './use_editor_operations';
import { useQueryBuilderState } from './use_query_builder_state';

/**
 * Whether Run takes the query from the code editor's text: on the Query tab, outside prompt mode,
 * for a language typed there. Otherwise the query state holds what Run runs (the other editors, the
 * PromQL rows and the builders, write their edits to it as they go).
 */
export const runsEditorText = (
  queryEditorState: Pick<QueryEditorState, 'editorMode' | 'activeBottomPanelTab' | 'languageType'>
): boolean =>
  queryEditorState.editorMode !== EditorMode.Prompt &&
  queryEditorState.activeBottomPanelTab === 'QUERY_TAB' &&
  queryEditorState.languageType !== SupportLanguageType.promQL;

/**
 * Runs what the query panel holds, as the top nav's Run (or Update) does: the date range it was
 * given, the text typed in the code editor (on the Query tab, outside prompt mode, for a language
 * typed there), then the query. Shared by the top nav and the "Start searching" prompt's Update,
 * since for an explicit-run dataset the query is only staged in the editor until then.
 */
export const useRunEditorQuery = () => {
  const { queryBuilder, queryEditorState } = useQueryBuilderState();
  const { getEditorRef } = useEditorOperations();

  return useCallback(
    async (payload?: { dateRange?: TimeRange; query?: Query }) => {
      // Update date range if provided
      if (payload?.dateRange) {
        queryBuilder.updateQueryEditorState({ dateRange: payload.dateRange });
      }

      const editor = getEditorRef();

      // update current query text only if on Query tab and not in Prompt mode
      if (runsEditorText(queryEditorState) && editor) {
        queryBuilder.updateQueryState({ query: editor.getValue() });
      }

      await queryBuilder.onQueryExecutionSubmit();
    },
    [queryBuilder, queryEditorState, getEditorRef]
  );
};
