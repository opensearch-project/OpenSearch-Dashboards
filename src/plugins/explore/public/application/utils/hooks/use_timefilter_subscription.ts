/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useRef } from 'react';
import { useSelector, useDispatch, useStore } from 'react-redux';
import { ExploreServices } from '../../../types';
import { RootState } from '../state_management/store';
import {
  defaultPrepareQueryString,
  executeQueries,
} from '../state_management/actions/query_actions';
import { clearQueryStatusMap, clearResults } from '../state_management/slices';
import { QueryExecutionStatus } from '../state_management/types';
import { datasetRequiresExplicitRun } from '../requires_explicit_run';
import { isStreamingQueryAbortable } from '../streaming/streaming_abort_registry';

// The streamed results table's key while its run is still polling.
const getPollingStreamedTable = (state: RootState): string | undefined => {
  let cacheKey: string;
  try {
    cacheKey = defaultPrepareQueryString(state.query);
  } catch {
    return undefined;
  }
  if (!isStreamingQueryAbortable(cacheKey)) return undefined;
  return state.queryEditor?.queryStatusMap?.[cacheKey]?.streaming?.isPolling ? cacheKey : undefined;
};

// A refresh would supersede the queries still running, and with an interval shorter than the
// query nothing would ever render, while every restart scans the source again. The streamed table
// waits while its run is still polling: rows may still arrive, even when the client has caught up
// with what the query has produced so far. The histogram and the tab queries report LOADING until
// they settle.
const isRunInFlight = (state: RootState): boolean => {
  if (getPollingStreamedTable(state)) return true;
  return Object.values(state.queryEditor?.queryStatusMap ?? {}).some(
    (status) => status?.status === QueryExecutionStatus.LOADING
  );
};

/**
 * Hook to handle auto-refresh subscription only.
 *
 * A tick does nothing while the page's queries are still running; the next tick after they
 * settle refreshes. A Refresh or a change of the query, time range or dataset is not a tick and
 * still replaces the running queries.
 *
 * For a dataset type that requires an explicit Run (meta.requiresExplicitRun), a tick refreshes
 * only a query the user has run: one whose results are shown and that wasn't edited since. A
 * refresh interval restored from the URL or a saved query then doesn't start running queries on
 * its own; it does once the user runs the query.
 */
export const useTimefilterSubscription = (services: ExploreServices) => {
  const dispatch = useDispatch();
  const store = useStore<RootState>();
  const query = useSelector((state: RootState) => state.query);
  const hasRunCurrentQuery = useSelector(
    (state: RootState) =>
      !state.queryEditor?.isQueryEditorDirty &&
      Object.keys(state.queryEditor?.queryStatusMap ?? {}).length > 0
  );
  // Read by the tick without re-subscribing on every status change.
  const hasRunCurrentQueryRef = useRef(hasRunCurrentQuery);
  hasRunCurrentQueryRef.current = hasRunCurrentQuery;

  useEffect(() => {
    if (!services?.data?.query?.timefilter?.timefilter) return;

    const subscription = services.data.query.timefilter.timefilter
      .getAutoRefreshFetch$()
      .subscribe(() => {
        if (!query.dataset || isRunInFlight(store.getState())) return;
        if (
          !hasRunCurrentQueryRef.current &&
          datasetRequiresExplicitRun(services.data.query.queryString, query.dataset)
        ) {
          return;
        }
        dispatch(clearResults());
        dispatch(clearQueryStatusMap());
        // @ts-expect-error TS2345 TODO(ts-error): fixme
        dispatch(executeQueries({ services }) as unknown);
      });

    return () => {
      subscription.unsubscribe();
    };
  }, [services, dispatch, store, query]);
};
