/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { renderHook } from '@testing-library/react';
import { useRunEditorQuery } from './use_run_editor_query';
import { useQueryBuilderState } from './use_query_builder_state';
import { useEditorOperations } from './use_editor_operations';
import { EditorMode } from '../../utils/state_management/types';

jest.mock('./use_query_builder_state', () => ({ useQueryBuilderState: jest.fn() }));
jest.mock('./use_editor_operations', () => ({ useEditorOperations: jest.fn() }));
jest.mock('../query_builder/query_builder', () => ({
  SupportLanguageType: { ppl: 'PPL', promQL: 'PROMQL', ai: 'AI', sql: 'SQL' },
}));

describe('useRunEditorQuery', () => {
  const queryBuilder = {
    updateQueryEditorState: jest.fn(),
    updateQueryState: jest.fn(),
    onQueryExecutionSubmit: jest.fn().mockResolvedValue(undefined),
  };
  const editor = { getValue: jest.fn().mockReturnValue('typed text') };

  const run = async (
    editorState: Record<string, unknown> = {},
    payload?: Parameters<ReturnType<typeof useRunEditorQuery>>[0],
    currentEditor: typeof editor | null = editor
  ) => {
    jest.mocked(useQueryBuilderState).mockReturnValue({
      queryBuilder,
      queryEditorState: {
        editorMode: EditorMode.Query,
        activeBottomPanelTab: 'QUERY_TAB',
        languageType: 'a language',
        ...editorState,
      },
    } as any);
    jest.mocked(useEditorOperations).mockReturnValue({
      getEditorRef: () => currentEditor,
    } as any);
    const { result } = renderHook(() => useRunEditorQuery());
    await result.current(payload);
  };

  beforeEach(() => jest.clearAllMocks());

  it('runs the text typed in the editor', async () => {
    await run();
    expect(queryBuilder.updateQueryState).toHaveBeenCalledWith({ query: 'typed text' });
    expect(queryBuilder.onQueryExecutionSubmit).toHaveBeenCalledTimes(1);
    expect(queryBuilder.updateQueryState.mock.invocationCallOrder[0]).toBeLessThan(
      queryBuilder.onQueryExecutionSubmit.mock.invocationCallOrder[0]
    );
  });

  it('applies a date range it is given', async () => {
    const dateRange = { from: 'now-1h', to: 'now' };
    await run({}, { dateRange });
    expect(queryBuilder.updateQueryEditorState).toHaveBeenCalledWith({ dateRange });
  });

  it.each([
    ['in prompt mode', { editorMode: EditorMode.Prompt }],
    ['on the Transform tab', { activeBottomPanelTab: 'TRANSFORM_TAB' }],
    ['for PromQL, which its own rows commit', { languageType: 'PROMQL' }],
  ])('runs the query without the editor text %s', async (_name, editorState) => {
    await run(editorState);
    expect(queryBuilder.updateQueryState).not.toHaveBeenCalled();
    expect(queryBuilder.onQueryExecutionSubmit).toHaveBeenCalledTimes(1);
  });

  it('runs the query as it is when no editor is mounted', async () => {
    await run({}, undefined, null);
    expect(queryBuilder.updateQueryState).not.toHaveBeenCalled();
    expect(queryBuilder.onQueryExecutionSubmit).toHaveBeenCalledTimes(1);
  });
});
