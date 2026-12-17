/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

/* eslint-disable max-classes-per-file */

jest.mock('moment-timezone', () => {
  const moment = jest.requireActual('moment');
  moment.tz = {
    guess: () => 'America/New_York',
    setDefault: () => {},
  };
  return moment;
});

jest.mock('../../../../../../data/public', () => ({
  indexPatterns: { isDefault: jest.fn() },
  search: { tabifyAggResponse: jest.fn() },
}));

jest.mock('../../../../components/chart/utils', () => ({
  createHistogramConfigs: jest.fn(),
}));

jest.mock('../../../../../../../../src/plugins/data/common', () => {
  const mockMoment = jest.requireActual('moment');
  return {
    // The PPL command traits are pure data the functions under test read; keep them real.
    ...jest.requireActual('../../../../../../../../src/plugins/data/common/ppl'),
    parseInterval: jest.fn((interval: string) => {
      if (interval === '1h') return mockMoment.duration(1, 'hour');
      if (interval === '5m') return mockMoment.duration(5, 'minutes');
      if (interval === '1d') return mockMoment.duration(1, 'day');
      if (interval === 'invalid') return null;
      return mockMoment.duration(1, 'hour');
    }),
    formatTimePickerDate: jest.fn(() => ({
      fromDate: '2023-01-01 00:00:00.000',
      toDate: '2023-01-02 00:00:00.000',
    })),
    DataView: class DataView {},
    AggConfigs: class AggConfigs {},
  };
});

import * as utils from './utils';
import * as chartUtils from '../../../../components/chart/utils';
import { parseInterval } from '../../../../../../../../src/plugins/data/common';

describe('Utils - Histogram Breakdown Support', () => {
  const createBaseHistogramConfig = (
    overrides?: Partial<utils.HistogramConfig>
  ): utils.HistogramConfig => ({
    histogramConfigs: undefined,
    aggs: undefined,
    effectiveInterval: '1h',
    finalInterval: '1h',
    fromDate: '2023-01-01 00:00:00.000',
    toDate: '2023-01-02 00:00:00.000',
    timeFieldName: '@timestamp',
    ...overrides,
  });

  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('fillMissingTimestamps', () => {
    it('should return empty map when seriesMap is empty', () => {
      const seriesMap = new Map<string, Array<[number, number]>>();
      const result = utils.fillMissingTimestamps(
        seriesMap,
        '1h',
        '2023-01-01 00:00:00.000',
        '2023-01-01 02:00:00.000'
      );

      expect(result.size).toBe(0);
    });

    it('should return original seriesMap when intervalStr is invalid', () => {
      const seriesMap = new Map<string, Array<[number, number]>>([
        ['series1', [[1672531200000, 10] as [number, number]]],
      ]);
      (parseInterval as jest.Mock).mockReturnValueOnce(null);

      const result = utils.fillMissingTimestamps(
        seriesMap,
        'invalid',
        '2023-01-01 00:00:00.000',
        '2023-01-01 02:00:00.000'
      );

      expect(result).toBe(seriesMap);
    });

    it('should fill missing timestamps for multiple series', () => {
      const seriesMap = new Map<string, Array<[number, number]>>([
        ['series1', [[1672531200000, 10] as [number, number]]],
        ['series2', [[1672534800000, 15] as [number, number]]],
      ]);

      const result = utils.fillMissingTimestamps(
        seriesMap,
        '1h',
        '2023-01-01 00:00:00.000',
        '2023-01-01 02:00:00.000'
      );

      expect(result.size).toBe(2);
      const series1Data = result.get('series1');
      const series2Data = result.get('series2');
      expect(series1Data!.length).toBe(series2Data!.length);
    });
  });

  describe('queryEndsWithHead', () => {
    it('should detect head at end of query', () => {
      expect(utils.queryEndsWithHead('source=logs | head 200')).toBe(true);
    });

    it('should detect head with from clause', () => {
      expect(utils.queryEndsWithHead('source=logs | head 200 from 10')).toBe(true);
    });

    it('should detect head without explicit count', () => {
      expect(utils.queryEndsWithHead('source=logs | head')).toBe(true);
    });

    it('should detect head followed by where clause', () => {
      expect(utils.queryEndsWithHead('source=logs | head 200 | where status = 200')).toBe(true);
    });

    it('should return false when no head is present', () => {
      expect(utils.queryEndsWithHead('source=logs | WHERE status = 200')).toBe(false);
    });

    it('should return false when head is only inside subquery', () => {
      expect(utils.queryEndsWithHead('source=logs | where id in [source=other | head 10]')).toBe(
        false
      );
    });

    it('should detect main query head even with subquery head', () => {
      expect(
        utils.queryEndsWithHead('source=logs | where id in [source=other | head 10] | head 200')
      ).toBe(true);
    });

    it('should return false when head is in the middle of the query', () => {
      expect(utils.queryEndsWithHead('source=logs | head 200 | stats count() by status')).toBe(
        false
      );
    });
  });

  describe('queryHasRunningAggregation', () => {
    it.each([
      'source=logs | stats avg(bytes), sum(bytes)',
      'source=logs | where status = 500 | stats count() as errors, max(bytes)',
      'source=logs | STATS max(bytes)',
      // Only the last stage counts, so a `by` earlier in the query is not a grouping clause.
      "source=logs | where message = 'sent by host' | stats max(bytes)",
    ])('streams %s', (query) => {
      expect(utils.queryHasRunningAggregation(query)).toBe(true);
    });

    it.each([
      'source=logs | stats count() by status',
      'source=logs | stats count() by span(@timestamp, 1h)',
      // Answered as a hit count, with no aggregation to report while it runs.
      'source=logs | stats count()',
      'source=logs | where status = 500 | stats count() as errors',
      // The last stage is not the aggregation, so the engine computes on top of it.
      'source=logs | stats count() as c | eval d = c * 2',
      'source=logs | eventstats count()',
      'source=logs | fields host, bytes',
      'source=logs',
    ])('does not stream %s', (query) => {
      expect(utils.queryHasRunningAggregation(query)).toBe(false);
    });
  });

  describe('queryIsAggregation', () => {
    it.each([
      'source=logs | stats count() by status',
      'source=logs | top 5 status',
      'source=logs | rare status',
      'source=logs | chart count() by status',
      'source=logs | timechart span=1h count()',
      'source=logs | transpose',
      "source=logs | xyseries host status in ('200') bytes",
      'source=logs | patterns message mode=aggregation',
      // Unlike queryIsBucketCountable, timewrap is still an aggregation: its running values change as
      // an async scan proceeds, so its partial results must not stream.
      'source=logs | timechart span=1h count() | timewrap 1d',
    ])('treats %s as an aggregation', (query) => {
      expect(utils.queryIsAggregation(query)).toBe(true);
    });

    // Languages whose query can start with a command.
    it.each(['stats count(*) by host', '\n  stats count(*) by host'])(
      'treats a leading %s as an aggregation only with leadingCommand',
      (query) => {
        expect(utils.queryIsAggregation(query)).toBe(false);
        expect(utils.queryIsAggregation(query, { leadingCommand: true })).toBe(true);
        expect(utils.queryIsBucketCountable(query)).toBe(false);
        expect(utils.queryIsBucketCountable(query, { leadingCommand: true })).toBe(true);
      }
    );

    it.each([
      'source=logs | where status = 200',
      'source=logs | table status, host',
      'source=logs | patterns message',
      'source=logs | patterns message mode=label',
      "source=logs | where msg = '| timewrap 1d'",
      'source=logs | where id in [source=other | stats count()]',
      "filter msg = 'stats count()'",
      '',
    ])('does not treat %s as an aggregation', (query) => {
      expect(utils.queryIsAggregation(query)).toBe(false);
    });
  });

  describe('patterns without mode= and the cluster default mode', () => {
    const bare = 'source=logs | patterns message';

    it('is an aggregation and bucket-countable only when the default is aggregation', () => {
      expect(utils.queryIsAggregation(bare)).toBe(false);
      expect(utils.queryIsAggregation(bare, { patternsDefaultMode: 'label' })).toBe(false);
      expect(utils.queryIsAggregation(bare, { patternsDefaultMode: 'aggregation' })).toBe(true);
      expect(utils.queryIsBucketCountable(bare)).toBe(false);
      expect(utils.queryIsBucketCountable(bare, { patternsDefaultMode: 'aggregation' })).toBe(true);
    });

    it('lets an explicit mode win over the default', () => {
      const options = { patternsDefaultMode: 'aggregation' as const };
      expect(utils.queryIsAggregation('source=logs | patterns message mode=label', options)).toBe(
        false
      );
      expect(
        utils.queryIsAggregation('source=logs | patterns message mode=aggregation', {
          patternsDefaultMode: 'label',
        })
      ).toBe(true);
    });
  });

  describe('queryIsBucketCountable', () => {
    it('should detect stats in a simple aggregation query', () => {
      expect(utils.queryIsBucketCountable('source=logs | stats count() by status')).toBe(true);
    });

    it('should detect top and rare as bucketing aggregations', () => {
      expect(utils.queryIsBucketCountable('source=logs | top 5 status')).toBe(true);
      expect(utils.queryIsBucketCountable('source=logs | rare status')).toBe(true);
      expect(utils.queryIsBucketCountable('source=logs | TOP 5 status')).toBe(true);
    });

    it('should detect the broader bucketing aggregations', () => {
      expect(utils.queryIsBucketCountable('source=logs | chart count() by status')).toBe(true);
      expect(utils.queryIsBucketCountable('source=logs | timechart span=1h count()')).toBe(true);
      expect(utils.queryIsBucketCountable('source=logs | transpose')).toBe(true);
      expect(utils.queryIsBucketCountable('source=logs | xyseries extension bytes clientip')).toBe(
        true
      );
    });

    it('should treat patterns as countable only in aggregation mode', () => {
      expect(utils.queryIsBucketCountable('source=logs | patterns message mode=aggregation')).toBe(
        true
      );
      expect(
        utils.queryIsBucketCountable('source=logs | patterns message mode = aggregation')
      ).toBe(true);
      // Default/label mode returns roughly one row per document, not pattern buckets.
      expect(utils.queryIsBucketCountable('source=logs | patterns message')).toBe(false);
      expect(utils.queryIsBucketCountable('source=logs | patterns message mode=label')).toBe(false);
    });

    it('ties mode=aggregation to the patterns command, not any command in the pipeline', () => {
      // `mode=aggregation` on a DIFFERENT command must not flip a label-mode patterns query to
      // countable. (No real PPL command other than `patterns` takes `mode=aggregation`, so
      // `somecmd` is a stand-in to exercise the anchoring.)
      expect(
        utils.queryIsBucketCountable(
          'source=logs | somecmd mode=aggregation | patterns message mode=label'
        )
      ).toBe(false);
      expect(
        utils.queryIsBucketCountable(
          'source=logs | patterns message mode=label | somecmd mode=aggregation'
        )
      ).toBe(false);
      // A genuine aggregation-mode patterns followed by another pipe is still countable.
      expect(
        utils.queryIsBucketCountable('source=logs | patterns message mode=aggregation | head 5')
      ).toBe(true);
    });

    it('should not treat timewrap as countable even with an upstream timechart', () => {
      // Its PIVOT reshape runs after the query plan, so a count probe overcounts.
      expect(
        utils.queryIsBucketCountable('source=logs | timechart span=1h count() | timewrap 1d')
      ).toBe(false);
      expect(utils.queryIsBucketCountable('source=logs | timechart count() | timewrap 1d')).toBe(
        false
      );
    });

    it('should not match top or rare inside a string or subquery', () => {
      expect(utils.queryIsBucketCountable("source=logs | where msg = '| top 5 host'")).toBe(false);
      expect(
        utils.queryIsBucketCountable('source=logs | where id in [source=other | rare status]')
      ).toBe(false);
    });

    it('should detect stats case-insensitively', () => {
      expect(utils.queryIsBucketCountable('source=logs | STATS count() by status')).toBe(true);
      expect(utils.queryIsBucketCountable('source=logs | Stats count() by host')).toBe(true);
      expect(utils.queryIsBucketCountable('source=logs | CHART count() by x')).toBe(true);
      expect(utils.queryIsBucketCountable('source=logs | Patterns message MODE=AGGREGATION')).toBe(
        true
      );
    });

    it('should detect stats with extra whitespace', () => {
      expect(utils.queryIsBucketCountable('source=logs |   stats count()')).toBe(true);
    });

    it('should return false for queries without an aggregation', () => {
      expect(utils.queryIsBucketCountable('source=logs | where status = 200')).toBe(false);
      expect(utils.queryIsBucketCountable('source=logs | head 100')).toBe(false);
    });

    it('should return false for empty query', () => {
      expect(utils.queryIsBucketCountable('')).toBe(false);
    });

    it('should not match stats inside subquery brackets', () => {
      expect(
        utils.queryIsBucketCountable('source=logs | where id in [source=other | stats count()]')
      ).toBe(false);
    });

    it('should count an outer aggregation even when a timewrap sits inside a subquery', () => {
      // The nested timewrap is masked out, so it does not disqualify the outer stats.
      expect(
        utils.queryIsBucketCountable('source=logs | where id in [x | timewrap 1d] | stats count()')
      ).toBe(true);
    });

    it('should detect stats in main query even with subquery', () => {
      expect(
        utils.queryIsBucketCountable(
          'source=logs | where id in [source=other | head 10] | stats count() by host'
        )
      ).toBe(true);
    });

    it('should not match "stats" that is not preceded by a pipe', () => {
      expect(utils.queryIsBucketCountable('source=stats_index')).toBe(false);
    });

    it('should not match stats inside single-quoted string', () => {
      expect(utils.queryIsBucketCountable("source=logs | where message = '| stats count()'")).toBe(
        false
      );
    });

    it('should not match stats inside double-quoted string', () => {
      expect(utils.queryIsBucketCountable('source=logs | where message = "| stats count()"')).toBe(
        false
      );
    });

    it('should detect stats after a quoted string containing stats', () => {
      expect(
        utils.queryIsBucketCountable(
          "source=logs | where msg = '| stats x' | stats count() by host"
        )
      ).toBe(true);
    });

    it('should not match stats inside a string with doubled-quote escaping', () => {
      expect(
        utils.queryIsBucketCountable("source=logs | where msg = 'it''s | stats count()'")
      ).toBe(false);
    });

    it('should not match stats inside multiline subquery brackets', () => {
      expect(
        utils.queryIsBucketCountable(
          'source=logs | where id in [\nsource=other\n| stats count() by id\n]'
        )
      ).toBe(false);
    });

    it('should not detect row-preserving or non-aggregation PPL commands', () => {
      // Row-preserving commands (append fields/summary row, ~one row per document)
      expect(utils.queryIsBucketCountable('source=logs | eventstats count() by status')).toBe(
        false
      );
      expect(utils.queryIsBucketCountable('source=logs | streamstats count() by status')).toBe(
        false
      );
      expect(utils.queryIsBucketCountable('source=logs | addtotals')).toBe(false);
      expect(utils.queryIsBucketCountable('source=logs | addcoltotals')).toBe(false);
      // Document filtering/transformation commands
      expect(utils.queryIsBucketCountable('source=logs | where status = 200')).toBe(false);
      expect(utils.queryIsBucketCountable('source=logs | head 100')).toBe(false);
      expect(utils.queryIsBucketCountable('source=logs | sort - timestamp')).toBe(false);
      expect(utils.queryIsBucketCountable('source=logs | dedup status')).toBe(false);
      expect(utils.queryIsBucketCountable('source=logs | fields status, host')).toBe(false);
      expect(utils.queryIsBucketCountable('source=logs | rename status as code')).toBe(false);
      expect(utils.queryIsBucketCountable('source=logs | eval new_field = status + 1')).toBe(false);
      expect(utils.queryIsBucketCountable('source=logs | parse message "(?<ip>\\d+)"')).toBe(false);
      expect(utils.queryIsBucketCountable('source=logs | grok message "%{IP:ip}"')).toBe(false);
      expect(utils.queryIsBucketCountable('source=logs | rex field=message "(?<ip>\\d+)"')).toBe(
        false
      );
      expect(utils.queryIsBucketCountable('source=logs | fillnull with 0')).toBe(false);
      expect(utils.queryIsBucketCountable('source=logs | flatten nested_field')).toBe(false);
      expect(utils.queryIsBucketCountable('source=logs | expand multi_value')).toBe(false);
      expect(utils.queryIsBucketCountable('source=logs | trendline sma(5, bytes)')).toBe(false);
      expect(utils.queryIsBucketCountable('source=logs | lookup accounts uid')).toBe(false);
      expect(utils.queryIsBucketCountable('source=logs | join left=l right=r on id')).toBe(false);
      expect(utils.queryIsBucketCountable('source=logs | regex message="error.*"')).toBe(false);
      expect(utils.queryIsBucketCountable('source=logs | table status, host, message')).toBe(false);
      expect(utils.queryIsBucketCountable('source=logs | mvcombine message')).toBe(false);
      expect(utils.queryIsBucketCountable('source=logs | mvexpand multi_value')).toBe(false);
      expect(utils.queryIsBucketCountable('source=logs | convert num(bytes)')).toBe(false);
      expect(
        utils.queryIsBucketCountable('source=logs | replace "error" with "err" in message')
      ).toBe(false);
      expect(utils.queryIsBucketCountable('source=logs | reverse')).toBe(false);
      expect(utils.queryIsBucketCountable('source=logs | spath input=json_field')).toBe(false);
      expect(utils.queryIsBucketCountable('source=logs | ad')).toBe(false);
      expect(utils.queryIsBucketCountable('source=logs | append [source=other]')).toBe(false);
      expect(utils.queryIsBucketCountable('source=logs | appendcol [source=other]')).toBe(false);
      expect(utils.queryIsBucketCountable('source=logs | appendpipe [stats count()]')).toBe(false);
      expect(utils.queryIsBucketCountable('source=logs | bin span=1h timestamp')).toBe(false);
      expect(utils.queryIsBucketCountable('source=logs | describe')).toBe(false);
      expect(utils.queryIsBucketCountable('source=logs | explain')).toBe(false);
      expect(
        utils.queryIsBucketCountable('source=logs | fieldformat bytes=num_format(bytes)')
      ).toBe(false);
      expect(utils.queryIsBucketCountable('source=logs | kmeans centroids=3')).toBe(false);
      expect(utils.queryIsBucketCountable('source=logs | ml action=predict')).toBe(false);
      expect(utils.queryIsBucketCountable('source=logs | nomv multi_value')).toBe(false);
      expect(utils.queryIsBucketCountable('source=logs | search status=200')).toBe(false);
    });
  });

  describe('buildPPLHistogramQuery', () => {
    it('should return original query when aggs is missing', () => {
      const query = 'source=logs';
      const histogramConfig = createBaseHistogramConfig();

      const result = utils.buildPPLHistogramQuery(query, histogramConfig);
      expect(result).toBe(query);
    });

    it('should build timechart query with breakdown field', () => {
      const query = 'source=logs';
      const histogramConfig = createBaseHistogramConfig({
        aggs: { 2: { date_histogram: {} } },
        breakdownField: 'status',
      });

      const result = utils.buildPPLHistogramQuery(query, histogramConfig);
      expect(result).toBe(
        'source=logs | rename @timestamp as @timestamp | timechart span=1h limit=4 count() by status'
      );
    });

    it('should build stats query without breakdown field', () => {
      const query = 'source=logs';
      const histogramConfig = createBaseHistogramConfig({
        aggs: { 2: { date_histogram: {} } },
      });

      const result = utils.buildPPLHistogramQuery(query, histogramConfig);
      expect(result).toBe('source=logs | stats count() by span(@timestamp, 1h)');
    });

    it('should preserve head clause in histogram query', () => {
      const query = 'source=logs | head 200';
      const histogramConfig = createBaseHistogramConfig({
        aggs: { 2: { date_histogram: {} } },
      });

      const result = utils.buildPPLHistogramQuery(query, histogramConfig);
      expect(result).toBe('source=logs | head 200 | stats count() by span(@timestamp, 1h)');
    });

    const withAggs = () => createBaseHistogramConfig({ aggs: { 2: { date_histogram: {} } } });

    it('drops a fields projection that would hide the time field', () => {
      // Without this the appended aggregation references a field the projection discarded, and PPL
      // rejects the whole query with "Field [@timestamp] not found."
      expect(utils.buildPPLHistogramQuery('source=logs | fields event_id, email', withAggs())).toBe(
        'source=logs | stats count() by span(@timestamp, 1h)'
      );
    });

    it('drops a fields projection that is not the last stage', () => {
      expect(
        utils.buildPPLHistogramQuery('source=logs | fields event_id | sort event_id', withAggs())
      ).toBe('source=logs | sort event_id | stats count() by span(@timestamp, 1h)');
    });

    it('drops every fields projection, not just the first', () => {
      expect(
        utils.buildPPLHistogramQuery(
          'source=logs | fields a, b | where a > 1 | fields a',
          withAggs()
        )
      ).toBe('source=logs | where a > 1 | stats count() by span(@timestamp, 1h)');
    });

    it('drops a projection that does include the time field, since it is then redundant', () => {
      expect(
        utils.buildPPLHistogramQuery('source=logs | fields @timestamp, event_id', withAggs())
      ).toBe('source=logs | stats count() by span(@timestamp, 1h)');
    });

    it('preserves row-set commands, which the histogram must reflect', () => {
      expect(
        utils.buildPPLHistogramQuery(
          'source=logs | where status_code = 500 | dedup email | head 50 | fields email',
          withAggs()
        )
      ).toBe(
        'source=logs | where status_code = 500 | dedup email | head 50 | stats count() by span(@timestamp, 1h)'
      );
    });

    it('preserves rex, which only adds columns and may feed a later stage', () => {
      expect(
        utils.buildPPLHistogramQuery(
          'source=logs | rex field=email "(?<domain>.+)" | where domain = \'x\' | fields domain',
          withAggs()
        )
      ).toBe(
        'source=logs | rex field=email "(?<domain>.+)" | where domain = \'x\' | stats count() by span(@timestamp, 1h)'
      );
    });

    it('is not fooled by the word fields inside a quoted string', () => {
      expect(
        utils.buildPPLHistogramQuery(`source=logs | where msg = '| fields a'`, withAggs())
      ).toBe(`source=logs | where msg = '| fields a' | stats count() by span(@timestamp, 1h)`);
    });

    it('builds no aggregation when a remaining stats may have consumed the time field', () => {
      const query = 'source=logs | stats count() by service';
      expect(utils.buildPPLHistogramQuery(query, withAggs())).toBe(query);
    });

    it('builds no aggregation when a rename may have moved the time field', () => {
      const query = 'source=logs | rename @timestamp as ts';
      expect(utils.buildPPLHistogramQuery(query, withAggs())).toBe(query);
    });

    it('drops an uppercase FIELDS, since PPL commands are case-insensitive', () => {
      expect(utils.buildPPLHistogramQuery('source=logs | FIELDS event_id', withAggs())).toBe(
        'source=logs | stats count() by span(@timestamp, 1h)'
      );
    });

    it('drops a mixed-case Fields', () => {
      expect(utils.buildPPLHistogramQuery('source=logs | Fields event_id', withAggs())).toBe(
        'source=logs | stats count() by span(@timestamp, 1h)'
      );
    });

    it('keeps a stage that merely mentions a field name beginning with "fields"', () => {
      // `fields_count` is a column, not the fields command.
      expect(utils.buildPPLHistogramQuery(`source=logs | where fields_count > 1`, withAggs())).toBe(
        `source=logs | where fields_count > 1 | stats count() by span(@timestamp, 1h)`
      );
    });

    it('keeps a where clause that filters on a column literally named fields', () => {
      expect(utils.buildPPLHistogramQuery(`source=logs | where fields = 'b'`, withAggs())).toBe(
        `source=logs | where fields = 'b' | stats count() by span(@timestamp, 1h)`
      );
    });

    it('drops a projection that selects a column named fields', () => {
      expect(utils.buildPPLHistogramQuery('source=logs | fields fields, a', withAggs())).toBe(
        'source=logs | stats count() by span(@timestamp, 1h)'
      );
    });

    it('drops a projection using exclusion syntax, which is still a projection', () => {
      expect(utils.buildPPLHistogramQuery('source=logs | fields - event_id', withAggs())).toBe(
        'source=logs | stats count() by span(@timestamp, 1h)'
      );
    });

    it('drops a projection using inclusion syntax', () => {
      expect(utils.buildPPLHistogramQuery('source=logs | fields + event_id', withAggs())).toBe(
        'source=logs | stats count() by span(@timestamp, 1h)'
      );
    });

    it('tolerates irregular whitespace around the command', () => {
      expect(utils.buildPPLHistogramQuery('source=logs |    fields   a,  b  ', withAggs())).toBe(
        'source=logs | stats count() by span(@timestamp, 1h)'
      );
    });

    it('handles a query written across multiple lines', () => {
      expect(
        utils.buildPPLHistogramQuery('source=logs\n| where a > 1\n| fields a\n', withAggs())
      ).toBe('source=logs | where a > 1 | stats count() by span(@timestamp, 1h)');
    });

    it('never strips the source clause, even when the index name contains "fields"', () => {
      expect(utils.buildPPLHistogramQuery('source=my_fields_index', withAggs())).toBe(
        'source=my_fields_index | stats count() by span(@timestamp, 1h)'
      );
    });

    it('ignores a fields command inside a bracketed subquery', () => {
      const query = 'source=logs | where a in [ source=other | fields a ]';
      expect(utils.buildPPLHistogramQuery(query, withAggs())).toBe(
        `${query} | stats count() by span(@timestamp, 1h)`
      );
    });

    it('builds no aggregation for an uppercase STATS', () => {
      const query = 'source=logs | STATS count() by service';
      expect(utils.buildPPLHistogramQuery(query, withAggs())).toBe(query);
    });

    it('builds no aggregation for an uppercase RENAME', () => {
      const query = 'source=logs | RENAME `@timestamp` as ts';
      expect(utils.buildPPLHistogramQuery(query, withAggs())).toBe(query);
    });

    it('is not fooled by the word stats inside a quoted string', () => {
      // Only a real stats command can consume the time field; a literal cannot.
      const query = `source=logs | where msg = '| stats count()' | fields a`;
      expect(utils.buildPPLHistogramQuery(query, withAggs())).toBe(
        `source=logs | where msg = '| stats count()' | stats count() by span(@timestamp, 1h)`
      );
    });

    it('returns the query unchanged when no time field is configured', () => {
      const config = createBaseHistogramConfig({
        aggs: { 2: { date_histogram: {} } },
        timeFieldName: '',
      });
      const query = 'source=logs | fields a';
      expect(utils.buildPPLHistogramQuery(query, config)).toBe(query);
    });

    it('drops back-to-back projections', () => {
      expect(utils.buildPPLHistogramQuery('source=logs | fields a, b | fields a', withAggs())).toBe(
        'source=logs | stats count() by span(@timestamp, 1h)'
      );
    });

    it('drops a projection listing back-tick quoted names', () => {
      expect(
        utils.buildPPLHistogramQuery('source=logs | fields `@timestamp`, `event.id`', withAggs())
      ).toBe('source=logs | stats count() by span(@timestamp, 1h)');
    });

    it.each(['eventstats avg(latency) as a', 'top 5 service', 'rare service'])(
      'builds no aggregation when a remaining | %s may have consumed the time field',
      (command) => {
        const query = `source=logs | ${command}`;
        expect(utils.buildPPLHistogramQuery(query, withAggs())).toBe(query);
      }
    );

    it('still refuses when the consuming command sits before a projection', () => {
      // The projection would be dropped, but the aggregation ahead of it is the blocker.
      const query = 'source=logs | stats count() as c by service | fields c';
      expect(utils.buildPPLHistogramQuery(query, withAggs())).toBe(query);
    });

    it('drops the projection when the breakdown field is the one projected away', () => {
      // The reason stripping matters for breakdowns: `service` must survive for the by-clause.
      const config = createBaseHistogramConfig({
        aggs: { 2: { date_histogram: {} } },
        breakdownField: 'service',
      });
      expect(utils.buildPPLHistogramQuery('source=logs | fields event_id', config)).toBe(
        'source=logs | rename @timestamp as @timestamp | timechart span=1h limit=4 count() by service'
      );
    });

    it('drops projections for the breakdown form too', () => {
      const config = createBaseHistogramConfig({
        aggs: { 2: { date_histogram: {} } },
        breakdownField: 'status',
      });
      expect(utils.buildPPLHistogramQuery('source=logs | fields event_id', config)).toBe(
        'source=logs | rename @timestamp as @timestamp | timechart span=1h limit=4 count() by status'
      );
    });
  });

  describe('processRawResultsForHistogram', () => {
    it('should return original results when aggs is missing', () => {
      const queryString = 'source=logs';
      const rawResults: any = { hits: { hits: [], total: 0 } };
      const histogramConfig = createBaseHistogramConfig();

      const result = utils.processRawResultsForHistogram(queryString, rawResults, histogramConfig);
      expect(result).toBe(rawResults);
    });

    it('should process results with breakdown field', () => {
      const queryString = 'source=logs';
      const rawResults: any = {
        hits: {
          hits: [
            { _source: { '@timestamp': '2023-01-01T00:00:00Z', status: '200', count: 10 } },
            { _source: { '@timestamp': '2023-01-01T01:00:00Z', status: '200', count: 15 } },
          ],
          total: 2,
        },
        fieldSchema: [{ name: '@timestamp' }, { name: 'status' }, { name: 'count' }],
      };
      const histogramConfig = createBaseHistogramConfig({
        aggs: { 2: { date_histogram: {} } },
        breakdownField: 'status',
      });

      const result = utils.processRawResultsForHistogram(queryString, rawResults, histogramConfig);

      expect((result as any).breakdownSeries).toBeDefined();
      expect((result as any).breakdownSeries.breakdownField).toBe('status');
    });

    it('should process results without breakdown field', () => {
      const queryString = 'source=logs';
      const rawResults: any = {
        hits: {
          hits: [{ _source: { count: 10, '@timestamp': '2023-01-01T00:00:00Z' } }],
          total: 1,
        },
        fieldSchema: [{ name: 'count' }, { name: '@timestamp' }],
      };
      const histogramConfig = createBaseHistogramConfig({
        aggs: { 2: { date_histogram: {} } },
      });

      const result = utils.processRawResultsForHistogram(queryString, rawResults, histogramConfig);

      expect(result.aggregations).toBeDefined();
      expect(result.aggregations['2']).toBeDefined();
    });
  });

  describe('processRawResultsForHistogram (PPL column resolution)', () => {
    const config = () => createBaseHistogramConfig({ aggs: { 2: { date_histogram: {} } } });

    it('reads a source histogram in either column order, with string counts', () => {
      const rows = [
        { '@timestamp': '2026-09-25 06:11:00.000', count: '100' },
        { '@timestamp': '2026-09-25T06:11:30.000Z', count: '60' },
      ];
      const expected = [
        {
          key_as_string: '2026-09-25 06:11:00.000',
          key: Date.UTC(2026, 8, 25, 6, 11, 0),
          doc_count: 100,
        },
        {
          key_as_string: '2026-09-25T06:11:30.000Z',
          key: Date.UTC(2026, 8, 25, 6, 11, 30),
          doc_count: 60,
        },
      ];
      const schemas = [
        [
          { name: '@timestamp', type: 'date' },
          { name: 'count', type: 'string' },
        ],
        [
          { name: 'count', type: 'string' },
          { name: '@timestamp', type: 'date' },
        ],
      ];
      schemas.forEach((fieldSchema) => {
        const rawResults: any = {
          hits: { hits: rows.map((row) => ({ _source: row })), total: 2 },
          fieldSchema,
        };
        const result = utils.processRawResultsForHistogram('source=x', rawResults, config());
        expect(result.hits.total).toBe(160);
        expect(result.aggregations['2'].buckets).toEqual(expected);
      });
    });

    it('reads digit-only bucket keys as epoch milliseconds', () => {
      const rawResults: any = {
        hits: { hits: [{ _source: { '@timestamp': '1790316660000', count: '4' } }], total: 1 },
        fieldSchema: [
          { name: '@timestamp', type: 'string' },
          { name: 'count', type: 'string' },
        ],
      };
      const result = utils.processRawResultsForHistogram('source=x', rawResults, config());
      expect(result.aggregations['2'].buckets[0].key).toBe(1790316660000);
      expect(result.hits.total).toBe(4);
    });

    it('reads epoch-millisecond bucket keys on the breakdown path', () => {
      const rawResults: any = {
        hits: {
          hits: [
            { _source: { '@timestamp': 1790316660000, svc: 'a', count: '2' } },
            { _source: { '@timestamp': '1790316720000', svc: 'b', count: 3 } },
            { _source: { '@timestamp': '2026-09-25 06:13:00.000', svc: 'a', count: '1' } },
          ],
          total: 3,
        },
        fieldSchema: [{ name: '@timestamp' }, { name: 'svc' }, { name: 'count' }],
      };
      const result: any = utils.processRawResultsForHistogram(
        'source=x',
        rawResults,
        createBaseHistogramConfig({ aggs: { 2: { date_histogram: {} } }, breakdownField: 'svc' })
      );
      expect(result.hits.total).toBe(6);
      expect(result.breakdownSeries.series).toEqual([
        {
          breakdownValue: 'a',
          dataPoints: [
            [1790316660000, 2],
            [Date.UTC(2026, 8, 25, 6, 13), 1],
          ],
        },
        { breakdownValue: 'b', dataPoints: [[1790316720000, 3]] },
      ]);
    });

    it('accepts epoch-millisecond bucket keys', () => {
      const rawResults: any = {
        hits: { hits: [{ _source: { '@timestamp': 1700000000000, count: 3 } }], total: 1 },
        fieldSchema: [
          { name: '@timestamp', type: 'long' },
          { name: 'count', type: 'long' },
        ],
      };
      const result = utils.processRawResultsForHistogram('source=x', rawResults, config());
      expect(result.aggregations['2'].buckets[0].key).toBe(1700000000000);
      expect(result.hits.total).toBe(3);
    });

    it('keeps the OpenSearch [count(), span()] order working', () => {
      const rawResults: any = {
        hits: {
          hits: [{ _source: { 'count()': 5, 'span(@timestamp,1h)': '2023-01-01 00:00:00' } }],
          total: 1,
        },
        fieldSchema: [
          { name: 'count()', type: 'integer' },
          { name: 'span(@timestamp,1h)', type: 'timestamp' },
        ],
      };
      const result = utils.processRawResultsForHistogram('source=x', rawResults, config());
      expect(result.hits.total).toBe(5);
      expect(result.aggregations['2'].buckets[0].key).toBe(Date.UTC(2023, 0, 1));
    });

    it('resolves columns by type when names are unrecognised', () => {
      expect(
        utils.resolvePPLHistogramColumns([
          { name: 'bucket', type: 'timestamp' },
          { name: 'n', type: 'long' },
        ])
      ).toEqual({ countField: 'n', bucketField: 'bucket' });
    });

    it('falls back to the OpenSearch positional order', () => {
      expect(utils.resolvePPLHistogramColumns([{ name: 'a' }, { name: 'b' }])).toEqual({
        countField: 'a',
        bucketField: 'b',
      });
      expect(utils.resolvePPLHistogramColumns([{ name: 'a' }])).toBeUndefined();
    });
  });

  describe('buildSQLHistogramQuery', () => {
    it('returns the original query when aggs is missing', () => {
      const query = 'SELECT * FROM logs';
      const result = utils.buildSQLHistogramQuery(query, createBaseHistogramConfig());
      expect(result).toBe(query);
    });

    it('buckets via the native date_histogram() function', () => {
      const query = 'SELECT * FROM logs';
      const config = createBaseHistogramConfig({
        aggs: { 2: { date_histogram: {} } },
        finalInterval: '1h',
      });
      const result = utils.buildSQLHistogramQuery(query, config);

      expect(result).toBe(
        'SELECT time_bucket, COUNT(*) ' +
          "FROM (SELECT date_histogram(field=`@timestamp`, interval='1h') AS time_bucket FROM (SELECT * FROM logs) sub_inner) sub " +
          'GROUP BY time_bucket ORDER BY time_bucket'
      );
    });

    it('passes a multiplier interval through to date_histogram', () => {
      const config = createBaseHistogramConfig({
        aggs: { 2: { date_histogram: {} } },
        finalInterval: '5m',
      });
      const result = utils.buildSQLHistogramQuery('SELECT * FROM logs', config);
      expect(result).toContain("date_histogram(field=`@timestamp`, interval='5m')");
    });

    it('passes a calendar month interval through to date_histogram', () => {
      const config = createBaseHistogramConfig({
        aggs: { 2: { date_histogram: {} } },
        finalInterval: '1M',
      });
      const result = utils.buildSQLHistogramQuery('SELECT * FROM logs', config);
      expect(result).toContain("date_histogram(field=`@timestamp`, interval='1M')");
    });

    it('passes a calendar year interval through to date_histogram', () => {
      const config = createBaseHistogramConfig({
        aggs: { 2: { date_histogram: {} } },
        finalInterval: '1y',
      });
      const result = utils.buildSQLHistogramQuery('SELECT * FROM logs', config);
      expect(result).toContain("date_histogram(field=`@timestamp`, interval='1y')");
    });

    it('preserves a trailing LIMIT', () => {
      const config = createBaseHistogramConfig({
        aggs: { 2: { date_histogram: {} } },
        finalInterval: '1h',
      });
      const result = utils.buildSQLHistogramQuery('SELECT * FROM logs LIMIT 10 OFFSET 5', config);
      expect(result).toContain('FROM (SELECT * FROM logs LIMIT 10 OFFSET 5) sub_inner');
    });

    it('builds a 2-dimensional GROUP BY when a breakdown field is set', () => {
      const config = createBaseHistogramConfig({
        aggs: { 2: { date_histogram: {} } },
        finalInterval: '1h',
        breakdownField: 'status',
      });
      const result = utils.buildSQLHistogramQuery('SELECT * FROM logs', config);
      expect(result).toBe(
        'SELECT time_bucket, breakdown, COUNT(*) ' +
          "FROM (SELECT date_histogram(field=`@timestamp`, interval='1h') AS time_bucket, `status` AS breakdown FROM (SELECT * FROM logs) sub_inner) sub " +
          'GROUP BY time_bucket, breakdown ORDER BY time_bucket'
      );
    });

    it('relabels non-top-N values to an OTHER bucket via CASE (pass 2)', () => {
      const config = createBaseHistogramConfig({
        aggs: { 2: { date_histogram: {} } },
        finalInterval: '1h',
        breakdownField: 'status',
      });
      const result = utils.buildSQLHistogramQuery('SELECT * FROM logs', config, ['200', "o'brien"]);
      // NULLs → 'NULL', top-N kept as-is, everything else → 'OTHER'; quotes doubled
      expect(result).toContain(
        "CASE WHEN `status` IS NULL THEN 'NULL' " +
          "WHEN `status` IN ('200', 'o''brien') THEN `status` ELSE 'OTHER' END AS breakdown"
      );
    });
  });

  describe('buildSQLTopBreakdownQuery', () => {
    it('returns the query unchanged when no breakdown field is set', () => {
      const query = 'SELECT * FROM logs';
      expect(utils.buildSQLTopBreakdownQuery(query, createBaseHistogramConfig())).toBe(query);
    });

    it('builds a top-N-by-count query for the breakdown field', () => {
      const config = createBaseHistogramConfig({ breakdownField: 'status' });
      const result = utils.buildSQLTopBreakdownQuery('SELECT * FROM logs', config);
      expect(result).toBe(
        'SELECT breakdown, COUNT(*) ' +
          'FROM (SELECT `status` AS breakdown FROM (SELECT * FROM logs) sub_inner) sub ' +
          'GROUP BY breakdown ORDER BY COUNT(*) DESC LIMIT 4'
      );
    });
  });

  describe('processRawResultsForHistogram (SQL)', () => {
    it('parses datetime bucket strings back to epoch ms', () => {
      const rawResults: any = {
        hits: {
          hits: [
            { _source: { time_bucket: '2023-01-01 00:00:00', 'COUNT(*)': 10 } },
            { _source: { time_bucket: '2023-01-01 01:00:00', 'COUNT(*)': 15 } },
          ],
          total: 2,
        },
        fieldSchema: [{ name: 'time_bucket' }, { name: 'COUNT(*)' }],
      };
      const config = createBaseHistogramConfig({
        aggs: { 2: { date_histogram: {} } },
        finalInterval: '1h',
      });

      const result = utils.processRawResultsForHistogram('SELECT ...', rawResults, config, true);

      const buckets = result.aggregations['2'].buckets;
      expect(buckets).toHaveLength(2);
      expect(buckets[0]).toEqual({
        key_as_string: '2023-01-01T00:00:00.000Z',
        key: Date.UTC(2023, 0, 1, 0, 0, 0),
        doc_count: 10,
      });
      expect(buckets[1].key).toBe(Date.UTC(2023, 0, 1, 1, 0, 0));
      expect(result.hits.total).toBe(25);
    });

    it('parses a month-interval bucket, which is still a full datetime key', () => {
      const rawResults: any = {
        hits: {
          hits: [{ _source: { time_bucket: '2023-02-01 00:00:00', 'COUNT(*)': 7 } }],
          total: 1,
        },
        fieldSchema: [{ name: 'time_bucket' }, { name: 'COUNT(*)' }],
      };
      const config = createBaseHistogramConfig({
        aggs: { 2: { date_histogram: {} } },
        finalInterval: '1M',
      });

      const result = utils.processRawResultsForHistogram('SELECT ...', rawResults, config, true);
      const buckets = result.aggregations['2'].buckets;
      expect(buckets[0].key).toBe(Date.UTC(2023, 1, 1));
    });

    it('returns original results when the SQL bucket columns are missing', () => {
      const rawResults: any = {
        hits: { hits: [{ _source: { foo: 1 } }], total: 1 },
        fieldSchema: [{ name: 'foo' }, { name: 'bar' }],
      };
      const config = createBaseHistogramConfig({ aggs: { 2: { date_histogram: {} } } });

      const result = utils.processRawResultsForHistogram('SELECT ...', rawResults, config, true);
      expect(result).toBe(rawResults);
    });

    it('does not treat a query as SQL histogram unless the flag is set', () => {
      // PPL-shaped results; flag defaults to false → PPL branch runs, not SQL.
      const rawResults: any = {
        hits: {
          hits: [{ _source: { count: 3, '@timestamp': '2023-01-01T00:00:00Z' } }],
          total: 1,
        },
        fieldSchema: [{ name: 'count' }, { name: '@timestamp' }],
      };
      const config = createBaseHistogramConfig({ aggs: { 2: { date_histogram: {} } } });

      const result = utils.processRawResultsForHistogram('source=logs', rawResults, config);
      // PPL branch keys on parseTimestampToMs of the @timestamp column
      expect(result.aggregations['2']).toBeDefined();
    });

    it('builds per-breakdown-value series when breakdownField is set', () => {
      const rawResults: any = {
        hits: {
          hits: [
            { _source: { time_bucket: '2023-01-01 00:00:00', breakdown: '200', 'COUNT(*)': 10 } },
            { _source: { time_bucket: '2023-01-01 01:00:00', breakdown: '200', 'COUNT(*)': 5 } },
            { _source: { time_bucket: '2023-01-01 00:00:00', breakdown: '500', 'COUNT(*)': 2 } },
          ],
          total: 3,
        },
        fieldSchema: [{ name: 'time_bucket' }, { name: 'breakdown' }, { name: 'COUNT(*)' }],
      };
      const config = createBaseHistogramConfig({
        aggs: { 2: { date_histogram: {} } },
        finalInterval: '1h',
        breakdownField: 'status',
      });

      const result: any = utils.processRawResultsForHistogram(
        'SELECT ...',
        rawResults,
        config,
        true
      );

      expect(result.breakdownSeries.breakdownField).toBe('status');
      expect(result.breakdownSeries.series).toHaveLength(2);
      expect(result.hits.total).toBe(17);

      const series200 = result.breakdownSeries.series.find((s: any) => s.breakdownValue === '200');
      expect(series200.dataPoints).toEqual([
        [Date.UTC(2023, 0, 1, 0), 10],
        [Date.UTC(2023, 0, 1, 1), 5],
      ]);
      const series500 = result.breakdownSeries.series.find((s: any) => s.breakdownValue === '500');
      expect(series500.dataPoints).toEqual([[Date.UTC(2023, 0, 1, 0), 2]]);
    });
  });

  describe('createHistogramConfigWithInterval', () => {
    let mockServices: any;
    let mockDataView: any;
    let mockGetState: jest.Mock;

    beforeEach(() => {
      mockDataView = {
        id: 'test-dataview',
        title: 'test-index',
        timeFieldName: '@timestamp',
      };

      mockServices = {
        data: {
          query: {
            timefilter: {
              timefilter: {
                getTime: jest.fn().mockReturnValue({ from: 'now-1h', to: 'now' }),
              },
            },
          },
          search: {
            aggs: {
              calculateAutoTimeExpression: jest.fn().mockReturnValue('1h'),
            },
          },
        },
      };

      mockGetState = jest.fn().mockReturnValue({
        legacy: { interval: 'auto' },
        queryEditor: { breakdownField: undefined },
      });

      (chartUtils.createHistogramConfigs as jest.Mock).mockReturnValue({
        toDsl: jest.fn().mockReturnValue({
          2: { date_histogram: { fixed_interval: '5m', field: '@timestamp' } },
        }),
      });
    });

    it('should return null when dataView has no timeFieldName', () => {
      const dataViewWithoutTime = { ...mockDataView, timeFieldName: null };
      const result = utils.createHistogramConfigWithInterval(
        dataViewWithoutTime,
        '1h',
        mockServices,
        mockGetState
      );
      expect(result).toBeNull();
    });

    it('should return null when interval is not provided', () => {
      const result = utils.createHistogramConfigWithInterval(
        mockDataView,
        undefined,
        mockServices,
        mockGetState
      );
      expect(result).toBeNull();
    });

    it('should create histogram config with provided interval', () => {
      const result = utils.createHistogramConfigWithInterval(
        mockDataView,
        '1h',
        mockServices,
        mockGetState
      );
      expect(result).not.toBeNull();
      expect(result!.effectiveInterval).toBe('1h');
    });

    it('should include breakdown field from state', () => {
      mockGetState.mockReturnValue({
        legacy: { interval: 'auto' },
        queryEditor: { breakdownField: 'status' },
      });

      const result = utils.createHistogramConfigWithInterval(
        mockDataView,
        '1h',
        mockServices,
        mockGetState
      );
      expect(result!.breakdownField).toBe('status');
    });
  });
});
