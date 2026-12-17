/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useState } from 'react';
import type { HttpStart } from 'opensearch-dashboards/public';
import {
  Query,
  TimefilterContract,
  cancelPPLAnalyze,
  clearPPLAnalyzeResult,
  getPPLAnalyzeResult$,
  setPPLAnalyzeOpen,
} from '../../../../data/public';
import { runPPLAnalyzeWithSource } from '../../application/utils/languages';
import { useAnalyzePanelState } from '../query_panel/query_panel_widgets/use_analyze_panel_state';

interface UseAnalyzeQueryOptions {
  /** `explore.pplAnalyze.enabled`: with it off nothing here does anything. */
  enabled: boolean;
  /** The query the page holds (its last committed one). */
  query: Query;
  http: HttpStart;
  timefilter: TimefilterContract;
}

/**
 * Inspect query: runs PPL analyze on a query and holds what the panel shows. One hook for every page
 * that offers it (Logs, Traces, Agent Traces), so the open, close and clean-up rules are the same.
 *
 * `toggle(text)` analyzes `text` when it is given (the visual builder's draft, which the page does
 * not hold) and the page's own query otherwise. While the panel is open, every Run analyzes again.
 */
export const useAnalyzeQuery = ({ enabled, query, http, timefilter }: UseAnalyzeQueryOptions) => {
  const { isOpen, setIsOpen, hasResult, isLoading } = useAnalyzePanelState();
  const [result, setResult] = useState(() => getPPLAnalyzeResult$().getValue());

  useEffect(() => {
    const subscription = getPPLAnalyzeResult$().subscribe(setResult);
    return () => {
      subscription.unsubscribe();
      // Leaving the page: cancel an analysis still running and drop the stored result, so a stale
      // one can't reappear on the next page that offers it.
      cancelPPLAnalyze();
      clearPPLAnalyzeResult();
      setPPLAnalyzeOpen(false);
    };
  }, []);

  const close = useCallback(() => {
    // Closing abandons any analysis under way: cancel it on the server and drop its result.
    cancelPPLAnalyze();
    clearPPLAnalyzeResult();
    setIsOpen(false);
    setPPLAnalyzeOpen(false);
  }, [setIsOpen]);

  const toggle = useCallback(
    (text?: string) => {
      if (isOpen) {
        close();
        return;
      }
      runPPLAnalyzeWithSource({
        query: text === undefined ? query : { ...query, query: text },
        http,
        timefilter,
      });
      setIsOpen(true);
      setPPLAnalyzeOpen(true);
    },
    [isOpen, close, query, http, timefilter, setIsOpen]
  );

  // A Run while the panel is open analyzes the query that ran. Nothing happens when it is closed.
  const refresh = useCallback(
    (text?: string) => {
      runPPLAnalyzeWithSource({
        query: text === undefined ? query : { ...query, query: text },
        http,
        timefilter,
        onlyIfOpen: true,
      });
    },
    [query, http, timefilter]
  );

  const isShown = enabled && isOpen && (isLoading || Boolean(result));
  return {
    enabled,
    isOpen: enabled && isOpen,
    hasResult,
    isLoading,
    result,
    isShown,
    toggle,
    refresh,
    close,
  };
};

export type AnalyzeQuery = ReturnType<typeof useAnalyzeQuery>;
