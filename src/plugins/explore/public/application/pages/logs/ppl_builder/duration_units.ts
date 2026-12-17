/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Durations as people write them (`500ms`, `2s`, `1.5m`) and as the data holds them (nanoseconds).
 * A bare number is milliseconds, the unit latency is usually talked about in.
 */

const NS_PER_UNIT: Record<string, number> = {
  ns: 1,
  us: 1e3,
  µs: 1e3,
  ms: 1e6,
  s: 1e9,
  m: 6e10,
  h: 3.6e12,
  d: 8.64e13,
};

const DURATION_TEXT = /^\s*(\d+(?:\.\d+)?)\s*(ns|us|µs|ms|s|m|h|d)?\s*$/i;

/** `250ms` -> `'250000000'` (nanoseconds). `null` when the text isn't a duration. */
export const parseDurationToNanos = (text: string): string | null => {
  const match = text.match(DURATION_TEXT);
  if (!match) return null;
  const nanos = Math.round(Number(match[1]) * NS_PER_UNIT[(match[2] ?? 'ms').toLowerCase()]);
  return Number.isSafeInteger(nanos) ? String(nanos) : null;
};

const UNITS_DESCENDING: Array<[string, number]> = [
  ['d', NS_PER_UNIT.d],
  ['h', NS_PER_UNIT.h],
  ['m', NS_PER_UNIT.m],
  ['s', NS_PER_UNIT.s],
  ['ms', NS_PER_UNIT.ms],
  ['µs', NS_PER_UNIT.us],
  ['ns', NS_PER_UNIT.ns],
];

/** `'1500000000'` -> `1.5s`: the largest unit it fills at least once. `''` stays empty. */
export const formatNanosAsDuration = (nanos: string): string => {
  if (nanos.trim() === '') return '';
  const value = Number(nanos);
  if (!Number.isFinite(value)) return nanos;
  if (value === 0) return '0ms';
  const [unit, size] = UNITS_DESCENDING.find(([, s]) => Math.abs(value) >= s) ?? ['ns', 1];
  const scaled = value / size;
  return `${Number.isInteger(scaled) ? scaled : Number(scaled.toFixed(3))}${unit}`;
};
