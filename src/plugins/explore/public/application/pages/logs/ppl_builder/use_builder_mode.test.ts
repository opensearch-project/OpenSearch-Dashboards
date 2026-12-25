/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { act, renderHook } from '@testing-library/react';
import { pplVisualBuilder } from './visual_builder_language';
import { useBuilderMode, UseBuilderModeOptions } from './use_builder_mode';

const setup = (overrides: Partial<UseBuilderModeOptions> = {}, initialText = 'source = logs') => {
  let text = initialText;
  const setEditorText = jest.fn((next: string) => {
    text = next;
  });
  const queryString = { getQuery: jest.fn(() => ({ query: text })), setQuery: jest.fn() };
  const onDraftChange = jest.fn();
  const options: UseBuilderModeOptions = {
    language: pplVisualBuilder,
    reduxQuery: initialText,
    isPromptMode: false,
    isCodeOnlyLanguage: false,
    editor: {
      editorRef: { current: null },
      getEditorText: () => text,
      setEditorText,
    },
    queryString,
    onDraftChange,
    ...overrides,
  };
  const hook = renderHook((props: UseBuilderModeOptions) => useBuilderMode(props), {
    initialProps: options,
  });
  return { ...hook, options, queryString, onDraftChange, setEditorText };
};

describe('useBuilderMode', () => {
  it('opens in Code and shows no builder', () => {
    const { result } = setup();
    expect(result.current.mode).toBe('code');
    expect(result.current.showBuilder).toBe(false);
  });

  it('switches Code -> Builder when the code can be built', () => {
    const { result } = setup();
    act(() => result.current.handleModeChange('builder'));
    expect(result.current.mode).toBe('builder');
    expect(result.current.showBuilder).toBe(true);
  });

  it('stays in Code and disables the toggle for a query the builder cannot represent', () => {
    const { result } = setup({}, 'source = logs | eval x = 1 | fields x');
    expect(result.current.builderDisabled).toBe(true);
    expect(result.current.modeToggleTooltip).toBeDefined();
    act(() => result.current.handleModeChange('builder'));
    expect(result.current.mode).toBe('code');
  });

  it('writes builder output to the query string manager, not Redux, and marks the draft dirty', () => {
    const { result, queryString, onDraftChange, setEditorText } = setup();
    act(() => result.current.handleModeChange('builder'));
    act(() =>
      result.current.onBuilderChange('source = logs | where a = 1', result.current.builderState)
    );
    expect(setEditorText).toHaveBeenCalledWith('source = logs | where a = 1');
    expect(queryString.setQuery).toHaveBeenCalledWith({ query: 'source = logs | where a = 1' });
    expect(onDraftChange).toHaveBeenCalled();
  });

  it('never shows the builder for a code-only language or in prompt mode', () => {
    const codeOnly = setup({ isCodeOnlyLanguage: true });
    act(() => codeOnly.result.current.handleModeChange('builder'));
    expect(codeOnly.result.current.showBuilder).toBe(false);

    const prompt = setup({ isPromptMode: true });
    act(() => prompt.result.current.handleModeChange('builder'));
    expect(prompt.result.current.showBuilder).toBe(false);
  });

  it('opens a representable query in the builder in builder-only mode', () => {
    const { result } = setup({ builderOnlyMode: true });
    expect(result.current.mode).toBe('builder');
  });

  it('returns to Code when an external query change cannot be represented', () => {
    const { result, rerender, options } = setup();
    act(() => result.current.handleModeChange('builder'));
    rerender({ ...options, reduxQuery: 'source = logs | eval x = 1 | fields x' });
    expect(result.current.mode).toBe('code');
  });
});
