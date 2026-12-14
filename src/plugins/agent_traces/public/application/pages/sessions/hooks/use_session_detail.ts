/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useState } from 'react';
import {
  QueryWarning,
  resetDismissedQueryWarnings,
  warningsOfResponse,
} from '../../../../../../explore/public';
import { usePPLQueryDeps } from '../../traces/hooks/use_ppl_query_deps';
import { transformPPLDataToTraceHits } from '../../traces/trace_details/traces/ppl_to_trace_hits';
import { TraceRow, buildFullSpanTree, hitsToAgentSpans } from '../../traces/hooks/tree_utils';
import { buildSessionSpansQuery, getSourceCommand, rawStart } from '../session_utils';
import { aiRootsOf } from '../../../utils/ai_root';

/** The session flyout runs its own span query, so its warning line dismisses on its own scope. */
export const SESSION_FLYOUT_DISMISS_SCOPE = 'agentTracesSessionFlyout';

export interface SessionTrace {
  traceId: string;
  /** Root row of the trace (carries input/output, latency, tokens). */
  root: TraceRow;
  /** Full span tree for the trace, as the trace flyout expects. */
  tree: TraceRow[];
  /** All spans of the trace flattened, earliest first. */
  spans: TraceRow[];
}

export interface UseSessionDetailResult {
  traces: SessionTrace[];
  loading: boolean;
  error: string | null;
  /** Partial-result warnings of the span query (the session may be missing spans). */
  warnings: QueryWarning[];
}

const flatten = (rows: TraceRow[], out: TraceRow[] = []): TraceRow[] => {
  for (const row of rows) {
    out.push(row);
    if (row.children?.length) flatten(row.children as TraceRow[], out);
  }
  return out;
};

/** Load every span of a session's traces and build one tree per trace, earliest trace first. */
export const useSessionDetail = (
  traceIds: string[] | null,
  formatTs: (ts: string) => string
): UseSessionDetailResult => {
  const { pplService, datasetParam, baseQueryString } = usePPLQueryDeps();
  const [traces, setTraces] = useState<SessionTrace[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [warnings, setWarnings] = useState<QueryWarning[]>([]);
  const key = traceIds ? traceIds.join(',') : '';

  useEffect(() => {
    if (!traceIds || traceIds.length === 0 || !pplService || !datasetParam || !baseQueryString) {
      setTraces([]);
      setWarnings([]);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    // A refetch is a new result: drop the last one's warnings and bring back a closed line.
    setWarnings([]);
    resetDismissedQueryWarnings(SESSION_FLYOUT_DISMISS_SCOPE);

    (async () => {
      try {
        // No time filter: a session's early turns can fall outside the picked range.
        const datasetWithoutTime = {
          id: datasetParam.id,
          title: datasetParam.title,
          type: datasetParam.type,
          ...(datasetParam.dataSource && { dataSource: datasetParam.dataSource }),
        };
        const source = getSourceCommand(baseQueryString);
        const response = await pplService.executeQuery(
          datasetWithoutTime as typeof datasetParam,
          buildSessionSpansQuery(source, traceIds)
        );
        const spans = hitsToAgentSpans(transformPPLDataToTraceHits(response));

        const byTrace = new Map<string, typeof spans>();
        for (const span of spans) {
          const list = byTrace.get(span.traceId) ?? [];
          list.push(span);
          byTrace.set(span.traceId, list);
        }

        const result: SessionTrace[] = [];
        for (const [traceId, traceSpans] of byTrace) {
          const tree = buildFullSpanTree(traceSpans, formatTs) as TraceRow[];
          const all = flatten(tree);
          // One entry per span that represents the trace, by the same rule as the Sessions list
          // (`aiRootsOf`), so parallel agents behind one HTTP root each show their messages and
          // tokens. Falls back to the root, or the first span when the root was not exported.
          const aiRoots = aiRootsOf(all);
          const roots =
            aiRoots.length > 0 ? aiRoots : [tree.find((r) => !r.parentSpanId) ?? tree[0]];
          for (const root of roots) {
            if (root) result.push({ traceId, root, tree, spans: all });
          }
        }
        result.sort((a, b) => rawStart(a.root).localeCompare(rawStart(b.root)));

        if (!cancelled) {
          setTraces(result);
          setWarnings(warningsOfResponse(response));
        }
      } catch (err) {
        if (!cancelled) {
          setError((err as Error).message || 'Failed to load session');
          setWarnings([]);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, pplService, datasetParam, baseQueryString, formatTs]);

  return { traces, loading, error, warnings };
};
