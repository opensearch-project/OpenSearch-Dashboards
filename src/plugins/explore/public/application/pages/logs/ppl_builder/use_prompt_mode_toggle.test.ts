/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { act, renderHook } from '@testing-library/react';
import { usePromptModeToggle } from './use_prompt_mode_toggle';

const setup = (initial: { isPromptMode?: boolean; promptAvailable?: boolean } = {}) => {
  const handleModeChange = jest.fn();
  const enterPrompt = jest.fn();
  const leavePrompt = jest.fn();
  const hook = renderHook(
    (props: { isPromptMode: boolean; promptAvailable: boolean }) =>
      usePromptModeToggle({ handleModeChange, enterPrompt, leavePrompt, ...props }),
    { initialProps: { isPromptMode: false, promptAvailable: true, ...initial } }
  );
  return { ...hook, handleModeChange, enterPrompt, leavePrompt };
};

describe('usePromptModeToggle', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('offers Prompt where the AI is available, and not where it is not', () => {
    expect(setup().result.current.prompt).toEqual({
      selected: false,
      onSelect: expect.any(Function),
    });
    expect(setup({ promptAvailable: false }).result.current.prompt).toBeUndefined();
  });

  it('keeps Prompt on offer while the editor is in it, so there is a way back', () => {
    const { result } = setup({ isPromptMode: true, promptAvailable: false });
    expect(result.current.prompt).toEqual({ selected: true, onSelect: expect.any(Function) });
  });

  it('enters Prompt through the editor, as the Ask AI link did', () => {
    const { result, enterPrompt } = setup();
    result.current.prompt?.onSelect();
    expect(enterPrompt).toHaveBeenCalledTimes(1);
  });

  it('changes Code and Builder straight away when the editor is on the query', () => {
    const { result, handleModeChange, leavePrompt } = setup();
    act(() => result.current.onChange('builder'));
    expect(handleModeChange).toHaveBeenCalledWith('builder');
    expect(leavePrompt).not.toHaveBeenCalled();
  });

  it('leaves Prompt first, and applies the chosen mode once the query is back', () => {
    const { result, rerender, handleModeChange, leavePrompt } = setup({ isPromptMode: true });
    act(() => result.current.onChange('builder'));
    expect(leavePrompt).toHaveBeenCalledTimes(1);
    expect(handleModeChange).not.toHaveBeenCalled();

    // The editor is back on the query.
    rerender({ isPromptMode: false, promptAvailable: true });
    act(() => {
      jest.runOnlyPendingTimers();
    });
    expect(handleModeChange).toHaveBeenCalledTimes(1);
    expect(handleModeChange).toHaveBeenCalledWith('builder');
  });

  it('does not apply a mode again later, once it has been applied', () => {
    const { result, rerender, handleModeChange } = setup({ isPromptMode: true });
    act(() => result.current.onChange('code'));
    rerender({ isPromptMode: false, promptAvailable: true });
    act(() => {
      jest.runOnlyPendingTimers();
    });
    rerender({ isPromptMode: false, promptAvailable: false });
    act(() => {
      jest.runOnlyPendingTimers();
    });
    expect(handleModeChange).toHaveBeenCalledTimes(1);
  });
});
