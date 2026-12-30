/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { Query } from 'src/plugins/data/common';
import { from, timer } from 'rxjs';
import { filter, mergeMap, take, takeWhile } from 'rxjs/operators';
import { stringify } from '@osd/std';
import moment from 'moment';
import {
  DEFAULT_DATA,
  getHighlightRequest,
  getPPLFirstCommand,
  OSD_FIELD_TYPES,
} from '../../data/common';
import {
  EnhancedFetchContext,
  QueryAggConfig,
  QueryStatusConfig,
  QueryStatusOptions,
} from './types';
import { API } from './constants';

export const getFields = (rawResponse: any) => {
  return rawResponse.data.schema?.map((field: any, index: any) => ({
    ...field,
    values: rawResponse.data.datarows?.map((row: any) => row[index]),
  }));
};

// Date fields need special formatting in order for discover table formatter to render in the correct time zone
export const formatFieldValue = (value: string | null | undefined, type: OSD_FIELD_TYPES) => {
  if (type !== OSD_FIELD_TYPES.DATE || value == null) return value;
  return moment.utc(value).format('YYYY-MM-DDTHH:mm:ss.SSSZ');
};

export const removeKeyword = (queryString: string | undefined) => {
  return queryString?.replace(new RegExp('.keyword'), '') ?? '';
};

export const throwFacetError = (response: any) => {
  let errorMessage = response.data.body?.message ?? response.data.body ?? response.data;

  // Check if errorMessage is an object and handle Error objects
  if (typeof errorMessage === 'object') {
    if (errorMessage instanceof Error) {
      // If errorMessage is an instance of Error, extract its message
      errorMessage = errorMessage.message;
    } else if (errorMessage.message) {
      // If errorMessage has a message property, extract that message
      errorMessage = JSON.stringify(errorMessage.message);
    } else {
      // If errorMessage is a plain object, stringify it
      errorMessage = JSON.stringify(errorMessage);
    }
  }

  const error = new Error(errorMessage);
  error.name = response.data.status ?? response.status ?? response.data.statusCode;
  (error as any).status = error.name;
  throw error;
};

export const fetch = (context: EnhancedFetchContext, query: Query, aggConfig?: QueryAggConfig) => {
  const { http, path, signal } = context;
  // Only request highlight for dataset types backed by OpenSearch indices
  const datasetType = query.dataset?.type;
  const supportsHighlight =
    !datasetType ||
    datasetType === DEFAULT_DATA.SET_TYPES.INDEX_PATTERN ||
    datasetType === DEFAULT_DATA.SET_TYPES.INDEX;
  const highlight =
    isPPLSearchQuery(query) && supportsHighlight
      ? getHighlightRequest(query.query, true)
      : undefined;
  const body = stringify({
    query: { ...query, format: 'jdbc' },
    aggConfig,
    pollQueryResultsParams: context.body?.pollQueryResultsParams,
    timeRange: context.body?.timeRange,
    ...(context.body?.options && { options: context.body.options }),
    ...(highlight && { highlight }),
    ...(context.body?.queryId && { queryId: context.body.queryId }),
    ...(context.body?.fetchSize && { fetchSize: context.body.fetchSize }),
  });

  return from(
    http
      .fetch({
        method: 'POST',
        path,
        body,
        signal,
      })
      .catch(async (error) => {
        if (error.name === 'AbortError') {
          if (context.body?.pollQueryResultsParams?.queryId) {
            // Cancel async job
            try {
              await http.fetch({
                method: 'DELETE',
                path: API.DATA_SOURCE.ASYNC_JOBS,
                query: {
                  id: query.dataset?.dataSource?.id,
                  queryId: context.body?.pollQueryResultsParams.queryId,
                },
              });
            } catch (cancelError) {
              // eslint-disable-next-line no-console
              console.error('Failed to cancel async query:', cancelError);
            }
          } else if (context.body?.queryId) {
            // Fire-and-forget: notify backend to cancel the PPL task.
            // No need to await — the UI should move on immediately.
            http
              .fetch({
                method: 'POST',
                path: API.PPL_CANCEL,
                body: JSON.stringify({
                  queryId: context.body.queryId,
                  dataSourceId: query.dataset?.dataSource?.id,
                }),
              })
              .catch((cancelError) => {
                // eslint-disable-next-line no-console
                console.error('Failed to cancel PPL query:', cancelError);
              });
          }
        }
        throw error;
      })
  );
};

export const handleQueryStatus = <T>(options: QueryStatusOptions<T>): Promise<T> => {
  const { fetchStatus, interval = 5000, isServer = false } = options;

  return timer(0, interval)
    .pipe(
      mergeMap(() => fetchStatus()),
      takeWhile((response) => {
        const status = isServer
          ? (response as any)?.data?.status?.toUpperCase()
          : (response as any)?.status?.toUpperCase();
        return status !== 'SUCCESS' && status !== 'FAILED';
      }, true),
      filter((response) => {
        const status = isServer
          ? (response as any)?.data?.status?.toUpperCase()
          : (response as any)?.status?.toUpperCase();
        if (status === 'FAILED') {
          throw new Error('Job failed');
        }
        return status === 'SUCCESS';
      }),
      take(1)
    )
    .toPromise();
};

export const buildQueryStatusConfig = (response: any) => {
  return {
    queryId: response.data.queryId,
    sessionId: response.data.sessionId,
  } as QueryStatusConfig;
};

/**
 * Detects whether a PPL query ends with a `head` command in the main query,
 * ignoring any trailing `| where ...` clauses (appended time-range filters)
 * and any `head` commands inside subquery brackets [...].
 */
export const queryEndsWithHead = (queryString: string): boolean => {
  const masked = queryString.replace(/\[.*?\]/g, (match) => '\0'.repeat(match.length));
  return /\|\s*head\b(\s+\d+)?(\s+from\s+\d+)?\s*(\|\s*where\b.*)?\s*$/i.test(masked);
};

/**
 * PPL commands that collapse rows into aggregate buckets, so their output row count is a bucket
 * count rather than a document count. Row-preserving commands that merely append fields or a summary
 * row (e.g. `eventstats`, `addtotals`, `addcoltotals`) are intentionally excluded: they return
 * roughly one row per source document, so the document sample size is the correct bound for them.
 */
const PPL_AGGREGATING_COMMANDS = [
  'stats',
  'timechart',
  'chart',
  'top',
  'rare',
  'transpose',
  'xyseries',
  'timewrap',
  // `patterns` only aggregates in `mode=aggregation`; its default mode comes from a cluster
  // setting the front end cannot see, so the mode is not knowable from the query text. Listed
  // unconditionally: skipping the cap on a row-preserving `patterns` shows some extra rows,
  // whereas capping an aggregating one silently deletes buckets.
  'patterns',
];

/**
 * Detects whether a PPL query aggregates, i.e. its result rows are buckets rather than documents.
 *
 * A row limit such as `discover:sampleSize` is a document sample, so applying it to an aggregating
 * query silently drops whole buckets. Bucket counts also scale with the selected time range when a
 * `span()` grouping key is present, so no fixed limit is safe here.
 *
 * Subquery brackets `[...]` are masked out (mirroring the masking in {@link queryEndsWithHead}) so
 * an aggregating command nested in a subquery does not count toward the outer query.
 */
export const isPPLAggregationQuery = (queryString: string): boolean => {
  const masked = queryString.replace(/\[.*?\]/g, (match) => '\0'.repeat(match.length));
  return new RegExp(`\\|\\s*(${PPL_AGGREGATING_COMMANDS.join('|')})\\b`, 'i').test(masked);
};

/**
 * Test if a PPL query is using search command
 * https://github.com/opensearch-project/sql/blob/main/docs/user/ppl/cmd/search.md
 */
export const isPPLSearchQuery = (
  query: Query
): query is Omit<Query, 'query'> & { query: string } => {
  if (query.language !== 'PPL') {
    return false;
  }

  if (typeof query.query !== 'string') {
    return false;
  }

  // Every form of the search command: `source=x`, `index=x`, `search source=x` and
  // `search <expression> source=x`, after any leading comments.
  return getPPLFirstCommand(query.query) === 'search';
};
