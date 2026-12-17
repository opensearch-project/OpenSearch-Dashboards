/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  canAppendPPLDefaultSort,
  formatTimePickerDate,
  getDataSourceEngineCapabilities,
  getPPLFirstCommand,
  insertPPLWhereCommand,
  isPPLMultiDatasetQuery,
  PPLPatternsMode,
  TimeRange,
} from '../../../../../data/common';

/**
 * Applies the query enrichment that `PPLSearchInterceptor` performs, for the streaming path which
 * bypasses that interceptor.
 *
 * Must stay byte-identical to `PPLSearchInterceptor.buildQuery` and `appendDefaultSort` (the sort
 * decision is the shared `canAppendPPLDefaultSort`); a
 * divergence means the same query returns different results depending on whether streaming is
 * enabled. Dashboard filters are intentionally absent: the interceptor applies those only for the
 * `dashboards` app.
 */

const DATE_FORMAT = 'YYYY-MM-DD HH:mm:ss.SSS';

/**
 * Open Distro PPL rejects a bare string compared against a timestamp and needs `TIMESTAMP(...)`.
 * Applied only there: on OpenSearch the wrapper forces a per-value script filter that trips the
 * cluster's script-compilation rate limit, where a bare string folds into a native range query.
 */
export const buildTimeFilterWhereClause = (
  timeFieldName: string,
  timeRange: TimeRange,
  engineType?: string
): string => {
  // Used as they come: formatTimePickerDate already emits DATE_FORMAT in UTC. Re-parsing through a
  // local-time formatter shifts the bound (notably across a DST gap) and drops the milliseconds.
  const { fromDate, toDate } = formatTimePickerDate(timeRange, DATE_FORMAT);
  const wrap = getDataSourceEngineCapabilities(engineType).usesOpenDistroSqlPpl
    ? (literal: string) => `TIMESTAMP('${literal}')`
    : (literal: string) => `'${literal}'`;
  return `WHERE \`${timeFieldName}\` >= ${wrap(fromDate)} AND \`${timeFieldName}\` <= ${wrap(
    toDate
  )}`;
};

/**
 * Inserts a where command directly after the source clause, or into each dataset of a multisearch
 * or union query.
 *
 * The same implementation as `PPLFilterUtils.insertWhereCommand`, which the standard (interceptor)
 * path uses: the streaming and non-streaming paths must enrich a query the same way or one query
 * returns different results depending on whether streaming is on. Both call the data plugin's
 * `insertPPLWhereCommand`, which does not split on a `|` inside a string literal, identifier or
 * bracketed subsearch.
 */
export const insertWhereCommand = (query: string, whereCommand: string): string =>
  insertPPLWhereCommand(query, whereCommand);

/**
 * A default sort is only appended when the query neither projects specific fields nor contains a
 * command whose output order the sort would override. Shared with `PPLSearchInterceptor` (see
 * `canAppendPPLDefaultSort`), so both paths decide identically.
 */
export const canAppendDefaultSort = (
  queryString: string,
  patternsDefaultMode?: PPLPatternsMode
): boolean => canAppendPPLDefaultSort(queryString, { patternsDefaultMode });

export interface EnrichStreamingQueryArgs {
  queryString: string;
  timeFieldName?: string;
  timeRange?: TimeRange;
  engineType?: string;
  /**
   * Aggregation queries must not receive a default sort: it would make the plan blocking and is
   * meaningless over buckets.
   */
  skipDefaultSort?: boolean;
  /**
   * The cluster's default `patterns` mode, which decides whether a `patterns` without `mode=` drops
   * the time field. Undefined when unknown.
   */
  patternsDefaultMode?: PPLPatternsMode;
}

export const enrichStreamingQuery = ({
  queryString,
  timeFieldName,
  timeRange,
  engineType,
  skipDefaultSort = false,
  patternsDefaultMode,
}: EnrichStreamingQueryArgs): string => {
  let enriched = queryString;
  // As in the interceptor: a search query gets the time filter and the default sort, a multisearch
  // or union query the time filter in each dataset and no sort, anything else (describe, show)
  // neither.
  const isSearch = getPPLFirstCommand(queryString) === 'search';

  if (timeFieldName && timeRange && (isSearch || isPPLMultiDatasetQuery(queryString))) {
    enriched = insertWhereCommand(
      enriched,
      buildTimeFilterWhereClause(timeFieldName, timeRange, engineType)
    );
  }

  if (
    isSearch &&
    !skipDefaultSort &&
    timeFieldName &&
    canAppendDefaultSort(enriched, patternsDefaultMode)
  ) {
    enriched = `${enriched} | sort - \`${timeFieldName}\``;
  }

  return enriched;
};
