/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

// The shapes a visual query is made of. They live here, not with the builder, because a profile
// that curates the builder for a page (and the plugins that bring their own) is built from them.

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
  | 'not_exists'
  /**
   * The value is a pattern in the language's own regular expression dialect. Only a language that
   * lists it in `filterOperators` offers it (PPL doesn't).
   */
  | 'matches';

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
  /**
   * Other conditions, on other fields, any one of which also satisfies this filter: a log is an
   * error by its level text or by its level number. They are read-only in the builder.
   */
  orWith?: FilterCondition[];
}

/** A single-field condition: the part of a filter that another field can stand in for. */
export type FilterCondition = Pick<WhereFilter, 'field' | 'operator' | 'values'>;
