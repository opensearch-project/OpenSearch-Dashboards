/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { act, renderHook } from '@testing-library/react';
import { useBuilderPanelFit } from './use_builder_panel_fit';

const observers: Array<{ callback: () => void; targets: Set<Element> }> = [];

class FakeResizeObserver {
  private entry = { callback: () => undefined as void, targets: new Set<Element>() };
  constructor(callback: () => void) {
    this.entry.callback = callback;
    observers.push(this.entry);
  }
  observe(target: Element) {
    this.entry.targets.add(target);
  }
  unobserve(target: Element) {
    this.entry.targets.delete(target);
  }
  disconnect() {
    this.entry.targets.clear();
  }
}

const makeBuilder = (scrollHeight: number) => {
  const builder = document.createElement('div');
  builder.className = 'plqBuilder';
  Object.defineProperty(builder, 'scrollHeight', { value: scrollHeight, configurable: true });
  return builder;
};

const setup = (
  builderPx: number,
  overrides: Partial<{ active: boolean; collapsed: boolean }> = {}
) => {
  const inner = document.createElement('div');
  const scroller = document.createElement('div');
  inner.appendChild(scroller);
  scroller.appendChild(makeBuilder(builderPx));
  document.body.appendChild(inner);

  const basePxRef = { current: 72 };
  const userResizedRef = { current: false };
  const barPxRef = { current: 0 };
  const applyPanelHeight = jest.fn();
  const props = {
    innerRef: { current: inner },
    active: true,
    collapsed: false,
    floorPx: 72,
    basePxRef,
    userResizedRef,
    barPxRef,
    applyPanelHeight,
    ...overrides,
  };
  const hook = renderHook((p: typeof props) => useBuilderPanelFit(p), { initialProps: props });
  const resizeBuilder = () =>
    observers.forEach((o) => {
      if (o.targets.size) o.callback();
    });
  return {
    ...hook,
    inner,
    scroller,
    props,
    basePxRef,
    userResizedRef,
    applyPanelHeight,
    resizeBuilder,
  };
};

describe('useBuilderPanelFit', () => {
  const originalResizeObserver = (global as any).ResizeObserver;

  beforeEach(() => {
    observers.length = 0;
    (global as any).ResizeObserver = FakeResizeObserver;
  });

  afterEach(() => {
    (global as any).ResizeObserver = originalResizeObserver;
    document.body.innerHTML = '';
  });

  it('opens the panel at the builder height, and keeps that as its base', () => {
    const { applyPanelHeight, basePxRef } = setup(400);
    expect(applyPanelHeight).toHaveBeenLastCalledWith(400);
    expect(basePxRef.current).toBe(400);
  });

  it('never goes below the floor of one editor line', () => {
    const { applyPanelHeight } = setup(10);
    expect(applyPanelHeight).not.toHaveBeenCalled();
  });

  it('does nothing while the builder is not on screen', () => {
    const { applyPanelHeight } = setup(400, { active: false });
    expect(applyPanelHeight).not.toHaveBeenCalled();
  });

  it('follows the builder as it changes, shrinking as well as growing', () => {
    const { applyPanelHeight, inner, resizeBuilder } = setup(400);
    const builder = inner.querySelector('.plqBuilder') as HTMLElement;
    Object.defineProperty(builder, 'scrollHeight', { value: 250, configurable: true });
    act(() => resizeBuilder());
    expect(applyPanelHeight).toHaveBeenLastCalledWith(250);
  });

  it('leaves a panel the person dragged where they put it', () => {
    const { applyPanelHeight, inner, resizeBuilder, userResizedRef } = setup(400);
    userResizedRef.current = true;
    const builder = inner.querySelector('.plqBuilder') as HTMLElement;
    Object.defineProperty(builder, 'scrollHeight', { value: 600, configurable: true });
    applyPanelHeight.mockClear();
    act(() => resizeBuilder());
    expect(applyPanelHeight).not.toHaveBeenCalled();
  });

  it('follows the builder again when it folds or opens, after a drag', () => {
    const { applyPanelHeight, inner, userResizedRef, rerender, props } = setup(400);
    userResizedRef.current = true;
    const builder = inner.querySelector('.plqBuilder') as HTMLElement;
    Object.defineProperty(builder, 'scrollHeight', { value: 120, configurable: true });
    rerender({ ...props, collapsed: true });
    expect(userResizedRef.current).toBe(false);
    expect(applyPanelHeight).toHaveBeenLastCalledWith(120);
  });

  it('follows a builder that is rebuilt, not the one that was removed', async () => {
    const { applyPanelHeight, inner, scroller } = setup(400);
    const rebuilt = makeBuilder(250);
    await act(async () => {
      scroller.replaceChildren(rebuilt);
    });
    expect(applyPanelHeight).toHaveBeenLastCalledWith(250);
    // A resize of the new builder is measured; the removed one is no longer observed.
    expect(observers.some((o) => o.targets.has(rebuilt))).toBe(true);
    expect(inner.querySelectorAll('.plqBuilder')).toHaveLength(1);
  });
});
