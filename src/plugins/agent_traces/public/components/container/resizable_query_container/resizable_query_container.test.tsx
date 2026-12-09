/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { render, screen, act, fireEvent } from '@testing-library/react';
import { ResizableQueryContainer, getInitialQueryPanelSize } from './resizable_query_container';

// Mock the scss import
jest.mock('./resizable_query_container.scss', () => ({}));

// Mock react-redux
const mockUseSelector = jest.fn();
jest.mock('react-redux', () => ({
  useSelector: (selector: any) => mockUseSelector(selector),
}));

// Mock the selectors module
jest.mock('../../../application/utils/state_management/selectors', () => ({
  selectLastExecutedTranslatedQuery: jest.fn(),
  selectIsPromptEditorMode: 'selectIsPromptEditorMode',
}));

// Mock ResizeObserver (still needed by EUI internals)
const mockObserve = jest.fn();
const mockDisconnect = jest.fn();
const resizeObserverCallbacks: ResizeObserverCallback[] = [];
// What each observer currently watches, to fire only the observers of a given element.
const resizeObserverTargets = new Map<ResizeObserverCallback, Set<Element>>();
global.ResizeObserver = jest.fn().mockImplementation((callback: ResizeObserverCallback) => {
  resizeObserverCallbacks.push(callback);
  const targets = new Set<Element>();
  resizeObserverTargets.set(callback, targets);
  return {
    observe: jest.fn((target: Element) => {
      targets.add(target);
      mockObserve(target);
    }),
    unobserve: jest.fn((target: Element) => targets.delete(target)),
    disconnect: jest.fn(() => {
      targets.clear();
      mockDisconnect();
    }),
  };
});

const resizeElement = (target: Element) =>
  resizeObserverCallbacks
    .filter((callback) => resizeObserverTargets.get(callback)?.has(target))
    .forEach((callback) => callback([] as ResizeObserverEntry[], {} as ResizeObserver));

// Track resize events
const resizeEvents: Event[] = [];
const originalDispatchEvent = window.dispatchEvent;

describe('ResizableQueryContainer', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    resizeEvents.length = 0;
    resizeObserverCallbacks.length = 0;
    resizeObserverTargets.clear();
    mockObserve.mockClear();
    mockDisconnect.mockClear();
    // Default: not in prompt mode (PPL/resizable path)
    mockUseSelector.mockImplementation((selector: any) => {
      if (selector === 'selectIsPromptEditorMode') return false;
      return '';
    });
    window.dispatchEvent = jest.fn((event: Event) => {
      resizeEvents.push(event);
      return originalDispatchEvent.call(window, event);
    });
  });

  afterEach(() => {
    jest.useRealTimers();
    window.dispatchEvent = originalDispatchEvent;
  });

  const queryPanel = <div data-test-subj="query-panel">Query Panel</div>;
  const content = <div data-test-subj="content-panel">Content</div>;

  const renderComponent = () => {
    return render(
      <ResizableQueryContainer queryPanel={queryPanel}>{content}</ResizableQueryContainer>
    );
  };

  it('renders the query panel and content', () => {
    renderComponent();

    expect(screen.getByTestId('query-panel')).toBeInTheDocument();
    expect(screen.getByTestId('content-panel')).toBeInTheDocument();
  });

  it('renders the resizable container with vertical direction', () => {
    renderComponent();

    const container = document.querySelector('.agentTracesResizableQueryContainer');
    expect(container).toBeInTheDocument();
  });

  it('renders the query panel inner wrapper', () => {
    renderComponent();

    const inner = document.querySelector('.agentTracesResizableQueryContainer__queryPanelInner');
    expect(inner).toBeInTheDocument();
  });

  it('renders the resize handle', () => {
    renderComponent();

    const handle = document.querySelector('.agentTracesResizableQueryContainer__resizeHandle');
    expect(handle).toBeInTheDocument();
  });

  it('uses the fixed pixel height on the first render without a settle pass', () => {
    renderComponent();

    const container = document.querySelector('.agentTracesResizableQueryContainer') as HTMLElement;
    expect(container.style.getPropertyValue('--agent-traces-query-panel-height')).toBe('72px');
    expect(mockObserve.mock.calls.filter(([target]) => target === container)).toHaveLength(1);

    act(() => {
      jest.runOnlyPendingTimers();
    });

    expect(container.style.getPropertyValue('--agent-traces-query-panel-height')).toBe('72px');
  });

  it('updates the fixed pixel height when EUI resizes the panel', () => {
    renderComponent();

    const container = document.querySelector('.agentTracesResizableQueryContainer') as HTMLElement;
    const queryPanelWrapper = document.querySelector(
      '.agentTracesResizableQueryContainer__queryPanelWrapper'
    ) as HTMLElement;
    const contentPanel = document.querySelector(
      '.agentTracesResizableQueryContainer__contentPanelWrapper'
    ) as HTMLElement;
    const rect = (height: number) =>
      ({
        width: 1000,
        height,
        top: 0,
        right: 1000,
        bottom: height,
        left: 0,
        x: 0,
        y: 0,
        toJSON: () => ({}),
      }) as DOMRect;
    jest.spyOn(container, 'getBoundingClientRect').mockReturnValue(rect(800));
    jest.spyOn(queryPanelWrapper, 'getBoundingClientRect').mockReturnValue(rect(82));
    jest.spyOn(contentPanel, 'getBoundingClientRect').mockReturnValue(rect(686));

    act(() => {
      resizeObserverCallbacks.forEach((callback) =>
        callback([] as ResizeObserverEntry[], {} as ResizeObserver)
      );
    });
    fireEvent.keyDown(
      document.querySelector('.agentTracesResizableQueryContainer__resizeHandle') as HTMLElement,
      { key: 'ArrowDown' }
    );

    expect(container.style.getPropertyValue('--agent-traces-query-panel-height')).toBe('92px');
  });

  it('dispatches resize event on mount for Monaco layout', () => {
    renderComponent();

    act(() => {
      jest.advanceTimersByTime(100);
    });

    const resizeDispatched = resizeEvents.some((e) => e.type === 'resize');
    expect(resizeDispatched).toBe(true);
  });

  it('computes initial size based on viewport height', () => {
    Object.defineProperty(window, 'innerHeight', {
      value: 768,
      writable: true,
      configurable: true,
    });
    // 72 / 768 * 100 ≈ 9.38%
    expect(getInitialQueryPanelSize()).toBeCloseTo(9.38, 0);
  });

  it('clamps initial size to minimum 5%', () => {
    Object.defineProperty(window, 'innerHeight', {
      value: 2000,
      writable: true,
      configurable: true,
    });
    // 72 / 2000 * 100 = 3.6%, clamped to 5%
    expect(getInitialQueryPanelSize()).toBe(5);
  });

  it('clamps initial size to maximum 15%', () => {
    Object.defineProperty(window, 'innerHeight', {
      value: 200,
      writable: true,
      configurable: true,
    });
    // 72 / 200 * 100 = 36%, clamped to 15%
    expect(getInitialQueryPanelSize()).toBe(15);
  });

  it('dispatches resize event after mount timeout', () => {
    renderComponent();

    // No resize events should have been dispatched yet (timer hasn't fired)
    const preTimerResizes = resizeEvents.filter((e) => e.type === 'resize').length;

    act(() => {
      jest.advanceTimersByTime(100);
    });

    const postTimerResizes = resizeEvents.filter((e) => e.type === 'resize').length;
    expect(postTimerResizes).toBeGreaterThan(preTimerResizes);
  });

  describe('builder mode', () => {
    const builderPanel = (
      <div data-test-subj="query-panel">
        <div className="plqBuilder">Builder</div>
      </div>
    );

    const queryPanelSize = () =>
      parseFloat(
        (
          document.querySelector('.agentTracesResizableQueryContainer') as HTMLElement
        ).style.getPropertyValue('--agent-traces-query-panel-height')
      );

    const renderBuilder = (natural: number) => {
      const result = render(
        <ResizableQueryContainer queryPanel={builderPanel}>{content}</ResizableQueryContainer>
      );
      const containerEl = document.querySelector(
        '.agentTracesResizableQueryContainer'
      ) as HTMLElement;
      const builderEl = document.querySelector('.plqBuilder') as HTMLElement;
      Object.defineProperty(containerEl, 'clientHeight', { value: 800, configurable: true });
      // jsdom reports 0 for every rect, so the panel-chrome term measures as 0
      // and the builder's own scrollHeight is the whole natural height.
      Object.defineProperty(builderEl, 'scrollHeight', { value: natural, configurable: true });
      return result;
    };

    it('grows the query panel to the builder height', () => {
      const { rerender } = renderBuilder(400);

      act(() => {
        rerender(
          <ResizableQueryContainer queryPanel={builderPanel} builderActive>
            {content}
          </ResizableQueryContainer>
        );
      });

      expect(queryPanelSize()).toBe(400);
    });

    it('leaves the panel alone when the builder already fits', () => {
      const { rerender } = renderBuilder(10);
      const before = queryPanelSize();

      act(() => {
        rerender(
          <ResizableQueryContainer queryPanel={builderPanel} builderActive>
            {content}
          </ResizableQueryContainer>
        );
      });

      expect(queryPanelSize()).toBe(before);
    });

    it('follows a builder that is rebuilt, not the one that was removed', async () => {
      const panelOf = (key: string) => (
        <div data-test-subj="query-panel" key={key}>
          <div className="plqBuilder" data-key={key}>
            Builder
          </div>
        </div>
      );
      const { rerender } = renderBuilder(400);
      act(() => {
        rerender(
          <ResizableQueryContainer queryPanel={panelOf('a')} builderActive>
            {content}
          </ResizableQueryContainer>
        );
      });
      // A saved query loads: the builder is a new element.
      await act(async () => {
        rerender(
          <ResizableQueryContainer queryPanel={panelOf('b')} builderActive>
            {content}
          </ResizableQueryContainer>
        );
      });
      const rebuilt = document.querySelector('.plqBuilder[data-key="b"]') as HTMLElement;
      Object.defineProperty(rebuilt, 'scrollHeight', { value: 250, configurable: true });
      act(() => {
        jest.runOnlyPendingTimers();
      });
      act(() => resizeElement(rebuilt));
      expect(queryPanelSize()).toBe(250);
    });

    it('lets the user drag the resizer smaller than the builder height', () => {
      const { rerender } = renderBuilder(400);

      const containerEl = document.querySelector(
        '.agentTracesResizableQueryContainer'
      ) as HTMLElement;
      const queryPanelWrapper = document.querySelector(
        '.agentTracesResizableQueryContainer__queryPanelWrapper'
      ) as HTMLElement;
      const contentPanel = document.querySelector(
        '.agentTracesResizableQueryContainer__contentPanelWrapper'
      ) as HTMLElement;
      const rect = (height: number) =>
        ({
          width: 1000,
          height,
          top: 0,
          right: 1000,
          bottom: height,
          left: 0,
          x: 0,
          y: 0,
          toJSON: () => ({}),
        }) as DOMRect;
      jest.spyOn(containerEl, 'getBoundingClientRect').mockReturnValue(rect(800));
      jest.spyOn(queryPanelWrapper, 'getBoundingClientRect').mockReturnValue(rect(82));
      jest.spyOn(contentPanel, 'getBoundingClientRect').mockReturnValue(rect(686));

      act(() => {
        rerender(
          <ResizableQueryContainer queryPanel={builderPanel} builderActive>
            {content}
          </ResizableQueryContainer>
        );
      });
      // Panel grew to the builder's natural height as its default.
      expect(queryPanelSize()).toBe(400);

      // User drags the resizer — EUI's ResizeObserver + arrow keys reports a
      // new panel size, which flips the "user resized" flag.
      act(() => {
        resizeObserverCallbacks.forEach((callback) =>
          callback([] as ResizeObserverEntry[], {} as ResizeObserver)
        );
      });
      fireEvent.keyDown(
        document.querySelector('.agentTracesResizableQueryContainer__resizeHandle') as HTMLElement,
        { key: 'ArrowUp' }
      );
      const afterDrag = queryPanelSize();
      expect(afterDrag).toBeLessThan(400);

      // The builder observer firing again must not push the panel back up.
      act(() => {
        resizeObserverCallbacks.forEach((callback) =>
          callback([] as ResizeObserverEntry[], {} as ResizeObserver)
        );
      });
      expect(queryPanelSize()).toBe(afterDrag);

      // Folding the builder to its summary is a new shape for the panel: it follows the builder
      // again, even after a drag, and shrinks to it (never below one line of the editor).
      const builderEl = document.querySelector('.plqBuilder') as HTMLElement;
      Object.defineProperty(builderEl, 'scrollHeight', { value: 60, configurable: true });
      act(() => {
        rerender(
          <ResizableQueryContainer queryPanel={builderPanel} builderActive builderCollapsed>
            {content}
          </ResizableQueryContainer>
        );
      });
      expect(queryPanelSize()).toBe(72);

      // Opening it again grows the panel back to the rows.
      Object.defineProperty(builderEl, 'scrollHeight', { value: 400, configurable: true });
      act(() => {
        rerender(
          <ResizableQueryContainer queryPanel={builderPanel} builderActive>
            {content}
          </ResizableQueryContainer>
        );
      });
      expect(queryPanelSize()).toBe(400);
    });
  });

  describe('widgets bar sizing', () => {
    const panelWithWidgets = (
      <div data-test-subj="query-panel">
        <div className="agentTracesQueryPanelWidgets">Widgets</div>
      </div>
    );

    const queryPanelSize = () =>
      parseFloat(
        (
          document.querySelector('.agentTracesResizableQueryContainer') as HTMLElement
        ).style.getPropertyValue('--agent-traces-query-panel-height')
      );

    it('grows the default panel height when the widgets bar wraps to more rows', () => {
      render(
        <ResizableQueryContainer queryPanel={panelWithWidgets}>{content}</ResizableQueryContainer>
      );
      const widgetsEl = document.querySelector('.agentTracesQueryPanelWidgets') as HTMLElement;
      Object.defineProperty(widgetsEl, 'scrollHeight', { value: 54, configurable: true });

      act(() => {
        resizeObserverCallbacks.forEach((callback) =>
          callback([] as ResizeObserverEntry[], {} as ResizeObserver)
        );
      });

      // 54px widgets bar + 42px editor line.
      expect(queryPanelSize()).toBe(96);
    });

    it('follows a re-mounted query panel and grows when its widgets bar wraps', async () => {
      // The logs page keys its query panel by dataset, so a source switch replaces the widgets
      // bar without re-rendering this container.
      const keyedPanel = (key: string) => (
        <div key={key} data-test-subj="query-panel">
          <div className="agentTracesQueryPanelWidgets">Widgets</div>
        </div>
      );
      const { rerender } = render(
        <ResizableQueryContainer queryPanel={keyedPanel('a')}>{content}</ResizableQueryContainer>
      );
      const firstWidgetsEl = document.querySelector('.agentTracesQueryPanelWidgets');

      rerender(
        <ResizableQueryContainer queryPanel={keyedPanel('b')}>{content}</ResizableQueryContainer>
      );
      // MutationObserver callbacks run as microtasks.
      await act(async () => {});
      const widgetsEl = document.querySelector('.agentTracesQueryPanelWidgets') as HTMLElement;
      expect(widgetsEl).not.toBe(firstWidgetsEl);

      // The new source's toolbar wraps to two rows.
      Object.defineProperty(widgetsEl, 'scrollHeight', { value: 54, configurable: true });
      act(() => resizeElement(widgetsEl));

      // 54px widgets bar + 42px editor line.
      expect(queryPanelSize()).toBe(96);
    });

    it('starts again from the default height after switching modes, instead of keeping a drag', () => {
      const panelWithBuilder = (
        <div data-test-subj="query-panel">
          <div className="agentTracesQueryPanelWidgets">Widgets</div>
          <div className="plqBuilder">Builder</div>
        </div>
      );
      const { rerender } = render(
        <ResizableQueryContainer queryPanel={panelWithBuilder}>{content}</ResizableQueryContainer>
      );

      const containerEl = document.querySelector(
        '.agentTracesResizableQueryContainer'
      ) as HTMLElement;
      const queryPanelWrapper = document.querySelector(
        '.agentTracesResizableQueryContainer__queryPanelWrapper'
      ) as HTMLElement;
      const contentPanel = document.querySelector(
        '.agentTracesResizableQueryContainer__contentPanelWrapper'
      ) as HTMLElement;
      const rect = (height: number) =>
        ({
          width: 1000,
          height,
          top: 0,
          right: 1000,
          bottom: height,
          left: 0,
          x: 0,
          y: 0,
          toJSON: () => ({}),
        }) as DOMRect;
      jest.spyOn(containerEl, 'getBoundingClientRect').mockReturnValue(rect(800));
      jest.spyOn(queryPanelWrapper, 'getBoundingClientRect').mockReturnValue(rect(300));
      jest.spyOn(contentPanel, 'getBoundingClientRect').mockReturnValue(rect(500));
      const builderEl = document.querySelector('.plqBuilder') as HTMLElement;
      Object.defineProperty(builderEl, 'scrollHeight', { value: 400, configurable: true });

      // User drags the resizer in code mode to a custom height.
      act(() => {
        resizeObserverCallbacks.forEach((callback) =>
          callback([] as ResizeObserverEntry[], {} as ResizeObserver)
        );
      });
      fireEvent.keyDown(
        document.querySelector('.agentTracesResizableQueryContainer__resizeHandle') as HTMLElement,
        { key: 'ArrowDown' }
      );
      const dragged = queryPanelSize();

      act(() => {
        rerender(
          <ResizableQueryContainer queryPanel={panelWithBuilder} builderActive>
            {content}
          </ResizableQueryContainer>
        );
      });
      // The drag was made in the other mode: the builder opens at its own height, its content (400).
      expect(dragged).not.toBe(400);
      expect(queryPanelSize()).toBe(400);
    });
  });

  describe('prompt mode', () => {
    beforeEach(() => {
      mockUseSelector.mockImplementation((selector: any) => {
        if (selector === 'selectIsPromptEditorMode') return true;
        return '';
      });
    });

    it('adds the prompt mode class to the container', () => {
      renderComponent();

      const container = document.querySelector('.agentTracesResizableQueryContainer--promptMode');
      expect(container).toBeInTheDocument();
    });

    it('still renders query panel, content, and resize handle in the DOM', () => {
      renderComponent();

      expect(screen.getByTestId('query-panel')).toBeInTheDocument();
      expect(screen.getByTestId('content-panel')).toBeInTheDocument();

      // Resize handle is still in the DOM (just hidden via CSS)
      const handle = document.querySelector('.agentTracesResizableQueryContainer__resizeHandle');
      expect(handle).toBeInTheDocument();
    });
  });
});
