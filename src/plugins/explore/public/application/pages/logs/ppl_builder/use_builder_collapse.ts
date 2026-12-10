/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Whether the builder is collapsed to its summary. It collapses when a run the person asked for
 * (`foldRequested`, set by the run itself: Run, Refresh, Update, Cmd/Ctrl+Enter, a range picked in
 * the date picker) settles with
 * results, and opens again when asked to. A run that fails, or is stopped or replaced, leaves the
 * builder open so the conditions can be fixed; the page's own queries (first load, auto-refresh, a
 * new time range or dataset) never collapse it. `onRunSettled` is called when the asked-for run
 * ends, whichever way, so the request is used up.
 */
export const useBuilderCollapse = (
  isRunning: boolean,
  succeeded: boolean,
  enabled: boolean,
  foldRequested: boolean,
  onRunSettled: () => void
) => {
  const [collapsed, setCollapsed] = useState(false);
  const wasRunning = useRef(isRunning);
  // Whether the builder was on screen when the run began: a run made in Code mode is not one it
  // folds for, even if the person switches to it while the run is under way.
  const enabledAtStart = useRef(enabled);
  // Whether the builder was opened from its summary, so Esc may fold it back.
  const reopened = useRef(false);
  const succeededRef = useRef(succeeded);
  succeededRef.current = succeeded;
  const foldRequestedRef = useRef(foldRequested);
  foldRequestedRef.current = foldRequested;
  const onRunSettledRef = useRef(onRunSettled);
  onRunSettledRef.current = onRunSettled;

  useEffect(() => {
    if (!wasRunning.current && isRunning) enabledAtStart.current = enabled;
    if (wasRunning.current && !isRunning && foldRequestedRef.current) {
      onRunSettledRef.current();
      if (enabled && enabledAtStart.current && succeededRef.current) {
        reopened.current = false;
        setCollapsed(true);
      }
    }
    wasRunning.current = isRunning;
  }, [isRunning, enabled]);

  // A builder that is not on screen (Code mode) comes back open.
  useEffect(() => {
    if (!enabled) setCollapsed(false);
  }, [enabled]);

  const expand = useCallback(() => {
    reopened.current = true;
    setCollapsed(false);
  }, []);
  /** Folds it back to the summary, if it was opened from there. The caller checks nothing changed. */
  const foldBack = useCallback(() => {
    if (!reopened.current) return;
    reopened.current = false;
    setCollapsed(true);
  }, []);
  return { collapsed: collapsed && enabled, expand, foldBack };
};
