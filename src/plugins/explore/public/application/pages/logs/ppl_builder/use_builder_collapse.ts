/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { onBuilderRun } from './builder_run_signal';

/**
 * Whether the builder is collapsed to its summary. It collapses when a run the person asked for
 * (see `markBuilderRun`) finishes successfully, and opens again when asked to. A run that fails
 * leaves the builder open, so the conditions can be fixed; the page's own queries (first load,
 * auto-refresh, a new time range) never collapse it.
 */
export const useBuilderCollapse = (isRunning: boolean, succeeded: boolean, enabled = true) => {
  const [collapsed, setCollapsed] = useState(false);
  const wasRunning = useRef(isRunning);
  const requested = useRef(false);
  // Whether the builder was opened from its summary, so Esc may fold it back.
  const reopened = useRef(false);
  const succeededRef = useRef(succeeded);
  succeededRef.current = succeeded;
  const enabledRef = useRef(enabled);
  enabledRef.current = enabled;

  useEffect(
    () =>
      onBuilderRun(() => {
        // A run made in Code mode is not one the builder folds for.
        if (enabledRef.current) requested.current = true;
      }),
    []
  );

  useEffect(() => {
    if (wasRunning.current && !isRunning && requested.current) {
      requested.current = false;
      if (enabled && succeededRef.current) {
        reopened.current = false;
        setCollapsed(true);
      }
    }
    wasRunning.current = isRunning;
  }, [isRunning, enabled]);

  // A builder that is not on screen (Code mode) comes back open, and a run asked for there is not
  // one that folds it when the person returns.
  useEffect(() => {
    if (!enabled) {
      setCollapsed(false);
      requested.current = false;
    }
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
