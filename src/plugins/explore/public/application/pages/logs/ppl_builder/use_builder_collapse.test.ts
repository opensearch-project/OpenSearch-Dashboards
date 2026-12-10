/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { act, renderHook } from '@testing-library/react';
import { useBuilderCollapse } from './use_builder_collapse';

interface Props {
  running: boolean;
  ok: boolean;
  enabled: boolean;
  /** A run the person asked for is under way: what the run itself sets in the store. */
  fold: boolean;
}

const setup = (initial: Partial<Props> = {}) => {
  const onSettled = jest.fn();
  const defaults: Props = { running: false, ok: true, enabled: true, fold: false };
  const hook = renderHook(
    ({ running, ok, enabled, fold }: Props) =>
      useBuilderCollapse(running, ok, enabled, fold, onSettled),
    { initialProps: { ...defaults, ...initial } }
  );
  const set = (next: Partial<Props>) => act(() => hook.rerender({ ...defaults, ...next }));
  // A run the person asked for: it starts, then settles with the given outcome.
  const askedRun = (outcome: Partial<Props> = {}, during: Partial<Props> = {}) => {
    set({ running: true, fold: true, ...during });
    set({ running: false, fold: true, ...outcome });
  };
  return { ...hook, set, askedRun, onSettled };
};

describe('useBuilderCollapse', () => {
  it('collapses when a run the person asked for finishes, and opens when asked', () => {
    const { result, askedRun, onSettled } = setup();
    expect(result.current.collapsed).toBe(false);
    askedRun();
    expect(result.current.collapsed).toBe(true);
    expect(onSettled).toHaveBeenCalledTimes(1);
    act(() => result.current.expand());
    expect(result.current.collapsed).toBe(false);
  });

  it('collapses on each run, however many times it was opened between them', () => {
    const { result, askedRun } = setup();
    askedRun();
    act(() => result.current.expand());
    askedRun();
    expect(result.current.collapsed).toBe(true);
  });

  it('leaves the builder open when the run fails, so it can be fixed', () => {
    const { result, askedRun, onSettled } = setup();
    askedRun({ ok: false });
    expect(result.current.collapsed).toBe(false);
    // The request is used up either way.
    expect(onSettled).toHaveBeenCalledTimes(1);
  });

  it('leaves the builder open when the run is stopped, which settles without results', () => {
    const { result, askedRun } = setup();
    // The overall status is reset when a run is stopped, so there is no success to fold for.
    askedRun({ ok: false });
    expect(result.current.collapsed).toBe(false);
  });

  it('ignores queries the page ran on its own, such as an auto-refresh', () => {
    const { result, set, onSettled } = setup();
    set({ running: true });
    set({ running: false });
    expect(result.current.collapsed).toBe(false);
    expect(onSettled).not.toHaveBeenCalled();
  });

  it('ignores a run that was not asked for after one that was is over', () => {
    const { result, askedRun, set } = setup();
    askedRun();
    act(() => result.current.expand());
    // The run reset the request, so the refresh that follows is the page's own.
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
    const { result, set, onSettled } = setup({ enabled: false });
    set({ running: true, enabled: false, fold: true });
    set({ running: true, enabled: true, fold: true });
    set({ running: false, enabled: true, fold: true });
    expect(result.current.collapsed).toBe(false);
    expect(onSettled).toHaveBeenCalledTimes(1);
  });

  it('comes back open after leaving the builder', () => {
    const { result, set, askedRun } = setup();
    askedRun();
    expect(result.current.collapsed).toBe(true);
    set({ enabled: false });
    expect(result.current.collapsed).toBe(false);
    set({ enabled: true });
    expect(result.current.collapsed).toBe(false);
  });

  it('folds back on Esc when it was opened from the summary, and not otherwise', () => {
    const { result, askedRun } = setup();
    act(() => result.current.foldBack());
    expect(result.current.collapsed).toBe(false);

    askedRun();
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
