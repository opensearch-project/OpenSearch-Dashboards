/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { act, renderHook } from '@testing-library/react';
import { markBuilderRun } from './builder_run_signal';
import { useBuilderCollapse } from './use_builder_collapse';

interface Props {
  running: boolean;
  ok: boolean;
  enabled: boolean;
}

const setup = (initial: Partial<Props> = {}) => {
  const hook = renderHook(
    ({ running, ok, enabled }: Props) => useBuilderCollapse(running, ok, enabled),
    { initialProps: { running: false, ok: true, enabled: true, ...initial } }
  );
  const set = (next: Partial<Props>) =>
    act(() => hook.rerender({ running: false, ok: true, enabled: true, ...next }));
  return { ...hook, set };
};

describe('useBuilderCollapse', () => {
  it('collapses when a run the person asked for finishes, and opens when asked', () => {
    const { result, set } = setup();
    expect(result.current.collapsed).toBe(false);
    act(() => markBuilderRun());
    set({ running: true });
    set({ running: false });
    expect(result.current.collapsed).toBe(true);
    act(() => result.current.expand());
    expect(result.current.collapsed).toBe(false);
  });

  it('collapses on each run, however many times it was opened between them', () => {
    const { result, set } = setup();
    const run = () => {
      act(() => markBuilderRun());
      set({ running: true });
      set({ running: false });
    };
    run();
    act(() => result.current.expand());
    run();
    expect(result.current.collapsed).toBe(true);
  });

  it('leaves the builder open when the run fails, so it can be fixed', () => {
    const { result, set } = setup();
    act(() => markBuilderRun());
    set({ running: true });
    set({ running: false, ok: false });
    expect(result.current.collapsed).toBe(false);
  });

  it('ignores queries the page ran on its own, such as an auto-refresh', () => {
    const { result, set } = setup();
    set({ running: true });
    set({ running: false });
    expect(result.current.collapsed).toBe(false);
  });

  it('ignores the page query that is already under way when it appears', () => {
    const { result, set } = setup({ running: true });
    set({ running: false });
    expect(result.current.collapsed).toBe(false);
  });

  it('does not fold for a run made in Code mode, when switching back to the builder', () => {
    const { result, set } = setup({ enabled: false });
    act(() => markBuilderRun());
    set({ running: true, enabled: false });
    set({ running: true, enabled: true });
    set({ running: false, enabled: true });
    expect(result.current.collapsed).toBe(false);
  });

  it('comes back open after leaving the builder', () => {
    const { result, set } = setup();
    act(() => markBuilderRun());
    set({ running: true });
    set({ running: false });
    expect(result.current.collapsed).toBe(true);
    set({ enabled: false });
    expect(result.current.collapsed).toBe(false);
    set({ enabled: true });
    expect(result.current.collapsed).toBe(false);
  });

  it('folds back on Esc when it was opened from the summary, and not otherwise', () => {
    const { result, set } = setup();
    act(() => result.current.foldBack());
    expect(result.current.collapsed).toBe(false);

    act(() => markBuilderRun());
    set({ running: true });
    set({ running: false });
    expect(result.current.collapsed).toBe(true);
    act(() => result.current.expand());
    expect(result.current.collapsed).toBe(false);
    act(() => result.current.foldBack());
    expect(result.current.collapsed).toBe(true);
    // Folded again by hand: a second Esc has nothing to fold.
    act(() => result.current.expand());
    act(() => result.current.foldBack());
    act(() => result.current.foldBack());
    expect(result.current.collapsed).toBe(true);
  });
});
