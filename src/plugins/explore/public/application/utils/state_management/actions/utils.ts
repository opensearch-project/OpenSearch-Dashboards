/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import moment from 'moment';
import {
  AggConfigs,
  DataView,
  formatTimePickerDate,
  parseInterval,
} from '../../../../../../../../src/plugins/data/common';
import { ExploreServices } from '../../../../types';
import { ISearchResult } from '../slices';
import { createHistogramConfigs } from '../../../../components/chart/utils';
import { RootState } from '../store';
import { calculateTraceInterval } from '../constants';
import { maskPPLSubqueriesAndStrings } from '../../languages/ppl/mask_ppl_subqueries_and_strings';
import { HISTOGRAM_RESULT_COLUMNS } from '../../../../services/source_type_registry/histogram_columns';
import { maskedPPLQueryHasTrait, PPLTraitOptions } from '../../languages/ppl/aggregation_commands';

export interface HistogramConfig {
  histogramConfigs: AggConfigs | undefined;
  aggs: Record<string, any> | undefined;
  effectiveInterval: string;
  finalInterval: string;
  fromDate: string;
  toDate: string;
  timeFieldName: string;
  breakdownField?: string;
}

/**
 * Converts a timestamp string to Unix epoch time in milliseconds.
 * Handles both ISO 8601 timestamps with timezone info and timestamps without timezone.
 * If no timezone information is present, assumes UTC by appending 'Z'.
 *
 * @param timestampStr - Timestamp string to convert
 * @returns Unix epoch time in milliseconds
 */
function parseTimestampToMs(timestampStr: string): number {
  const hasTimezoneInfo =
    timestampStr.includes('Z') ||
    timestampStr.includes('+') ||
    (timestampStr.includes('-') && timestampStr.lastIndexOf('-') > 10);

  return hasTimezoneInfo
    ? new Date(timestampStr).getTime()
    : new Date(timestampStr + 'Z').getTime();
}

/**
 * A histogram bucket's start in epoch milliseconds. Accepts a number or a digit-only string
 * (epoch milliseconds), or a timestamp string as {@link parseTimestampToMs} reads it.
 */
const parseBucketKeyToMs = (value: unknown): number => {
  if (typeof value === 'number') return value;
  const text = String(value).trim();
  return /^\d+$/.test(text) ? Number(text) : parseTimestampToMs(text);
};

/**
 * Fills in missing timestamps in a time series map with zero values
 *
 * @param seriesMap - Map of series names to arrays of [timestamp, count] tuples
 * @param intervalStr - Interval string (e.g., '1h', '5m', '1d')
 * @param fromDate - Start date string in format 'YYYY-MM-DD HH:mm:ss.SSS'
 * @param toDate - End date string in format 'YYYY-MM-DD HH:mm:ss.SSS'
 * @returns New Map with all series filled with complete timestamp arrays
 */
export function fillMissingTimestamps(
  seriesMap: Map<string, Array<[number, number]>>,
  intervalStr: string,
  fromDate: string,
  toDate: string
): Map<string, Array<[number, number]>> {
  if (seriesMap.size === 0) {
    return new Map();
  }

  const intervalDuration = parseInterval(intervalStr);
  if (!intervalDuration) {
    return seriesMap;
  }

  const startTime = moment.utc(fromDate, 'YYYY-MM-DD HH:mm:ss.SSS');
  const endTime = moment.utc(toDate, 'YYYY-MM-DD HH:mm:ss.SSS');

  // generate complete timestamp array (inclusive of start and end)
  const allTimestamps: number[] = [];
  const currentTime = startTime.clone();

  while (currentTime.isSameOrBefore(endTime)) {
    allTimestamps.push(currentTime.valueOf());
    currentTime.add(intervalDuration);
  }

  const filledSeriesMap = new Map<string, Array<[number, number]>>();

  seriesMap.forEach((dataPoints, seriesName) => {
    // create a map of existing timestamps to counts for fast lookup
    const existingDataMap = new Map<number, number>();
    dataPoints.forEach(([timestamp, count]) => {
      existingDataMap.set(timestamp, count);
    });

    // generate filled array with all timestamps
    const filledDataPoints: Array<[number, number]> = allTimestamps.map((timestamp) => {
      const count = existingDataMap.get(timestamp) ?? 0;
      return [timestamp, count];
    });

    filledSeriesMap.set(seriesName, filledDataPoints);
  });

  return filledSeriesMap;
}

/**
 * Checks if the main query ends with a head command (optionally followed by `from N` or `| where`).
 * Subquery brackets and quoted strings are masked so that head inside them is ignored.
 */
// Commands whose presence means the query produces buckets/aggregations rather than raw documents.
// Mirrors the same list in query_enhancements/common/utils.ts — keep in sync.
const PPL_AGGREGATING_COMMANDS = [
  'stats',
  'rare',
  'top',
  'eventstats',
  'trendline',
  'transpose',
  'xyseries',
  'timewrap',
  'patterns',
];

export const isPPLAggregationQuery = (queryString: string): boolean => {
  const masked = queryString.replace(/\[.*?\]/g, (match) => '\0'.repeat(match.length));
  return new RegExp(`\\|\\s*(${PPL_AGGREGATING_COMMANDS.join('|')})\\b`, 'i').test(masked);
};

export const queryEndsWithHead = (queryString: string): boolean => {
  const masked = maskPPLSubqueriesAndStrings(queryString);
  return /\|\s*head\b(\s+\d+)?(\s+from\s+\d+)?\s*(\|\s*where\b.*)?\s*$/i.test(masked);
};

/**
 * Checks whether a PPL query's output rows are aggregation values rather than documents (any command
 * with the `isAggregation` trait, including `timewrap` and an aggregating `patterns`). Used to
 * keep async partial results from streaming, since running aggregate values change as the scan
 * proceeds. `options.patternsDefaultMode` decides whether a `patterns` without `mode=` aggregates.
 * Subquery brackets and quoted strings are masked so a command inside them is ignored.
 */
export const queryIsAggregation = (queryString: string, options: PPLTraitOptions = {}): boolean =>
  maskedPPLQueryHasTrait(
    maskPPLSubqueriesAndStrings(queryString),
    (traits) => traits.isAggregation,
    options
  );

/**
 * Checks whether a PPL query's rendered rows are buckets that can be counted with a separate
 * `... | stats count() as bucket_count` probe, so the hit counter shows a `N / M buckets` denominator
 * instead of plain hits.
 *
 * This is a narrower question than {@link queryIsAggregation}: one aggregation whose count can't be
 * probed (`timewrap`, whose pivot runs after the query plan) disqualifies the whole query, even
 * though the `timechart` it follows is countable on its own. `table` is not an aggregation (its row
 * count equals the hit count) and label-mode `patterns` returns documents, so neither counts.
 * Subquery brackets and quoted strings are masked so a command inside them is ignored.
 */
export const queryIsBucketCountable = (
  queryString: string,
  options: PPLTraitOptions = {}
): boolean => {
  const masked = maskPPLSubqueriesAndStrings(queryString);
  return (
    maskedPPLQueryHasTrait(masked, (traits) => traits.isAggregation, options) &&
    !maskedPPLQueryHasTrait(
      masked,
      (traits) => traits.isAggregation && !traits.isBucketCountable,
      options
    )
  );
};

/** Commands that reshape rows such that the time field may no longer exist downstream. */
const TIME_FIELD_CONSUMING_COMMANDS = ['stats', 'eventstats', 'top', 'rare', 'rename'];
const TIME_FIELD_CONSUMING_REGEX = new RegExp(
  `\\|\\s*(${TIME_FIELD_CONSUMING_COMMANDS.join('|')})\\b`,
  'i'
);

/** Splits on top-level pipes, ignoring those inside quoted strings or bracketed subqueries. */
const splitTopLevelStages = (queryString: string): string[] => {
  const masked = maskPPLSubqueriesAndStrings(queryString);
  const stages: string[] = [];
  let start = 0;
  for (let i = 0; i < masked.length; i++) {
    if (masked[i] === '|') {
      stages.push(queryString.slice(start, i));
      start = i + 1;
    }
  }
  stages.push(queryString.slice(start));
  return stages;
};

/**
 * Whether a PPL query ends in a `stats` without a `by` clause: its one row is an aggregation the
 * engine can report while it scans. A `stats ... by` returns its buckets only once each page of
 * them is complete, so streaming it would show nothing sooner. A lone `count()` is answered as a hit
 * count with no aggregation to report. This reads syntax only, so it includes some plans the engine
 * cannot report early, such as one that computes on top of the aggregation.
 */
export const queryHasRunningAggregation = (queryString: string): boolean => {
  const stages = splitTopLevelStages(queryString);
  if (stages.length < 2) return false;
  const last = maskPPLSubqueriesAndStrings(stages[stages.length - 1]);
  return (
    /^\s*stats\b/i.test(last) &&
    !/\bby\b/i.test(last) &&
    !/^\s*stats\s+count\(\s*\*?\s*\)(\s+as\s+\S+)?\s*$/i.test(last)
  );
};

/**
 * Removes `fields` projections so the appended aggregation can still reference the time field.
 *
 * `fields` is the only command that can drop the time field while leaving the row set intact, and
 * removing it is always safe here: a projection restricts the available columns and never introduces
 * one, so no later stage can break by having more columns available. Row-set commands (`where`,
 * `head`, `dedup`) are preserved, because the histogram must describe the rows the query actually
 * matches. `rex`/`eval`/`parse` are preserved too: they only add columns, and removing them could
 * break a later stage that reads what they produced.
 */
const stripFieldsProjections = (queryString: string): string =>
  splitTopLevelStages(queryString)
    .filter((stage, index) => index === 0 || !/^\s*fields\b/i.test(stage))
    .map((stage) => stage.trim())
    .join(' | ');

/**
 * Appends the histogram aggregation to a query.
 *
 * Returns the query unchanged when no aggregation can be built, which leaves the chart empty rather
 * than emitting a query that fails: a failed histogram is dispatched non-blocking and its error is
 * never rendered, so an invalid query would surface as a silently missing chart.
 */
export const buildPPLHistogramQuery = (query: string, histogramConfig: HistogramConfig): string => {
  const { aggs, finalInterval, timeFieldName, breakdownField } = histogramConfig;

  if (!aggs || !timeFieldName || !finalInterval) {
    return query;
  }

  const source = stripFieldsProjections(query);

  // A remaining aggregation or rename may have consumed the time field, and whether it did cannot be
  // determined from the query text alone.
  if (TIME_FIELD_CONSUMING_REGEX.test(maskPPLSubqueriesAndStrings(source))) {
    return query;
  }

  if (breakdownField) {
    return `${source} | rename ${timeFieldName} as @timestamp | timechart span=${finalInterval} limit=4 count() by ${breakdownField}`;
  } else {
    return `${source} | stats count() by span(${timeFieldName}, ${finalInterval})`;
  }
};

/** Bucket expression for the time field. Only valid aliased inside a derived table. */
const intervalToSQLBucket = (interval: string, timeFieldName: string): { expr: string } => {
  const field = `\`${timeFieldName}\``;
  const match = interval.match(/^(\d+)\s*([smhdwMy])$/);
  // Fall back to per-second bucketing for an unparseable interval.
  const normalized = match ? `${match[1]}${match[2]}` : '1s';

  return { expr: `date_histogram(field=${field}, interval='${normalized}')` };
};

/** Parse a bucket key ("2026-05-01 14:30:00", UTC) back to epoch milliseconds. */
const parseSQLBucketToMs = (bucket: string): number => {
  const [datePart, timePart = '00:00:00'] = bucket.split(' ');
  const [y, mo, d] = datePart.split('-').map(Number);
  const [hh, mi, ss] = timePart.split(':').map(Number);
  return Date.UTC(y, (mo || 1) - 1, d || 1, hh || 0, mi || 0, ss || 0);
};

/** Matches PPL's `timechart limit=4`. */
const HISTOGRAM_BREAKDOWN_SERIES_LIMIT = 4;

/** PPL `timechart`'s default `otherstr`. */
const HISTOGRAM_OTHER_LABEL = 'OTHER';

/** PPL `timechart`'s default `nullstr`. */
const HISTOGRAM_NULL_LABEL = 'NULL';

/** Render a breakdown value for a SQL IN-list. */
const toSQLLiteral = (value: string | number): string => {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return String(value);
  }
  return `'${String(value).replace(/'/g, "''")}'`;
};

/** Pass 1 of the breakdown histogram: the top-N values, which pass 2 then buckets by. */
export const buildSQLTopBreakdownQuery = (
  query: string,
  histogramConfig: HistogramConfig,
  limit: number = HISTOGRAM_BREAKDOWN_SERIES_LIMIT
): string => {
  const { breakdownField } = histogramConfig;
  if (!breakdownField) {
    return query;
  }
  // Order by the expression, not an alias — aliases on aggregates are unreliable here.
  return (
    `SELECT breakdown, COUNT(*) ` +
    `FROM (SELECT \`${breakdownField}\` AS breakdown FROM (${query}) sub_inner) sub ` +
    `GROUP BY breakdown ORDER BY COUNT(*) DESC LIMIT ${limit}`
  );
};

export const buildSQLHistogramQuery = (
  query: string,
  histogramConfig: HistogramConfig,
  breakdownValues?: Array<string | number>
): string => {
  const { aggs, finalInterval, timeFieldName, breakdownField } = histogramConfig;

  if (!aggs || !timeFieldName || !finalInterval) {
    return query;
  }
  const { expr } = intervalToSQLBucket(finalInterval, timeFieldName);

  // A trailing LIMIT is left in place, so the histogram aggregates over the
  // same rows the user asked for, as PPL does with `| head N`.
  //
  // COUNT(*) is deliberately not aliased: the analytics engine records the
  // alias in the plan but names the physical column `COUNT(*)`, and the
  // mismatch throws. The result parser reads it by position.
  //
  // Relabelling the breakdown rather than filtering with IN keeps the long
  // tail counted in an OTHER series, matching `timechart`.
  if (breakdownField) {
    const field = `\`${breakdownField}\``;
    const breakdownExpr =
      breakdownValues && breakdownValues.length > 0
        ? `CASE WHEN ${field} IS NULL THEN '${HISTOGRAM_NULL_LABEL}' ` +
          `WHEN ${field} IN (${breakdownValues.map(toSQLLiteral).join(', ')}) THEN ${field} ` +
          `ELSE '${HISTOGRAM_OTHER_LABEL}' END`
        : field;
    return (
      `SELECT time_bucket, breakdown, COUNT(*) ` +
      `FROM (SELECT ${expr} AS time_bucket, ${breakdownExpr} AS breakdown FROM (${query}) sub_inner) sub ` +
      `GROUP BY time_bucket, breakdown ORDER BY time_bucket`
    );
  }

  return (
    `SELECT time_bucket, COUNT(*) ` +
    `FROM (SELECT ${expr} AS time_bucket FROM (${query}) sub_inner) sub ` +
    `GROUP BY time_bucket ORDER BY time_bucket`
  );
};

const PPL_COUNT_COLUMN_REGEX = /^count(\(\s*\*?\s*\))?$/i;
const PPL_BUCKET_COLUMN_REGEX = /^span\s*\(/i;
const NUMERIC_FIELD_TYPES = new Set([
  'byte',
  'short',
  'integer',
  'long',
  'unsigned_long',
  'float',
  'half_float',
  'scaled_float',
  'double',
  'number',
]);
const TIME_FIELD_TYPES = new Set(['date', 'date_nanos', 'timestamp']);

/**
 * The count and time-bucket columns of a single-series histogram response. OpenSearch PPL returns
 * `[count(), span(...)]`, but a source's own histogram query (`buildHistogramQuery`) returns
 * {@link HISTOGRAM_RESULT_COLUMNS} in whatever order its engine uses. Columns are matched by name,
 * then by type, falling back to OpenSearch's positional order.
 */
export const resolvePPLHistogramColumns = (
  fieldSchema?: Array<{ name?: string; type?: string }>
): { countField: string; bucketField: string } | undefined => {
  if (!fieldSchema || fieldSchema.length < 2) return undefined;
  const nameOf = (idx: number) => fieldSchema[idx]?.name ?? '';
  const typeOf = (idx: number) => String(fieldSchema[idx]?.type ?? '').toLowerCase();

  // `count` (HISTOGRAM_RESULT_COLUMNS.count), `count()` or `count(*)`.
  let countIdx = fieldSchema.findIndex((_c, i) => PPL_COUNT_COLUMN_REGEX.test(nameOf(i)));
  let bucketIdx = fieldSchema.findIndex(
    (_c, i) =>
      i !== countIdx &&
      (nameOf(i) === HISTOGRAM_RESULT_COLUMNS.time ||
        PPL_BUCKET_COLUMN_REGEX.test(nameOf(i)) ||
        TIME_FIELD_TYPES.has(typeOf(i)))
  );
  if (countIdx === -1) {
    countIdx = fieldSchema.findIndex(
      (_c, i) => i !== bucketIdx && NUMERIC_FIELD_TYPES.has(typeOf(i))
    );
  }
  if (fieldSchema.length === 2) {
    if (countIdx === -1 && bucketIdx !== -1) countIdx = bucketIdx === 0 ? 1 : 0;
    if (bucketIdx === -1 && countIdx !== -1) bucketIdx = countIdx === 0 ? 1 : 0;
  }
  if (countIdx === -1 || bucketIdx === -1 || countIdx === bucketIdx) {
    // OpenSearch PPL order.
    countIdx = 0;
    bucketIdx = 1;
  }
  return { countField: nameOf(countIdx), bucketField: nameOf(bucketIdx) };
};

/** A count as a number: engines may return counts as numeric strings. */
const toHistogramCount = (value: unknown): number => {
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) ? n : 0;
};

export const processRawResultsForHistogram = (
  queryString: string,
  rawResults: ISearchResult,
  histogramConfig: HistogramConfig,
  isSQLHistogram: boolean = false
) => {
  const { aggs, breakdownField } = histogramConfig;

  if (!aggs) {
    return rawResults;
  }

  if (isSQLHistogram) {
    // Handle SQL histogram results
    const responseAggs: any = {};
    const fieldSchema = rawResults.fieldSchema;

    if (!fieldSchema || fieldSchema.length < 2) {
      return rawResults;
    }

    const bucketIdx = fieldSchema.findIndex((col: any) => col.name === 'time_bucket');
    if (bucketIdx === -1) {
      return rawResults;
    }
    const bucketName = fieldSchema[bucketIdx].name!;

    // Columns are [time_bucket, breakdown, COUNT(*)].
    if (breakdownField) {
      const breakdownIdx = fieldSchema.findIndex((col: any) => col.name === 'breakdown');
      if (breakdownIdx === -1) {
        return rawResults;
      }
      // The count is whichever column isn't the bucket or the breakdown.
      const breakdownCountIdx = fieldSchema.findIndex(
        (_col: any, idx: number) => idx !== bucketIdx && idx !== breakdownIdx
      );
      if (breakdownCountIdx === -1) {
        return rawResults;
      }
      const breakdownName = fieldSchema[breakdownIdx].name!;
      const breakdownCountName = fieldSchema[breakdownCountIdx].name!;

      const seriesMap = new Map<string, Array<[number, number]>>();
      let breakdownTotalHits = 0;
      rawResults.hits.hits.forEach((hit) => {
        const source = hit._source as Record<string, unknown>;
        const timestamp = parseSQLBucketToMs(String(source[bucketName]));
        const breakdownValue = String(source[breakdownName]);
        const count = Number(source[breakdownCountName]) || 0;

        breakdownTotalHits += count;

        if (!seriesMap.has(breakdownValue)) {
          seriesMap.set(breakdownValue, []);
        }
        seriesMap.get(breakdownValue)!.push([timestamp, count]);
      });

      const series = Array.from(seriesMap.entries()).map(([breakdownValue, dataPoints]) => ({
        breakdownValue,
        dataPoints,
      }));

      return {
        ...rawResults,
        hits: {
          ...rawResults.hits,
          total: breakdownTotalHits,
        },
        breakdownSeries: {
          breakdownField,
          series,
        },
      };
    }

    // Single series: the query returns two columns (bucket + count). Treat the
    // non-bucket column as the count so we're resilient to how the engine
    // names the aggregate (doc_count / COUNT(*) / etc.).
    const countIdx = bucketIdx === 0 ? 1 : 0;
    const countName = fieldSchema[countIdx].name!;

    // Create aggregation response in expected format
    let totalHits = 0;
    Object.entries(aggs as Record<number, any>).forEach(([key, value]) => {
      const aggTypeKeys = Object.keys(value);
      if (aggTypeKeys.length === 0) return;

      const aggTypeKey = aggTypeKeys[0];
      if (aggTypeKey === 'date_histogram') {
        const buckets = rawResults.hits.hits.map((hit) => {
          const source = hit._source as Record<string, unknown>;
          const count = Number(source[countName]) || 0;
          const timeBucket = parseSQLBucketToMs(String(source[bucketName]));

          totalHits += count;

          return {
            key_as_string: new Date(timeBucket).toISOString(),
            key: timeBucket,
            doc_count: count,
          };
        });

        responseAggs[key] = { buckets };
      }
    });

    const tempResult: ISearchResult = {
      ...rawResults,
      aggregations: responseAggs,
      hits: {
        ...rawResults.hits,
        total: totalHits,
      },
    };

    return tempResult;
  }

  // Original PPL histogram processing
  const aggsConfig: any = {};

  Object.entries(aggs as Record<number, any>).forEach(([key, value]) => {
    const aggTypeKeys = Object.keys(value);
    if (aggTypeKeys.length === 0) {
      return aggsConfig;
    }
    const aggTypeKey = aggTypeKeys[0];
    if (aggTypeKey === 'date_histogram') {
      aggsConfig[aggTypeKey] = {
        ...value[aggTypeKey],
      };
      aggsConfig.qs = { [key]: queryString };
    }
  });

  // breakdownField from the histogramConfig will be definitive for knowing if we sent out timechart
  if (breakdownField) {
    const seriesMap = new Map<string, Array<[number, number]>>();
    const fieldSchema = rawResults.fieldSchema;

    if (!fieldSchema || fieldSchema.length < 3) {
      return rawResults;
    }

    const timestampIdx = fieldSchema.findIndex((col: any) => col.name === '@timestamp');
    const breakdownIdx = fieldSchema.findIndex((col: any) => col.name === breakdownField);
    // Support 'count', 'count()' and 'count(*)' column names from PPL
    const countIdx = fieldSchema.findIndex((col: any) =>
      PPL_COUNT_COLUMN_REGEX.test(col.name ?? '')
    );

    if (breakdownIdx === -1 || countIdx === -1) {
      return rawResults;
    }

    let totalHits = 0;
    rawResults.hits.hits.forEach((hit) => {
      const sourceValues = Object.values(hit._source);
      const breakdownValue = String(sourceValues[breakdownIdx]);
      const count = Number(sourceValues[countIdx]) || 0;

      const timestamp = parseBucketKeyToMs(sourceValues[timestampIdx]);

      totalHits += count;

      if (!seriesMap.has(breakdownValue)) {
        seriesMap.set(breakdownValue, []);
      }
      seriesMap.get(breakdownValue)!.push([timestamp, count]);
    });

    const series = Array.from(seriesMap.entries()).map(([breakdownValue, dataPoints]) => ({
      breakdownValue,
      dataPoints,
    }));

    return {
      ...rawResults,
      hits: {
        ...rawResults.hits,
        total: totalHits,
      },
      breakdownSeries: {
        breakdownField,
        series,
      },
    };
  } else {
    const responseAggs: any = {};

    const columns = resolvePPLHistogramColumns(rawResults?.fieldSchema as any);
    for (const [key, _aggQueryString] of Object.entries(aggsConfig.qs)) {
      responseAggs[key] = rawResults?.hits.hits.map((hit) => {
        if (columns) {
          return {
            key: hit._source[columns.bucketField],
            value: toHistogramCount(hit._source[columns.countField]),
          };
        }
        const sourceValues = Object.values(hit._source);
        return {
          key: sourceValues[1],
          value: toHistogramCount(sourceValues[0]),
        };
      });
    }

    const tempResult: ISearchResult = { ...rawResults, aggregations: {} };

    Object.entries(responseAggs).forEach(([id, value]) => {
      if (aggsConfig && aggsConfig.date_histogram) {
        let totalHits = 0;
        const buckets = value as Array<{ key: string | number; value: number }>;
        tempResult.aggregations[id] = {
          buckets: buckets.map((bucket) => {
            const timestamp = parseBucketKeyToMs(bucket.key);
            totalHits += bucket.value;
            return {
              key_as_string: String(bucket.key),
              key: timestamp,
              doc_count: bucket.value,
            };
          }),
        };
        tempResult.hits.total = totalHits;
      }
    });

    return tempResult;
  }
};

export const createHistogramConfigWithInterval = (
  dataView: DataView,
  interval: string | undefined,
  services: ExploreServices,
  getState: () => RootState,
  customBarTarget?: number
): HistogramConfig | null => {
  if (!dataView.timeFieldName || !interval) {
    return null;
  }

  const state = getState();
  const effectiveInterval = interval || state.legacy?.interval || 'auto';
  const breakdownField = state.queryEditor.breakdownField;

  const histogramConfigs = createHistogramConfigs(
    dataView,
    effectiveInterval,
    services.data,
    services.uiSettings,
    breakdownField,
    customBarTarget
  );
  const aggs = histogramConfigs?.toDsl();

  if (!aggs || !histogramConfigs) {
    return null;
  }

  const { fromDate, toDate } = formatTimePickerDate(
    services.data.query.timefilter.timefilter.getTime(),
    'YYYY-MM-DD HH:mm:ss.SSS'
  );

  // Extract interval directly from the buckets we configured
  let finalInterval: string = effectiveInterval;

  // Find the date histogram aggregation - it could be at different indices
  const dateHistogramAgg = histogramConfigs.aggs?.find(
    (agg: any) => agg && agg.type && agg.type.name === 'date_histogram'
  ) as any;

  if (dateHistogramAgg?.buckets) {
    // For traces with custom bar target, bypass TimeBuckets and calculate interval manually
    // TimeBuckets doesn't honor our minimum interval settings reliably
    if (customBarTarget) {
      const bounds = services.data.query.timefilter.timefilter.calculateBounds(
        services.data.query.timefilter.timefilter.getTime()
      );
      const diffDays =
        bounds.max && bounds.min
          ? (bounds.max.valueOf() - bounds.min.valueOf()) / (1000 * 60 * 60 * 24)
          : 0;

      const calculatedInterval = calculateTraceInterval(diffDays);
      if (calculatedInterval) {
        finalInterval = calculatedInterval;
      } else {
        // For < 7 days, use TimeBuckets
        const bucketInterval = dateHistogramAgg.buckets.getInterval();
        finalInterval = bucketInterval.expression || bucketInterval.interval || effectiveInterval;
      }
    } else {
      const bucketInterval = dateHistogramAgg.buckets.getInterval();
      finalInterval = bucketInterval.expression || bucketInterval.interval || effectiveInterval;
    }
  }

  return {
    histogramConfigs,
    aggs,
    effectiveInterval,
    finalInterval,
    fromDate,
    toDate,
    timeFieldName: dataView.timeFieldName,
    breakdownField,
  };
};
