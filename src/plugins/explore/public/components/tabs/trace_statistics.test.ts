/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  columnHeader,
  columnUnit,
  isMeasureColumn,
  numberOf,
  orderColumns,
  queryHasSort,
  rankRows,
} from './trace_statistics';

describe('trace statistics', () => {
  describe('columnUnit', () => {
    it.each([
      'durationInNanos',
      'avg(durationInNanos)',
      'sum(`durationInNanos`)',
      'max(durationInNanos)',
      'min(durationInNanos)',
      'median(durationInNanos)',
      'percentile(durationInNanos, 95)',
      'percentile_approx(durationInNanos, 99)',
      'avg(duration_in_nanos)',
    ])('reads %s as nanoseconds', (name) => {
      expect(columnUnit(name)).toBe('ns');
    });

    it.each([
      'count(durationInNanos)',
      'distinct_count(durationInNanos)',
      'var_samp(durationInNanos)',
      'stddev_pop(durationInNanos)',
      'avg(other)',
      'count()',
      'name',
    ])('does not read %s as a time', (name) => {
      expect(columnUnit(name)).toBeUndefined();
    });

    it('reads the columns a measure names', () => {
      expect(columnUnit('p95_latency_ms')).toBe('ms');
      expect(columnUnit('error_rate_pct')).toBe('percent');
    });
  });

  describe('numberOf', () => {
    it.each([
      [5, 5],
      ['5.5', 5.5],
      ['0', 0],
    ])('reads %p', (value, expected) => expect(numberOf(value)).toBe(expected));

    it.each([null, undefined, '', 'abc', NaN, Infinity, {}])('has no number in %p', (value) => {
      expect(numberOf(value)).toBeUndefined();
    });
  });

  describe('columnHeader', () => {
    it('uses a measure label, then a field label, then the column name', () => {
      expect(columnHeader('p95_latency_ms')).toBe('p95 latency');
      expect(columnHeader('resource.attributes.service.name')).toBe('Service');
      expect(columnHeader('something.else')).toBe('something.else');
    });
  });

  describe('orderColumns', () => {
    it('puts group keys before measures, keeping each in order', () => {
      expect(isMeasureColumn('count()')).toBe(true);
      expect(isMeasureColumn('avg(x)')).toBe(true);
      expect(isMeasureColumn('p95_latency_ms')).toBe(true);
      expect(isMeasureColumn('name')).toBe(false);
      expect(orderColumns(['count()', 'a', 'avg(x)', 'b'])).toEqual([
        'a',
        'b',
        'count()',
        'avg(x)',
      ]);
    });
  });

  describe('rankRows', () => {
    const rows = [
      { k: 'a', m: 1 },
      { k: 'b', m: null },
      { k: 'c', m: 3 },
    ];

    it('ranks by the first measure, biggest first, rows with no number last', () => {
      expect(rankRows(rows, ['k', 'count()'], false).map((r) => r.k)).toEqual(rows.map((r) => r.k));
      const ranked = rankRows(
        rows.map((r) => ({ ...r, 'count()': r.m })),
        ['k', 'count()'],
        false
      );
      expect(ranked.map((r) => r.k)).toEqual(['c', 'a', 'b']);
    });

    it('leaves the rows alone when the query sorts them or nothing is a measure', () => {
      expect(rankRows(rows, ['k', 'm'], true)).toBe(rows);
      expect(rankRows(rows, ['k'], false)).toBe(rows);
    });
  });

  describe('queryHasSort', () => {
    it('finds a sort stage', () => {
      expect(queryHasSort('source = t | stats count() by a | sort - a')).toBe(true);
      expect(queryHasSort('source = t | stats count() by a')).toBe(false);
      expect(queryHasSort(undefined)).toBe(false);
    });
  });
});

describe('a query that groups by a time bucket', () => {
  const columns = ['span(startTime, 5m)', 'count()'];

  it('shows the time bucket as the group key, not a measure', () => {
    expect(isMeasureColumn('span(startTime, 5m)')).toBe(false);
    expect(isMeasureColumn('bin(startTime, 1h)')).toBe(false);
    expect(orderColumns(['count()', 'span(startTime, 5m)'])).toEqual([
      'span(startTime, 5m)',
      'count()',
    ]);
  });

  it('keeps the buckets in time order instead of ranking them by count', () => {
    const rows = [
      { 'span(startTime, 5m)': '10:00', 'count()': 3 },
      { 'span(startTime, 5m)': '10:05', 'count()': 9 },
      { 'span(startTime, 5m)': '10:10', 'count()': 5 },
    ];
    expect(rankRows(rows, columns, false)).toEqual(rows);
  });
});
