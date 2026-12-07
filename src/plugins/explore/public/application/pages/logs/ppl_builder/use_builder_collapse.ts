/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Whether the builder is collapsed to its summary: it collapses when a run finishes (Run, Refresh
 * or Cmd/Ctrl+Enter alike) and opens again when asked to. A run already under way when the builder
 * appears (the page's own first query) is not one the person made, so it does not collapse it.
 */
export const useBuilderCollapse = (isRunning: boolean, enabled = true) => {
  const [collapsed, setCollapsed] = useState(false);
  const wasRunning = useRef(isRunning);
  const skipNext = useRef(isRunning);

  useEffect(() => {
    if (wasRunning.current && !isRunning) {
      if (skipNext.current) skipNext.current = false;
      else if (enabled) setCollapsed(true);
    }
    wasRunning.current = isRunning;
  }, [isRunning, enabled]);

  // A builder that is not on screen (Code mode) comes back open.
  useEffect(() => {
    if (!enabled) setCollapsed(false);
  }, [enabled]);

  const expand = useCallback(() => setCollapsed(false), []);
  return { collapsed: collapsed && enabled, expand };
};
