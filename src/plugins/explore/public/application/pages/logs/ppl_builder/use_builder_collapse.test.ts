/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { act, renderHook } from '@testing-library/react';
import { useBuilderCollapse } from './use_builder_collapse';

describe('useBuilderCollapse', () => {
  const run = (rerender: (props: { running: boolean }) => void) => {
    act(() => rerender({ running: true }));
    act(() => rerender({ running: false }));
  };

  it('starts open, collapses when a run finishes, and opens when asked', () => {
    const { result, rerender } = renderHook(({ running }) => useBuilderCollapse(running), {
      initialProps: { running: false },
    });
    expect(result.current.collapsed).toBe(false);
    run(rerender);
    expect(result.current.collapsed).toBe(true);
    act(() => result.current.expand());
    expect(result.current.collapsed).toBe(false);
  });

  it('collapses on each run, however many times it was opened between them', () => {
    const { result, rerender } = renderHook(({ running }) => useBuilderCollapse(running), {
      initialProps: { running: false },
    });
    run(rerender);
    act(() => result.current.expand());
    run(rerender);
    expect(result.current.collapsed).toBe(true);
  });

  it('stays open while a run is under way', () => {
    const { result, rerender } = renderHook(({ running }) => useBuilderCollapse(running), {
      initialProps: { running: false },
    });
    act(() => rerender({ running: true }));
    expect(result.current.collapsed).toBe(false);
  });

  it('does not collapse for the run that was already going when the builder appeared', () => {
    const { result, rerender } = renderHook(({ running }) => useBuilderCollapse(running), {
      initialProps: { running: true },
    });
    act(() => rerender({ running: false }));
    expect(result.current.collapsed).toBe(false);
    run(rerender);
    expect(result.current.collapsed).toBe(true);
  });

  it('never collapses when it is off', () => {
    const { result, rerender } = renderHook(({ running }) => useBuilderCollapse(running, false), {
      initialProps: { running: false },
    });
    run(rerender);
    expect(result.current.collapsed).toBe(false);
  });

  it('comes back open after the builder has been away, as when going to Code and back', () => {
    const { result, rerender } = renderHook(({ running, on }) => useBuilderCollapse(running, on), {
      initialProps: { running: false, on: true },
    });
    act(() => rerender({ running: true, on: true }));
    act(() => rerender({ running: false, on: true }));
    expect(result.current.collapsed).toBe(true);
    act(() => rerender({ running: false, on: false }));
    act(() => rerender({ running: false, on: true }));
    expect(result.current.collapsed).toBe(false);
  });
});
