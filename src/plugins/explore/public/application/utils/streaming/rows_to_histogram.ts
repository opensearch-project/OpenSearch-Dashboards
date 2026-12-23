/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import type { PPLStreamSnapshot } from '../../../../../query_enhancements/common';
import { parseRowTimestamp } from './parse_row_timestamp';

export interface HistogramBucket {
  key: number;
  key_as_string: string;
  doc_count: number;
}

const FIXED_UNIT_MS: Record<string, number> = {
  ms: 1,
  s: 1_000,
  m: 60_000,
  h: 3_600_000,
  d: 86_400_000,
};
const MONTHS_PER_UNIT: Record<string, number> = { M: 1, q: 3, y: 12 };
// PPL's span(…, Nw) counts weeks from this Monday, the one before the epoch.
const WEEK_ORIGIN_MS = Date.UTC(1969, 11, 29);
const WEEK_MS = 7 * FIXED_UNIT_MS.d;

/**
 * The start of the bucket holding `ms`, aligned as PPL's `span(<field>, <interval>)` aligns it: in
 * UTC, from the epoch, weeks from Monday. Undefined for an interval PPL would not accept.
 */
export const bucketStartFor = (interval: string): ((ms: number) => number) | undefined => {
  const match = interval.trim().match(/^(\d+)\s*(ms|s|m|h|d|w|M|q|y)$/);
  const count = match ? Number(match[1]) : 0;
  if (!match || count < 1) return undefined;
  const unit = match[2];

  if (unit in FIXED_UNIT_MS) {
    const size = count * FIXED_UNIT_MS[unit];
    return (ms) => Math.floor(ms / size) * size;
  }
  if (unit === 'w') {
    const size = count * WEEK_MS;
    return (ms) => WEEK_ORIGIN_MS + Math.floor((ms - WEEK_ORIGIN_MS) / size) * size;
  }
  const months = count * MONTHS_PER_UNIT[unit];
  return (ms) => {
    const date = new Date(ms);
    const sinceEpoch = (date.getUTCFullYear() - 1970) * 12 + date.getUTCMonth();
    const start = Math.floor(sinceEpoch / months) * months;
    return Date.UTC(1970 + Math.floor(start / 12), ((start % 12) + 12) % 12);
  };
};

/**
 * Counts the rows of a streamed table query into time buckets, so the histogram follows the rows
 * as they arrive rather than waiting for an aggregation of its own. It counts the rows the client
 * holds, which `discover:sampleSize` and the backend's size limit bound.
 *
 * Each snapshot carries every row so far. While they only extend the previous ones, only the new
 * rows are counted; otherwise the counts start over.
 */
export class RowHistogram {
  private counts = new Map<number, number>();
  private counted = 0;
  private generation: number | undefined;

  constructor(
    private readonly timeFieldName: string,
    private readonly bucketStart: (ms: number) => number
  ) {}

  /** Whether the snapshot's rows carry the time field; undefined before a schema arrives. */
  public hasTimeField(snapshot: Pick<PPLStreamSnapshot, 'schema'>): boolean | undefined {
    if (!snapshot.schema?.length) return undefined;
    return snapshot.schema.some((column) => column.name === this.timeFieldName);
  }

  /** Counts the snapshot's rows. `generation` changes when they do not extend the last ones. */
  public absorb(
    snapshot: Pick<PPLStreamSnapshot, 'schema' | 'datarows'>,
    generation: number
  ): void {
    const rows = snapshot.datarows ?? [];
    if (generation !== this.generation || rows.length < this.counted) {
      this.counts.clear();
      this.counted = 0;
      this.generation = generation;
    }
    const column = (snapshot.schema ?? []).findIndex((c) => c.name === this.timeFieldName);
    if (column < 0) return;
    for (let i = this.counted; i < rows.length; i++) {
      const ms = parseRowTimestamp(rows[i][column]);
      if (ms === undefined) continue;
      const key = this.bucketStart(ms);
      this.counts.set(key, (this.counts.get(key) ?? 0) + 1);
    }
    this.counted = rows.length;
  }

  public get buckets(): HistogramBucket[] {
    return Array.from(this.counts, ([key, docCount]) => ({
      key,
      key_as_string: new Date(key).toISOString(),
      doc_count: docCount,
    })).sort((a, b) => a.key - b.key);
  }

  public get total(): number {
    let sum = 0;
    this.counts.forEach((count) => (sum += count));
    return sum;
  }
}
