/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */
import React, { useState, useCallback, useMemo } from 'react';
import { TraceDetailsFlyout } from './trace_details_flyout';
import { TraceRow } from '../hooks/tree_utils';
import { getTimestampFormatters } from '../hooks/timestamp_formatters';
import { useSidebarPanel } from '../../../../components/container/bottom_container/sidebar_panel_context';
import { useOpenSearchDashboards } from '../../../../../../opensearch_dashboards_react/public';
import { AgentTracesServices } from '../../../../types';
import { SessionFlyoutHost } from '../../sessions/session_flyout_host';
import { SessionRow } from '../../sessions/session_utils';
import type { QueryWarning } from '../../../../../../explore/public';
import {
  EMPTY_HISTORY,
  FlyoutHistory,
  FlyoutNavigation,
  OpenSessionOptions,
  OpenTraceOptions,
  TraceFlyoutContext,
  TraceFlyoutContextValue,
  SessionView,
  TraceView,
  currentView,
  historyDepth,
  backHistory,
  navigationTargets,
  openSessionFromTrace,
  openTraceFromSession,
  resetHistory,
} from './trace_flyout_state';

export { useTraceFlyout } from './trace_flyout_state';

/**
 * Hosts the single Agent Traces flyout. A trace and a session never stack: opening one
 * replaces the other. Moves between them are kept in a history, so Back in the flyout
 * header returns to the flyout the user came from.
 */
export const TraceFlyoutProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [history, setHistory] = useState<FlyoutHistory>(EMPTY_HISTORY);
  const view = currentView(history);
  const { collapseSidebar } = useSidebarPanel();
  const { services } = useOpenSearchDashboards<AgentTracesServices>();

  const { formatTs } = useMemo(
    () => getTimestampFormatters(services?.uiSettings),
    [services?.uiSettings]
  );

  const openFlyout = useCallback(
    (trace: TraceRow, options?: OpenTraceOptions) => {
      collapseSidebar();
      const next: TraceView = {
        kind: 'trace',
        trace,
        fullTree: undefined,
        isLoadingFullTree: true,
        fullTreeError: undefined,
      };
      setHistory((prev) =>
        options?.fromSession
          ? openTraceFromSession(prev, next, options.sessionView)
          : resetHistory(next)
      );
    },
    [collapseSidebar]
  );

  const openSession = useCallback(
    (session: SessionRow | string, options?: OpenSessionOptions) => {
      collapseSidebar();
      const next: SessionView =
        typeof session === 'string'
          ? { kind: 'session', sessionId: session }
          : { kind: 'session', sessionId: session.sessionId, session };
      setHistory((prev) =>
        options?.fromTrace ? openSessionFromTrace(prev, next) : resetHistory(next)
      );
    },
    [collapseSidebar]
  );

  const closeFlyout = useCallback(() => {
    setHistory(EMPTY_HISTORY);
  }, []);

  const cacheSession = useCallback((session: SessionRow) => {
    setHistory((prev) => ({
      ...prev,
      entries: prev.entries.map((entry) =>
        entry.kind === 'session' && entry.sessionId === session.sessionId && !entry.session
          ? { ...entry, session }
          : entry
      ),
    }));
  }, []);

  const updateFlyoutFullTree = useCallback(
    (
      traceId: string,
      fullTree: TraceRow[] | undefined,
      isLoading: boolean,
      error?: string,
      warnings?: QueryWarning[]
    ) => {
      setHistory((prev) => ({
        ...prev,
        // Only that trace's entries, shown or not: its fetch may finish after the user moved
        // on, and other traces in the history keep their own trees.
        entries: prev.entries.map((entry) =>
          entry.kind === 'trace' && entry.trace.traceId === traceId
            ? {
                ...entry,
                fullTree,
                isLoadingFullTree: isLoading,
                fullTreeError: error,
                fullTreeWarnings: warnings,
              }
            : entry
        ),
      }));
    },
    []
  );

  const navigation = useMemo<FlyoutNavigation>(
    () => ({
      ...navigationTargets(history),
      onBack: () => setHistory((prev) => backHistory(prev)),
    }),
    [history]
  );

  const activeSessionId = view?.kind === 'session' ? view.sessionId : undefined;

  const value = useMemo<TraceFlyoutContextValue>(
    () => ({
      openFlyout,
      openSession,
      closeFlyout,
      cacheSession,
      updateFlyoutFullTree,
      activeSessionId,
    }),
    [openFlyout, openSession, closeFlyout, cacheSession, updateFlyoutFullTree, activeSessionId]
  );

  return (
    <TraceFlyoutContext.Provider value={value}>
      {children}
      {view?.kind === 'trace' && (
        <TraceDetailsFlyout
          // Each history entry gets a fresh flyout (selected span, tab).
          key={`trace-${historyDepth(history)}-${view.trace.id}`}
          trace={view.trace}
          onClose={closeFlyout}
          fullTree={view.fullTree}
          isLoadingFullTree={view.isLoadingFullTree}
          fullTreeError={view.fullTreeError}
          fullTreeWarnings={view.fullTreeWarnings}
          onOpenSession={(session) => openSession(session, { fromTrace: true })}
          navigation={navigation}
        />
      )}
      {view?.kind === 'session' && (
        <SessionFlyoutHost
          // A new session gets a fresh flyout (focused trace, view and tab reset).
          key={`session-${historyDepth(history)}-${view.sessionId}`}
          sessionId={view.sessionId}
          session={view.session}
          focusTraceId={view.focusTraceId}
          focusSpanId={view.focusSpanId}
          sessionView={view.sessionView}
          onLoaded={cacheSession}
          formatTs={formatTs}
          onClose={closeFlyout}
          navigation={navigation}
        />
      )}
    </TraceFlyoutContext.Provider>
  );
};
