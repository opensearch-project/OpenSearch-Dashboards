/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

export type AggFn =
  | 'count'
  | 'sum'
  | 'avg'
  | 'min'
  | 'max'
  | 'percentile'
  | 'median'
  | 'distinct_count'
  | 'stddev_samp'
  | 'stddev_pop'
  | 'var_samp'
  | 'var_pop';

export interface ScalarCall {
  id: string;
  name: string;
  params: string[];
}

/** A field computed from others before the aggregation, e.g. `eval duration_ms = durationInNanos / 1000000.0`. */
export interface DerivedField {
  name: string;
  expression: string;
}

export interface Aggregation {
  id: string;
  fn: AggFn;
  field?: string;
  percentile?: number;
  functions?: ScalarCall[];
  /** The name of the result column (`stats avg(x) as alias`). */
  alias?: string;
  /** What `field` is, when it isn't a field of the data: an `eval` the query runs first. */
  derive?: DerivedField;
}

export interface TimeBucket {
  field: string;
  interval: string;
  auto: boolean;
}

export interface GroupBy {
  fields: string[];
  span?: TimeBucket;
}

export type WhereOperator =
  | 'is'
  | 'is_not'
  | 'is_one_of'
  | 'is_not_one_of'
  | 'is_between'
  | 'is_not_between'
  | 'exists'
  | 'not_exists';

export interface WhereFilter {
  id: string;
  field: string;
  operator: WhereOperator;
  values: string[];
  /**
   * Other names for the same thing (OpenTelemetry renamed `http.status_code` to
   * `http.response.status_code`, and a dataset can carry both). The condition holds when it
   * holds for any of them, or, for a condition that excludes ("is not", "doesn't exist"), for
   * none of them.
   */
  alternates?: string[];
}

export interface Sort {
  column: string;
  desc: boolean;
}

export interface PPLBuilderState {
  // The leading `source|index = <index>` clause verbatim, carried through the
  // round-trip so Builder -> Code re-emits it unchanged (spacing/quoting/index form).
  // Not surfaced or edited by the builder. Absent for a source-less query, where the
  // execution layer (`addPPLSourceClause`) supplies the source at run time.
  sourceClause?: string;
  searchExpression: string;
  filters: WhereFilter[];
  aggregations: Aggregation[];
  groupBy: GroupBy;
  sort?: Sort;
}

export function indexBy<T, K extends string>(items: T[], key: (item: T) => K): Record<K, T> {
  return items.reduce(
    (acc, item) => {
      acc[key(item)] = item;
      return acc;
    },
    {} as Record<K, T>
  );
}

const makeIdGenerator = (prefix: string) => {
  let counter = 0;
  return () => `${prefix}-${++counter}`;
};
export const nextAggId = makeIdGenerator('ag');
export const nextFilterId = makeIdGenerator('flt');

export const emptyState = (): PPLBuilderState => ({
  searchExpression: '',
  filters: [],
  aggregations: [],
  groupBy: { fields: [] },
});
