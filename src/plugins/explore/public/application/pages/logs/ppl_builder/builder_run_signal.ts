/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

type Listener = () => void;
const listeners = new Set<Listener>();

/**
 * Says that the person ran the query (Run or Refresh, Update, Cmd/Ctrl+Enter). The page also runs
 * queries on its own (auto-refresh, a new time range or dataset), and those must not fold the
 * builder: only a run somebody asked for does.
 */
export const markBuilderRun = () => listeners.forEach((listener) => listener());

export const onBuilderRun = (listener: Listener) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};
