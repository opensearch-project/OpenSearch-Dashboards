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
      if (enabled && succeededRef.current) setCollapsed(true);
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

  const expand = useCallback(() => setCollapsed(false), []);
  return { collapsed: collapsed && enabled, expand };
};
