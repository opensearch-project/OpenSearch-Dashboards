/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useSelector } from 'react-redux';
import { EuiResizableContainer } from '@elastic/eui';
import {
  selectIsPromptEditorMode,
  selectLastExecutedTranslatedQuery,
} from '../../../application/utils/state_management/selectors';
import './resizable_query_container.scss';
import { useBuilderPanelFit } from './use_builder_panel_fit';

// editor line (~18px) + editor padding/border (~22px)
const QUERY_PANEL_EDITOR_LINE_PX = 42;
// Pixel height needed for the query panel to show one line:
// One-row widgets bar (estimated ~30px) + editor line, used until the bar is measured.
const QUERY_PANEL_SINGLE_LINE_PX = 30 + QUERY_PANEL_EDITOR_LINE_PX;
// The panel never shrinks below one line of the query, so its drag handle stays easy to grab.
const QUERY_PANEL_MAX_PCT = 72;
const GENERATED_QUERY_SELECTOR = '.exploreQueryPanelGeneratedQuery';
// The builder panel wraps its widgets in a row of its own; the classic panel's widgets are the bar.
const WIDGETS_ROW_SELECTOR = '.exploreQueryPanel__widgetsRow, .exploreQueryPanelWidgets';
const RESIZABLE_CONTAINER_SELECTOR = '.exploreResizableQueryContainer';
// The status line under the query (language, state, Inspect query), when the page has one.
const STATUS_FOOTER_SELECTOR = '.exploreQueryStatus';
const QUERY_PANEL_HEIGHT_PROPERTY = '--explore-query-panel-height';

// Initial size as a viewport percentage so the panel fits its target height on
// any screen. `targetPx` is the content height; `maxPct` clamps viewport share.
export function getInitialQueryPanelSize(
  targetPx: number = QUERY_PANEL_SINGLE_LINE_PX,
  maxPct: number = 15
): number {
  const layoutEl = document.querySelector('.explore-layout');
  const availableHeight = layoutEl?.clientHeight || window.innerHeight || 800;
  const pct = (targetPx / availableHeight) * 100;
  return Math.min(Math.max(pct, 5), maxPct);
}

interface ResizableQueryContainerProps {
  queryPanel: React.ReactNode;
  children: React.ReactNode;
  /**
   * True while the logs visual builder is on screen. The panel opens at the
   * builder's measured height as its default; the user can drag it smaller.
   */
  builderActive?: boolean;
  /** The builder is folded to its summary: the panel follows it, as it does when it opens. */
  builderCollapsed?: boolean;
}

export const ResizableQueryContainer: React.FC<ResizableQueryContainerProps> = ({
  queryPanel,
  children,
  builderActive = false,
  builderCollapsed = false,
}) => {
  const isPromptMode = useSelector(selectIsPromptEditorMode);
  const lastExecutedTranslatedQuery = useSelector(selectLastExecutedTranslatedQuery);
  const showGeneratedQuery = isPromptMode && Boolean(lastExecutedTranslatedQuery);

  const innerRef = useRef<HTMLDivElement | null>(null);
  const rafRef = useRef<number>(0);
  const initialSize = useMemo(() => getInitialQueryPanelSize(), []);

  // The CSS pixel basis is present on the first render. EUI still tracks
  // percentages for dragging, but those percentages never drive the rendered
  // panel height or require the panels to be re-registered after mount.
  // The status line under the query takes room of its own, so the panel never shrinks below it and
  // one line of the query: with it squeezed shut, the line would scroll out of view.
  const [footerPx, setFooterPx] = useState(0);
  const minPx = QUERY_PANEL_SINGLE_LINE_PX + footerPx;
  const userBasePxRef = useRef<number>(QUERY_PANEL_SINGLE_LINE_PX);
  const barPxRef = useRef<number>(0);
  const userResizedRef = useRef<boolean>(false);
  const containerStyle = useMemo(
    () =>
      ({
        [QUERY_PANEL_HEIGHT_PROPERTY]: `${QUERY_PANEL_SINGLE_LINE_PX}px`,
      }) as React.CSSProperties,
    []
  );

  const dispatchResize = useCallback(() => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    rafRef.current = requestAnimationFrame(() => {
      window.dispatchEvent(new Event('resize'));
    });
  }, []);

  const applyPanelHeight = useCallback(
    (targetPx: number) => {
      const containerEl = innerRef.current?.closest(
        RESIZABLE_CONTAINER_SELECTOR
      ) as HTMLElement | null;
      if (!containerEl) return;
      const containerHeight =
        containerEl.getBoundingClientRect().height || containerEl.clientHeight;
      const nextPx =
        containerHeight > 0
          ? Math.min(Math.max(targetPx, minPx), (QUERY_PANEL_MAX_PCT / 100) * containerHeight)
          : targetPx;
      containerEl.style.setProperty(QUERY_PANEL_HEIGHT_PROPERTY, `${nextPx}px`);
      dispatchResize();
    },
    [dispatchResize, minPx]
  );

  // EUI reports the requested drag size as a percentage of the full container.
  // Convert that requested size once and store it as the new fixed pixel basis.
  const handlePanelWidthChange = useCallback(
    (sizes: { [panelId: string]: number }) => {
      const next = sizes.queryPanel;
      if (typeof next !== 'number' || !Number.isFinite(next)) return;
      const containerEl = innerRef.current?.closest(
        RESIZABLE_CONTAINER_SELECTOR
      ) as HTMLElement | null;
      const containerHeight =
        containerEl?.getBoundingClientRect().height || containerEl?.clientHeight || 0;
      if (containerHeight < 1) return;
      userResizedRef.current = true;
      userBasePxRef.current = Math.max((next / 100) * containerHeight - barPxRef.current, 0);
      applyPanelHeight(userBasePxRef.current + barPxRef.current);
    },
    [applyPanelHeight]
  );

  useLayoutEffect(() => {
    const inner = innerRef.current;
    if (!inner) return;
    let footerEl: HTMLElement | null = null;
    const measure = () => setFooterPx(Math.ceil(footerEl?.getBoundingClientRect().height ?? 0));
    const resizeObserver = new ResizeObserver(measure);
    const follow = () => {
      const current = inner.querySelector<HTMLElement>(STATUS_FOOTER_SELECTOR);
      if (current === footerEl) return;
      if (footerEl) resizeObserver.unobserve(footerEl);
      footerEl = current;
      if (footerEl) resizeObserver.observe(footerEl);
      measure();
    };
    follow();
    const mutationObserver = new MutationObserver(follow);
    mutationObserver.observe(inner, { childList: true, subtree: true });
    return () => {
      mutationObserver.disconnect();
      resizeObserver.disconnect();
    };
  }, []);

  // Switching between the builder and the code editor starts again from that mode's default
  // height, instead of carrying over a drag made in the other one.
  useLayoutEffect(() => {
    userResizedRef.current = false;
  }, [builderActive]);

  // Nudge Monaco to lay out once the container has its real height.
  useEffect(() => {
    const timer = setTimeout(() => window.dispatchEvent(new Event('resize')), 100);
    return () => clearTimeout(timer);
  }, []);

  // Outside the builder, keep the default panel height at the dynamically
  // measured widgets bar height plus one editor line.
  useLayoutEffect(() => {
    if (builderActive || !innerRef.current) return;
    const inner = innerRef.current;
    let widgetsEl: HTMLElement | null = null;

    const measureAndApply = () => {
      if (userResizedRef.current || !widgetsEl) return;
      const widgetsPx = Math.max(widgetsEl.scrollHeight, widgetsEl.getBoundingClientRect().height);
      if (widgetsPx < 1) return;
      const footerHeight =
        inner.querySelector<HTMLElement>(STATUS_FOOTER_SELECTOR)?.getBoundingClientRect().height ??
        0;
      const naturalPx = Math.ceil(widgetsPx + QUERY_PANEL_EDITOR_LINE_PX + footerHeight);
      if (Math.abs(naturalPx - userBasePxRef.current) < 1) return;
      userBasePxRef.current = naturalPx;
      applyPanelHeight(userBasePxRef.current + barPxRef.current);
    };

    const resizeObserver = new ResizeObserver(measureAndApply);
    // The query panel can be re-mounted without this component re-rendering (e.g. it is keyed by
    // dataset), which replaces the widgets bar. Follow the current bar, or a wrap of the new one
    // (as when a source's toolbar is wider) would never grow the panel.
    const observeWidgetsRow = () => {
      const current = inner.querySelector<HTMLElement>(WIDGETS_ROW_SELECTOR);
      if (current === widgetsEl) return;
      if (widgetsEl) resizeObserver.unobserve(widgetsEl);
      widgetsEl = current;
      if (!widgetsEl) return;
      resizeObserver.observe(widgetsEl);
      measureAndApply();
    };

    observeWidgetsRow();
    const mutationObserver = new MutationObserver(observeWidgetsRow);
    mutationObserver.observe(inner, { childList: true });
    return () => {
      mutationObserver.disconnect();
      resizeObserver.disconnect();
    };
  }, [builderActive, applyPanelHeight, footerPx]);

  // Open the panel at the builder's natural height, and keep it matched to the builder.
  useBuilderPanelFit({
    innerRef,
    active: builderActive,
    collapsed: builderCollapsed,
    floorPx: minPx,
    basePxRef: userBasePxRef,
    userResizedRef,
    barPxRef,
    applyPanelHeight,
  });

  // Grow the panel to fit the generated-query bar when it appears, and
  // shrink it back by the same amount when it goes away. We use
  // `scrollHeight` so the measurement reflects the bar's natural size
  // even before the panel has grown to accommodate it.
  useLayoutEffect(() => {
    if (!showGeneratedQuery || !innerRef.current) {
      if (barPxRef.current > 0) {
        barPxRef.current = 0;
        applyPanelHeight(userBasePxRef.current);
      }
      return;
    }
    const target = innerRef.current.querySelector<HTMLElement>(GENERATED_QUERY_SELECTOR);
    if (!target) return;

    const measureAndApply = () => {
      const naturalPx = Math.max(target.scrollHeight, target.getBoundingClientRect().height);
      if (Math.abs(naturalPx - barPxRef.current) < 1) return;
      barPxRef.current = naturalPx;
      applyPanelHeight(userBasePxRef.current + barPxRef.current);
    };

    measureAndApply();
    const observer = new ResizeObserver(measureAndApply);
    observer.observe(target);
    return () => observer.disconnect();
  }, [showGeneratedQuery, lastExecutedTranslatedQuery, applyPanelHeight]);

  return (
    <EuiResizableContainer
      direction="vertical"
      className={`exploreResizableQueryContainer${
        isPromptMode ? ' exploreResizableQueryContainer--promptMode' : ''
      }`}
      onPanelWidthChange={handlePanelWidthChange}
      style={containerStyle}
    >
      {(EuiResizablePanel, EuiResizableButton) => (
        <>
          <EuiResizablePanel
            id="queryPanel"
            initialSize={initialSize}
            minSize={`${minPx}px`}
            paddingSize="none"
            className="exploreResizableQueryContainer__queryPanel"
            wrapperProps={{ className: 'exploreResizableQueryContainer__queryPanelWrapper' }}
          >
            <div ref={innerRef} className="exploreResizableQueryContainer__queryPanelInner">
              {queryPanel}
            </div>
          </EuiResizablePanel>
          <EuiResizableButton className="exploreResizableQueryContainer__resizeHandle" />
          <EuiResizablePanel
            id="contentPanel"
            initialSize={100 - initialSize}
            minSize="20%"
            paddingSize="none"
            className="exploreResizableQueryContainer__contentPanel"
            wrapperProps={{ className: 'exploreResizableQueryContainer__contentPanelWrapper' }}
          >
            {children}
          </EuiResizablePanel>
        </>
      )}
    </EuiResizableContainer>
  );
};
