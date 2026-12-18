/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

jest.mock('./state_management/actions/query_editor/on_editor_run/on_editor_run', () => ({
  onEditorRunActionCreator: jest.fn(() => ({ type: 'test/onEditorRun' })),
}));
jest.mock('./languages', () => ({
  runPPLAnalyzeWithSource: jest.fn(),
}));

import type { ExploreServices } from '../../types';
import { onEditorRunActionCreator } from './state_management/actions/query_editor/on_editor_run/on_editor_run';
import { runPPLAnalyzeWithSource } from './languages';
import { runEditorQuery } from './run_editor_query';

describe('runEditorQuery', () => {
  it('hands the run options on, so a run can say it is one the builder folds for', () => {
    const dispatch = jest.fn();
    const services = {
      data: {
        query: {
          queryString: { getQuery: () => ({ query: 'q' }) },
          timefilter: { timefilter: {} },
        },
      },
      http: {},
    } as any;
    runEditorQuery(dispatch, services, { current: null }, { foldBuilder: true });
    expect(onEditorRunActionCreator).toHaveBeenCalledWith(services, 'q', { foldBuilder: true });
  });

  const timefilter = { getTime: jest.fn() };
  const http = { post: jest.fn() };
  const services = {
    data: {
      query: {
        queryString: {
          getQuery: jest.fn(() => ({ query: 'source = logs', language: 'PPL' })),
        },
        timefilter: { timefilter },
      },
    },
    http,
  } as unknown as ExploreServices;

  beforeEach(() => jest.clearAllMocks());

  it("runs the editor's text and refreshes an open analyze panel with it", () => {
    const dispatch = jest.fn();
    runEditorQuery(dispatch, services, { current: { getValue: () => 'source = logs | head 5' } });
    expect(onEditorRunActionCreator).toHaveBeenCalledWith(
      services,
      'source = logs | head 5',
      undefined
    );
    expect(dispatch).toHaveBeenCalledWith({ type: 'test/onEditorRun' });
    expect(runPPLAnalyzeWithSource).toHaveBeenCalledWith({
      query: { query: 'source = logs | head 5', language: 'PPL' },
      http,
      timefilter,
      onlyIfOpen: true,
    });
  });

  it('runs the committed query when no editor is mounted', () => {
    runEditorQuery(jest.fn(), services, { current: null });
    expect(onEditorRunActionCreator).toHaveBeenCalledWith(services, 'source = logs', undefined);
    expect(runPPLAnalyzeWithSource).toHaveBeenCalledWith(
      expect.objectContaining({ query: { query: 'source = logs', language: 'PPL' } })
    );
  });
});
