/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { MutableRefObject, RefObject, useLayoutEffect } from 'react';

const BUILDER_SELECTOR = '.plqBuilder';

interface BuilderPanelFitOptions {
  /** The query panel's content, which holds the builder. */
  innerRef: RefObject<HTMLElement>;
  /** The visual builder is on screen. */
  active: boolean;
  /** The builder is folded to its summary. */
  collapsed: boolean;
  /** The least height a panel is given: one line of the Code editor. */
  floorPx: number;
  /** The height the panel has been given, in pixels, besides the generated-query bar. */
  basePxRef: MutableRefObject<number>;
  /** The person has dragged the resize handle, so the panel stays where they put it. */
  userResizedRef: MutableRefObject<boolean>;
  barPxRef: MutableRefObject<number>;
  applyPanelHeight: (px: number) => void;
}

/**
 * Opens the query panel at the builder's natural height and keeps it matched to it (the rows wrap
 * at narrow widths, so a fixed height would clip them). Once the resize handle is dragged, the
 * person takes over, until the builder folds or opens, which is a new shape for the panel: it
 * follows the builder again, and shrinks as well as grows. The builder can be rebuilt under the
 * panel (a saved query loads), so the observer follows the current builder rather than the first.
 */
export const useBuilderPanelFit = ({
  innerRef,
  active,
  collapsed,
  floorPx,
  basePxRef,
  userResizedRef,
  barPxRef,
  applyPanelHeight,
}: BuilderPanelFitOptions) => {
  useLayoutEffect(() => {
    const inner = innerRef.current;
    if (!active || !inner) return;
    userResizedRef.current = false;

    let builderEl: HTMLElement | null = null;

    const measureAndApply = () => {
      const scrollerEl = builderEl?.parentElement;
      if (!builderEl || !scrollerEl) return;
      // Measure the builder's own content plus the panel chrome around its scroller.
      // `inner.scrollHeight` can't be used: the scroller stretches to whatever height the panel has,
      // so feeding it back in would make the panel grow without bound.
      const innerBox = inner.getBoundingClientRect();
      const scrollerBox = scrollerEl.getBoundingClientRect();
      const chrome = scrollerBox.top - innerBox.top + (innerBox.bottom - scrollerBox.bottom);
      const builderPx = Math.max(builderEl.scrollHeight, builderEl.getBoundingClientRect().height);
      const naturalPx = Math.max(Math.ceil(chrome + builderPx), floorPx);
      if (userResizedRef.current || Math.abs(naturalPx - basePxRef.current) < 1) return;
      basePxRef.current = naturalPx;
      applyPanelHeight(basePxRef.current + barPxRef.current);
    };

    const resizeObserver = new ResizeObserver(measureAndApply);
    const observeBuilder = () => {
      const current = inner.querySelector<HTMLElement>(BUILDER_SELECTOR);
      if (current === builderEl) return;
      if (builderEl) resizeObserver.unobserve(builderEl);
      builderEl = current;
      if (!builderEl) return;
      resizeObserver.observe(builderEl);
      measureAndApply();
    };

    observeBuilder();
    const mutationObserver = new MutationObserver(observeBuilder);
    mutationObserver.observe(inner, { childList: true, subtree: true });
    return () => {
      mutationObserver.disconnect();
      resizeObserver.disconnect();
    };
  }, [innerRef, active, collapsed, floorPx, basePxRef, userResizedRef, barPxRef, applyPanelHeight]);
};
