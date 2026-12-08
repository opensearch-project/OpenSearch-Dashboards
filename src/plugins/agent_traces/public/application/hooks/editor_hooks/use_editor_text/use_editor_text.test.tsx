/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { renderHook } from '@testing-library/react';
import { useEditorText } from './use_editor_text';

let mockDraft: unknown;
jest.mock('../../../../../../opensearch_dashboards_react/public', () => ({
  useOpenSearchDashboards: () => ({
    services: { data: { query: { queryString: { getQuery: () => ({ query: mockDraft }) } } } },
  }),
}));
import { EditorContext, InternalEditorContextValue } from '../../../context';

describe('useEditorText', () => {
  const mockGetValue = jest.fn();

  const mockEditor = {
    getValue: mockGetValue,
  };

  const mockEditorRef: InternalEditorContextValue = {
    current: mockEditor as any,
  };

  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <EditorContext.Provider value={mockEditorRef}>{children}</EditorContext.Provider>
  );

  beforeEach(() => {
    jest.clearAllMocks();
    mockDraft = undefined;
  });

  it('should return a callback function to get editor text', () => {
    const { result } = renderHook(() => useEditorText(), { wrapper });

    expect(typeof result.current).toBe('function');
  });

  it('should return editor text from Monaco editor getValue() when callback is called', () => {
    mockGetValue.mockReturnValue('SELECT * FROM table');

    const { result } = renderHook(() => useEditorText(), { wrapper });
    const getText = result.current;

    expect(getText()).toBe('SELECT * FROM table');
    expect(mockGetValue).toHaveBeenCalledTimes(1);
  });

  it('should return updated text when Monaco editor value changes and callback is called', () => {
    mockGetValue.mockReturnValue('SELECT COUNT(*) FROM table');

    const { result } = renderHook(() => useEditorText(), { wrapper });
    const getText = result.current;

    expect(getText()).toBe('SELECT COUNT(*) FROM table');
    expect(mockGetValue).toHaveBeenCalledTimes(1);
  });

  it('falls back to the query builder draft when no editor is mounted', () => {
    mockDraft = 'source = spans | where status.code = 2';
    const wrapperWithNullEditor = ({ children }: { children: React.ReactNode }) => (
      <EditorContext.Provider value={{ current: null }}>{children}</EditorContext.Provider>
    );

    const { result } = renderHook(() => useEditorText(), { wrapper: wrapperWithNullEditor });

    expect(result.current()).toBe('source = spans | where status.code = 2');
  });

  it('prefers a mounted editor over the draft', () => {
    mockDraft = 'the draft';
    mockGetValue.mockReturnValue('the editor text');
    const { result } = renderHook(() => useEditorText(), { wrapper });

    expect(result.current()).toBe('the editor text');
  });

  it('should return empty string when there is no editor and no draft', () => {
    const wrapperWithNullEditor = ({ children }: { children: React.ReactNode }) => (
      <EditorContext.Provider value={{ current: null }}>{children}</EditorContext.Provider>
    );

    const { result } = renderHook(() => useEditorText(), { wrapper: wrapperWithNullEditor });

    expect(result.current()).toBe('');
  });
});
