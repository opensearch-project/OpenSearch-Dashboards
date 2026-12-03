/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { DURATION_FIELD_PATHS } from '../../utils/trace_field_constants';
import { TRACES_PROFILE, measureLabelsOf } from '../../application/pages/logs/ppl_builder/profile';

/**
 * How the Statistics tab reads an aggregated trace query: durations as durations, columns under the
 * names a person uses, the group key first and the worst offender on top. Plain functions of the
 * column names, so the tab itself only decides when to apply them.
 */

const DURATION_FIELDS = new Set<string>([
  'durationInNanos',
  ...DURATION_FIELD_PATHS.filter((path) => !/^(_source|fields)\./.test(path)),
]);

/** The functions whose result is a duration when they aggregate one (a count of them is not). */
const DURATION_FUNCTIONS = /^(avg|sum|min|max|median|percentile|percentile_approx|pct)$/i;

/** A time bucket (`span(startTime, 5m)`, `bin(...)`) is a group key, though it looks like a call. */
const TIME_BUCKET = /^(span|bin)\(/i;

/** `percentile(durationInNanos, 95)` -> `durationInNanos`: the field a single aggregation takes. */
const aggregatedField = (name: string): { fn: string; field: string } | undefined => {
  if (TIME_BUCKET.test(name.trim())) return undefined;
  const match = name.trim().match(/^(\w+)\(\s*`?([\w.@-]+)`?\s*(?:,[^)]*)?\)$/);
  return match ? { fn: match[1], field: match[2] } : undefined;
};

export type ColumnUnit = 'ns' | 'ms' | 'percent';

/** What a column's numbers are, when it is one the tab knows how to show. */
export const columnUnit = (name: string): ColumnUnit | undefined => {
  if (DURATION_FIELDS.has(name)) return 'ns';
  const call = aggregatedField(name);
  if (call && DURATION_FUNCTIONS.test(call.fn) && DURATION_FIELDS.has(call.field)) return 'ns';
  // The columns a profile's measures name (`p95_latency_ms`, `error_rate_pct`).
  if (/_ms$/.test(name)) return 'ms';
  if (/_pct$/.test(name)) return 'percent';
  return undefined;
};

/** A number in a column's unit, or `undefined` when there is no number to show. */
export const numberOf = (value: unknown): number | undefined => {
  if (value === null || value === undefined || value === '') return undefined;
  const number = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(number) ? number : undefined;
};

const MEASURE_LABELS: Record<string, string> = measureLabelsOf(TRACES_PROFILE);

/** The name a column goes by: a measure's label, a field's plain name, else the column's own. */
export const columnHeader = (name: string): string =>
  MEASURE_LABELS[name] ?? TRACES_PROFILE.fieldLabels[name] ?? name;

/** Whether a column holds an aggregate (a measure) rather than a group key. */
export const isMeasureColumn = (name: string): boolean =>
  !!aggregatedField(name) || /^\w+\(\)$/.test(name) || name in MEASURE_LABELS;

/** The group keys first, then the measures, each in the order the query gave them. */
export const orderColumns = (names: string[]): string[] => [
  ...names.filter((name) => !isMeasureColumn(name)),
  ...names.filter(isMeasureColumn),
];

/**
 * The rows with the biggest first measure on top, so the worst offender leads. A query that sorts
 * itself keeps its own order, and so do rows with no number to rank by, and rows over time.
 */
export const rankRows = <T extends Record<string, unknown>>(
  rows: T[],
  columns: string[],
  querySorts: boolean
): T[] => {
  const measure = columns.find(isMeasureColumn);
  // Rows grouped by time are in time order, which is the order that reads.
  if (!measure || querySorts || columns.some((name) => TIME_BUCKET.test(name.trim()))) return rows;
  return [...rows].sort(
    (a, b) => (numberOf(b[measure]) ?? -Infinity) - (numberOf(a[measure]) ?? -Infinity)
  );
};

/** Whether a query orders its own results. */
export const queryHasSort = (query: unknown): boolean =>
  typeof query === 'string' && /\|\s*sort\b/i.test(query);
