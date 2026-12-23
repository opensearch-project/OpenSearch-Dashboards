/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { bucketStartFor, RowHistogram } from './rows_to_histogram';

const at = (iso: string) => Date.parse(iso);
const utc = (bucket: string) => Date.parse(`${bucket.replace(' ', 'T')}Z`);

describe('bucketStartFor', () => {
  // Bucket keys returned by `stats count() by span(@timestamp, <interval>)` for these timestamps,
  // so the computed chart lines up with the one the engine would draw.
  it.each([
    ['500ms', '2026-11-29T23:59:59.900Z', '2026-11-29 23:59:59.500'],
    ['30s', '2026-12-01T13:37:42.555Z', '2026-12-01 13:37:30'],
    ['7m', '1970-01-05T00:00:00Z', '1970-01-04 23:54:00'],
    ['7m', '2026-04-01T01:00:00Z', '2026-04-01 00:54:00'],
    ['3h', '2025-12-31T23:30:00Z', '2025-12-31 21:00:00'],
    ['1d', '2026-12-01T13:37:42.555Z', '2026-12-01 00:00:00'],
    ['2d', '2025-12-31T23:30:00Z', '2025-12-30 00:00:00'],
    ['1w', '2026-11-29T23:59:59.900Z', '2026-11-23 00:00:00'],
    ['1w', '2026-11-30T00:00:00.100Z', '2026-11-30 00:00:00'],
    ['2w', '1970-01-05T00:00:00Z', '1969-12-29 00:00:00'],
    ['2w', '2026-03-31T23:00:00Z', '2026-03-23 00:00:00'],
    ['1M', '2026-03-31T23:00:00Z', '2026-03-01 00:00:00'],
    ['2M', '2025-12-31T23:30:00Z', '2025-11-01 00:00:00'],
    ['2M', '2026-04-01T01:00:00Z', '2026-03-01 00:00:00'],
    ['1q', '2026-11-29T23:59:59.900Z', '2026-10-01 00:00:00'],
    ['1y', '2025-12-31T23:30:00Z', '2025-01-01 00:00:00'],
  ])('aligns %s like span(): %s falls in %s', (interval, time, bucket) => {
    expect(bucketStartFor(interval)!(at(time))).toBe(utc(bucket));
  });

  it.each(['', 'auto', '0h', '1.5h', '1x'])('rejects %p', (interval) => {
    expect(bucketStartFor(interval)).toBeUndefined();
  });
});

describe('RowHistogram', () => {
  const schema = [
    { name: 'service', type: 'string' },
    { name: '@timestamp', type: 'timestamp' },
  ];
  const rowsAt = (...times: string[]) => times.map((t) => ['web', t]);
  const hourly = () => new RowHistogram('@timestamp', bucketStartFor('1h')!);

  it('counts each row into its bucket, in ascending order', () => {
    const histogram = hourly();
    histogram.absorb(
      {
        schema,
        datarows: rowsAt('2026-09-14 20:59:59', '2026-09-14 19:00:00', '2026-09-14 20:00:00'),
      },
      0
    );

    expect(histogram.buckets).toEqual([
      { key: utc('2026-09-14 19:00:00'), key_as_string: '2026-09-14T19:00:00.000Z', doc_count: 1 },
      { key: utc('2026-09-14 20:00:00'), key_as_string: '2026-09-14T20:00:00.000Z', doc_count: 2 },
    ]);
    expect(histogram.total).toBe(3);
  });

  it('counts only the new rows while a snapshot extends the last one', () => {
    const histogram = hourly();
    const first = rowsAt('2026-09-14 19:10:00');
    histogram.absorb({ schema, datarows: first }, 0);
    histogram.absorb({ schema, datarows: [...first, ...rowsAt('2026-09-14 19:20:00')] }, 0);

    expect(histogram.buckets.map((b) => b.doc_count)).toEqual([2]);
  });

  it('starts over when the rows are replaced', () => {
    const histogram = hourly();
    histogram.absorb({ schema, datarows: rowsAt('2026-09-14 19:10:00', '2026-09-14 19:20:00') }, 0);
    histogram.absorb({ schema, datarows: rowsAt('2026-09-14 22:00:00') }, 1);

    expect(histogram.buckets.map((b) => [b.key, b.doc_count])).toEqual([
      [utc('2026-09-14 22:00:00'), 1],
    ]);
  });

  it('skips a row whose time does not parse', () => {
    const histogram = hourly();
    histogram.absorb({ schema, datarows: [['web', null], ...rowsAt('2026-09-14 19:10:00')] }, 0);

    expect(histogram.total).toBe(1);
  });

  it('tells whether the rows carry the time field', () => {
    const histogram = hourly();

    expect(histogram.hasTimeField({ schema })).toBe(true);
    expect(histogram.hasTimeField({ schema: [{ name: 'service', type: 'string' }] })).toBe(false);
    expect(histogram.hasTimeField({})).toBeUndefined();
  });
});
