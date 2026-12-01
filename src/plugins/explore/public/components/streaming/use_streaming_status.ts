/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { useMemo } from 'react';
import { useSelector } from 'react-redux';
import { RootState } from '../../application/utils/state_management/store';
import { defaultPrepareQueryString } from '../../application/utils/state_management/actions/query_actions';
import { StreamingQueryStatus } from '../../application/utils/state_management/types';
import { useOpenSearchDashboards } from '../../../../opensearch_dashboards_react/public';
import { ExploreServices } from '../../types';

export interface StreamingStatus {
  /** Undefined until the query slice is populated, so callers must tolerate its absence. */
  cacheKey?: string;
  streaming?: StreamingQueryStatus;
  isPolling: boolean;
}

/**
 * Streaming progress for a query, or an inert value when nothing is streaming.
 *
 * `cacheKeyOverride` selects what to follow:
 *   - omitted (undefined): the results query, which is what page-level controls track;
 *   - a key: that specific query, for a consumer showing its numbers;
 *   - null: nothing, for a consumer whose key could not be resolved and must not fall back to the
 *     results query and mis-annotate a different query with its progress.
 *
 * `defaultPrepareQueryString` throws for languages it does not handle, and this runs on every render of
 * the page including before the query slice is populated, so it is guarded.
 */
export const useStreamingStatus = (cacheKeyOverride?: string | null): StreamingStatus => {
  const query = useSelector((state: RootState) => state.query);

  const cacheKey = useMemo(() => {
    if (cacheKeyOverride !== undefined) return cacheKeyOverride ?? undefined;
    try {
      return query ? defaultPrepareQueryString(query) : undefined;
    } catch {
      return undefined;
    }
  }, [query, cacheKeyOverride]);

  const streaming = useSelector((state: RootState) =>
    cacheKey ? state.queryEditor?.queryStatusMap?.[cacheKey]?.streaming : undefined
  );

  return { cacheKey, streaming, isPolling: Boolean(streaming?.isPolling) };
};

/**
 * Streaming progress for the page-level progress bar: the active tab's own query when it streams (a
 * Statistics or Visualization aggregation, whose progress and end state differ from the results
 * query's), otherwise the results query.
 */
export const usePageStreamingStatus = (): StreamingStatus => {
  const { services } = useOpenSearchDashboards<ExploreServices>();
  const query = useSelector((state: RootState) => state.query);
  const activeTabId = useSelector((state: RootState) => state.ui?.activeTabId);

  const tabCacheKey = useMemo(() => {
    try {
      const prepareQuery = services.tabRegistry?.getTab(activeTabId)?.prepareQuery;
      return prepareQuery && query ? prepareQuery(query) : null;
    } catch {
      return null;
    }
  }, [services, activeTabId, query]);

  const tab = useStreamingStatus(tabCacheKey);
  const results = useStreamingStatus();
  return tab.streaming ? tab : results;
};
