/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { createContext, useContext } from 'react';
import { TraceRow } from '../hooks/tree_utils';
import { SessionRow } from '../../sessions/session_utils';
import type { QueryWarning } from '../../../../../../explore/public';

/**
 * One flyout slot for Agent Traces: either a trace or a session, never both stacked.
 * Moving between them (session -> one of its traces, trace -> its session) replaces the
 * flyout and is recorded as a drill-down: Back returns to the flyout the user came from and
 * forgets the one left, so there is no Forward and no loop between a trace and its session.
 *
 * Kept free of component imports so the trace and session flyouts can both use the
 * context without a circular import with the provider that renders them.
 */
export type FlyoutView =
  | {
      kind: 'trace';
      trace: TraceRow;
      fullTree?: TraceRow[];
      isLoadingFullTree?: boolean;
      fullTreeError?: string;
      /** Partial-result warnings of the query that fetched the tree. */
      fullTreeWarnings?: QueryWarning[];
    }
  | {
      kind: 'session';
      sessionId: string;
      /** Session row when already loaded (from the sessions list); fetched otherwise. */
      session?: SessionRow;
      /** Trace to focus when the session shows again (the one the user opened from it). */
      focusTraceId?: string;
      /** The agent run of that trace, when the trace lists several (parallel agents). */
      focusSpanId?: string;
      /** Session view and table tab the user left the session on, restored on Back. */
      sessionView?: SessionViewState;
    };

/** Where the user was in the session flyout: the conversation or the All traces/spans table. */
export interface SessionViewState {
  view: 'overview' | 'all';
  drillTab: 'traces' | 'spans';
}

/**
 * Flyouts visited since the flyout was opened from a table, as a stack: the last entry is the
 * one shown, and Back pops it.
 */
export interface FlyoutHistory {
  entries: FlyoutView[];
}

export const EMPTY_HISTORY: FlyoutHistory = { entries: [] };

export const currentView = (history: FlyoutHistory): FlyoutView | null =>
  history.entries[history.entries.length - 1] ?? null;

/** Depth of the flyout shown (0 for one opened from a table); -1 when none is open. */
export const historyDepth = (history: FlyoutHistory): number => history.entries.length - 1;

/** Start over with one flyout (opened from a table, not from another flyout). */
export const resetHistory = (view: FlyoutView): FlyoutHistory => ({ entries: [view] });

/**
 * Show a flyout reached from the current one. `updateCurrent` records state on the flyout
 * being left (e.g. the trace a session was left for), so going back restores it.
 */
export const pushHistory = (
  history: FlyoutHistory,
  view: FlyoutView,
  updateCurrent?: (current: FlyoutView) => FlyoutView
): FlyoutHistory => {
  const entries = [...history.entries];
  const last = entries.length - 1;
  if (updateCurrent && last >= 0) entries[last] = updateCurrent(entries[last]);
  return { entries: [...entries, view] };
};

/** Return to the flyout the current one was opened from, forgetting the current one. */
export const backHistory = (history: FlyoutHistory): FlyoutHistory =>
  history.entries.length > 1 ? { entries: history.entries.slice(0, -1) } : history;

/** The flyout the current one was opened from. */
export const previousView = (history: FlyoutHistory): FlyoutView | undefined =>
  history.entries[history.entries.length - 2];

export type TraceView = Extract<FlyoutView, { kind: 'trace' }>;
export type SessionView = Extract<FlyoutView, { kind: 'session' }>;

/**
 * Open a trace from the session flyout. When the session was itself opened from that same run,
 * go back to it instead of repeating it (no trace -> session -> trace loop). Otherwise, another
 * agent run of that trace included, drill down, recording on the session which run was opened
 * and where the session was left, so Back returns to the session with both restored.
 */
export const openTraceFromSession = (
  history: FlyoutHistory,
  next: TraceView,
  sessionView?: SessionViewState
): FlyoutHistory => {
  const previous = previousView(history);
  if (
    previous?.kind === 'trace' &&
    previous.trace.traceId === next.trace.traceId &&
    previous.trace.spanId === next.trace.spanId
  ) {
    return backHistory(history);
  }
  return pushHistory(history, next, (current) =>
    current.kind === 'session'
      ? {
          ...current,
          focusTraceId: next.trace.traceId,
          focusSpanId: next.trace.spanId,
          sessionView,
        }
      : current
  );
};

/**
 * Open a session from the trace flyout. When the trace was opened from that session, go back
 * to it; otherwise drill down with the trace (and its agent run) focused in the session.
 */
export const openSessionFromTrace = (history: FlyoutHistory, next: SessionView): FlyoutHistory => {
  const previous = previousView(history);
  if (previous?.kind === 'session' && previous.sessionId === next.sessionId) {
    return backHistory(history);
  }
  const current = currentView(history);
  return pushHistory(
    history,
    current?.kind === 'trace'
      ? { ...next, focusTraceId: current.trace.traceId, focusSpanId: current.trace.spanId }
      : next
  );
};

/** Where Back leads, for its label. */
export interface FlyoutHistoryTarget {
  kind: FlyoutView['kind'];
  /** Session id or trace name. */
  label: string;
}

const targetOf = (view: FlyoutView | undefined): FlyoutHistoryTarget | undefined => {
  if (!view) return undefined;
  return view.kind === 'session'
    ? { kind: 'session', label: view.sessionId }
    : { kind: 'trace', label: view.trace.name || view.trace.traceId };
};

/** Back for the flyout that is shown. */
export interface FlyoutNavigation {
  back?: FlyoutHistoryTarget;
  onBack: () => void;
}

export const navigationTargets = (history: FlyoutHistory) => ({
  back: targetOf(previousView(history)),
});

export interface OpenTraceOptions {
  /**
   * Opened from the session flyout: recorded in the flyout history (Back returns to the
   * session, with this trace focused) instead of starting a new one.
   */
  fromSession?: SessionRow;
  /** The session flyout's view and tab when the trace was opened, restored on Back. */
  sessionView?: SessionViewState;
}

export interface OpenSessionOptions {
  /** Opened from the trace flyout: recorded in the flyout history (Back returns to it). */
  fromTrace?: boolean;
}

export interface TraceFlyoutContextValue {
  /** Open the trace details flyout for a given trace/span row. */
  openFlyout: (trace: TraceRow, options?: OpenTraceOptions) => void;
  /** Open the session flyout, from a loaded session row or just its id. */
  openSession: (session: SessionRow | string, options?: OpenSessionOptions) => void;
  /** Close the currently open flyout. */
  closeFlyout: () => void;
  /**
   * Keep a session row that was fetched by id in its history entries, so going back to the
   * session reuses it instead of fetching it again.
   */
  cacheSession: (session: SessionRow) => void;
  /**
   * Update a trace's full tree and loading state after its fetch completes. Keyed by trace
   * id: the history can hold several traces, and a fetch may finish after the user moved on.
   */
  updateFlyoutFullTree: (
    traceId: string,
    fullTree: TraceRow[] | undefined,
    isLoading: boolean,
    /** The partial-result warnings of the fetch; empty when there are none. Required so no path forgets them. */
    warnings: QueryWarning[],
    error?: string
  ) => void;
  /** Id of the session shown in the flyout, if a session is open. */
  activeSessionId?: string;
}

export const TraceFlyoutContext = createContext<TraceFlyoutContextValue | null>(null);

export const useTraceFlyout = (): TraceFlyoutContextValue => {
  const ctx = useContext(TraceFlyoutContext);
  if (!ctx) {
    throw new Error('useTraceFlyout must be used within a TraceFlyoutProvider');
  }
  return ctx;
};
