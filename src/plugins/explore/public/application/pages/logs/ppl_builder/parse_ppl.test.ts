/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { parsePPL, parseWherePredicate } from './parse_ppl';
import { buildPPL } from './build_ppl';
import { PPLBuilderState, WhereFilter } from './types';

// Normalize away builder-generated ids so round-trip comparisons are stable.
const stripIds = (state: PPLBuilderState) => ({
  searchExpression: state.searchExpression,
  filters: state.filters.map(({ id, ...rest }) => rest),
  aggregations: state.aggregations.map(({ id, ...rest }) => rest),
  groupBy: state.groupBy,
  sort: state.sort,
});

describe('parsePPL — canBuild gating', () => {
  it('treats an empty query as buildable/empty', () => {
    const result = parsePPL('');
    expect(result.canBuild).toBe(true);
    expect(result.state.searchExpression).toBe('');
  });

  it.each<[string, string]>([
    ['a plain source with no search expression', ''],
    ['a field-comparison search expression', 'service="web-store"'],
    ['a boolean search expression', 'status>=500 AND service="web-store"'],
    ["the compact field='value' form", "service='web'"],
    ['a full-text search term', 'ERROR'],
  ])('captures %s (source preserved)', (_label, expr) => {
    const result = parsePPL(`source = logs ${expr}`.trim());
    expect(result.canBuild).toBe(true);
    expect(result.state.searchExpression).toBe(expr);
    expect(result.state.sourceClause).toBe('source = logs');
  });

  it.each<[string, string]>([
    ['spaced source', 'source = logs'],
    ['compact source', 'source=logs'],
    ['back-quoted index', 'source = `my-index`'],
    ['the index = alias', 'index = logs'],
  ])('captures the source clause verbatim: %s', (_label, src) => {
    const result = parsePPL(`${src} | stats count()`);
    expect(result.canBuild).toBe(true);
    expect(result.state.sourceClause).toBe(src);
  });

  it('leaves sourceClause undefined for a source-less query', () => {
    const result = parsePPL('ERROR | stats count()');
    expect(result.canBuild).toBe(true);
    expect(result.state.sourceClause).toBeUndefined();
  });

  it('parses stats count by span', () => {
    const result = parsePPL('source = logs | stats count() by span(@timestamp, 1m)');
    expect(result.canBuild).toBe(true);
    expect(stripIds(result.state).aggregations).toEqual([{ fn: 'count' }]);
    expect(result.state.groupBy.span).toEqual({ field: '@timestamp', interval: '1m', auto: false });
  });

  it('parses a search expression combined with stats', () => {
    const result = parsePPL('source = logs ERROR | stats count() by span(@timestamp, 1m)');
    expect(result.canBuild).toBe(true);
    expect(result.state.searchExpression).toBe('ERROR');
    expect(stripIds(result.state).aggregations).toEqual([{ fn: 'count' }]);
  });

  it('parses avg with a group-by field', () => {
    const result = parsePPL('source = logs | stats avg(bytes) by service');
    expect(result.canBuild).toBe(true);
    expect(stripIds(result.state).aggregations).toEqual([{ fn: 'avg', field: 'bytes' }]);
    expect(result.state.groupBy.fields).toEqual(['service']);
  });

  it('parses percentile', () => {
    const result = parsePPL('source = logs | stats percentile(latency, 95)');
    expect(result.canBuild).toBe(true);
    expect(stripIds(result.state).aggregations).toEqual([
      { fn: 'percentile', field: 'latency', percentile: 95 },
    ]);
  });

  it.each([
    ['sort with a result limit', 'source = logs | stats count() by a | sort 5 a'],
    ['multi-column sort', 'source = logs | stats count() by a, b | sort a, b'],
    ['two sort clauses', 'source = logs | stats count() by a | sort a | sort b'],
    ['dedup command', 'source = logs | dedup field'],
    ['head command', 'source = logs | head 10'],
    ['eval command', 'source = logs | eval x = a + b'],
    ['eval no aggregation uses', 'source = logs | eval x = a + b | stats count()'],
    ['stats then more', 'source = logs | stats count() | head 1'],
    ['unmodeled scalar fn', 'source = logs | stats avg(concat(a, b))'],
    ['arithmetic field expr', 'source = logs | stats avg(latency / 1000)'],
  ])('sets canBuild=false for %s', (_label, query) => {
    expect(parsePPL(query).canBuild).toBe(false);
  });

  it('parses the dc alias into distinct_count', () => {
    const result = parsePPL('source = logs | stats dc(user.id)');
    expect(result.canBuild).toBe(true);
    expect(result.state.aggregations[0]).toMatchObject({ fn: 'distinct_count', field: 'user.id' });
  });

  it('parses a bare sort on raw rows (no preceding stats)', () => {
    const result = parsePPL('source = logs ERROR | sort -bytes');
    expect(result.canBuild).toBe(true);
    expect(result.state.aggregations).toEqual([]);
    expect(result.state.searchExpression).toBe('ERROR');
    expect(result.state.sort).toEqual({ column: 'bytes', desc: true });
  });

  it.each<[string, string, PPLBuilderState['sort']]>([
    [
      'a trailing sort on a group-by field (ascending by default)',
      'source = logs | stats count() by service | sort service',
      { column: 'service', desc: false },
    ],
    [
      'a descending sort on a back-quoted aggregation column',
      'source = logs | stats count() by service | sort -`count()`',
      { column: 'count()', desc: true },
    ],
    [
      'a trailing `desc` keyword as descending',
      'source = logs | stats avg(bytes) by service | sort service desc',
      { column: 'service', desc: true },
    ],
  ])('parses %s', (_label, query, sort) => {
    const result = parsePPL(query);
    expect(result.canBuild).toBe(true);
    expect(result.state.sort).toEqual(sort);
  });
});

describe('parseWherePredicate', () => {
  const strip = (p: string) => {
    const f = parseWherePredicate(p);
    return f && { field: f.field, operator: f.operator, values: f.values };
  };

  it.each<[string, Pick<WhereFilter, 'field' | 'operator' | 'values'>]>([
    ["`response` = '200'", { field: 'response', operator: 'is', values: ['200'] }],
    ['`response` != 200', { field: 'response', operator: 'is_not', values: ['200'] }],
    [
      '`status` = 200 OR `status` = 404',
      { field: 'status', operator: 'is_one_of', values: ['200', '404'] },
    ],
    [
      "`m` != 'GET' AND `m` != 'POST'",
      { field: 'm', operator: 'is_not_one_of', values: ['GET', 'POST'] },
    ],
    [
      '`bytes` >= 1 AND `bytes` < 9',
      { field: 'bytes', operator: 'is_between', values: ['1', '9'] },
    ],
    [
      '`bytes` < 1 OR `bytes` >= 9',
      { field: 'bytes', operator: 'is_not_between', values: ['1', '9'] },
    ],
    ['`bytes` >= 10', { field: 'bytes', operator: 'is_between', values: ['10', ''] }],
    ['`bytes` < 500', { field: 'bytes', operator: 'is_between', values: ['', '500'] }],
    ['ISNOTNULL(`user`)', { field: 'user', operator: 'exists', values: [] }],
    ['ISNULL(`user`)', { field: 'user', operator: 'not_exists', values: [] }],
    // Back-quoted field names with non-identifier chars (spaces, #, ...) must parse back.
    ["`geo.city name` = 'NYC'", { field: 'geo.city name', operator: 'is', values: ['NYC'] }],
    [
      '`weird#hash` >= 1 AND `weird#hash` < 9',
      { field: 'weird#hash', operator: 'is_between', values: ['1', '9'] },
    ],
    ['ISNOTNULL(`my field`)', { field: 'my field', operator: 'exists', values: [] }],
    // A back-quoted field name containing AND/OR must not be split as a boolean.
    ["`a AND b` = 'x'", { field: 'a AND b', operator: 'is', values: ['x'] }],
  ])('parses %s', (predicate, expected) => {
    expect(strip(predicate)).toEqual(expected);
  });

  it.each([
    ['mixed AND/OR', '`a` = 1 AND `b` = 2 OR `c` = 3'],
    ['cross-field comparison', '`a` = `b`'],
    ['arbitrary function', 'LIKE(`a`, "x%")'],
  ])('returns null for %s (a shape the builder cannot model)', (_label, predicate) => {
    expect(parseWherePredicate(predicate)).toBeNull();
  });
});

describe('parsePPL — where filters', () => {
  it('parses a leading where filter into state.filters', () => {
    const result = parsePPL("source = logs | where `response` = '200'");
    expect(result.canBuild).toBe(true);
    expect(result.state.filters).toHaveLength(1);
    expect(result.state.filters[0]).toMatchObject({
      field: 'response',
      operator: 'is',
      values: ['200'],
    });
  });

  it('parses multiple where filters before a stats clause', () => {
    const result = parsePPL(
      'source = logs | where `response` = 500 | where ISNOTNULL(`user`) | stats count() by service'
    );
    expect(result.canBuild).toBe(true);
    expect(result.state.filters.map((f) => f.operator)).toEqual(['is', 'exists']);
    expect(result.state.aggregations).toHaveLength(1);
  });

  it('falls back to code for a where after an eval, which the builder would write ahead of it', () => {
    const after = parsePPL(
      'source = t | eval duration_ms = durationInNanos / 1000000.0 | where `duration_ms` >= 500 | stats avg(duration_ms)'
    );
    expect(after.canBuild).toBe(false);
    const before = parsePPL(
      'source = t | where `status` = 200 | eval duration_ms = durationInNanos / 1000000.0 | stats avg(duration_ms)'
    );
    expect(before.canBuild).toBe(true);
    expect(before.state.filters).toHaveLength(1);
  });

  it.each([
    ['a where the builder cannot model', 'source = logs | where `a` = 1 AND `b` = 2 OR `c` = 3'],
    ['a where after stats', 'source = logs | stats count() by service | where `count()` > 5'],
  ])('falls back to code mode for %s', (_label, query) => {
    expect(parsePPL(query).canBuild).toBe(false);
  });
});

describe('parsePPL / buildPPL round-trip', () => {
  const cases: PPLBuilderState[] = [
    {
      searchExpression: 'service="web-store"',
      filters: [],
      aggregations: [],
      groupBy: { fields: [] },
    },
    {
      searchExpression: 'level!="DEBUG" AND timeout',
      filters: [],
      aggregations: [],
      groupBy: { fields: [] },
    },
    {
      searchExpression: 'status>=500',
      filters: [],
      aggregations: [{ id: 'a', fn: 'count' }],
      groupBy: { fields: [], span: { field: '@timestamp', interval: '1m', auto: false } },
    },
    {
      searchExpression: '',
      filters: [],
      aggregations: [{ id: 'a', fn: 'avg', field: 'bytes' }],
      groupBy: { fields: ['service'] },
    },
    {
      searchExpression: '',
      filters: [],
      aggregations: [
        { id: 'a', fn: 'distinct_count', field: 'user.id' },
        { id: 'b', fn: 'median', field: 'latency' },
        { id: 'c', fn: 'stddev_samp', field: 'bytes' },
      ],
      groupBy: { fields: ['service'] },
    },
    {
      searchExpression: '',
      filters: [],
      aggregations: [
        {
          id: 'a',
          fn: 'avg',
          field: 'latency',
          functions: [{ id: 'abs', name: 'abs', params: [] }],
        },
      ],
      groupBy: { fields: [] },
    },
    {
      searchExpression: '',
      filters: [],
      aggregations: [
        {
          id: 'a',
          fn: 'max',
          field: 'latency',
          functions: [
            { id: 'round', name: 'round', params: ['1'] },
            { id: 'abs', name: 'abs', params: [] },
          ],
        },
      ],
      groupBy: { fields: ['service'] },
    },
    {
      searchExpression: '',
      filters: [],
      aggregations: [
        {
          id: 'a',
          fn: 'percentile',
          field: 'latency',
          percentile: 90,
          functions: [{ id: 'round', name: 'round', params: [] }],
        },
      ],
      groupBy: { fields: [] },
    },
    {
      searchExpression: '',
      filters: [],
      aggregations: [{ id: 'a', fn: 'count' }],
      groupBy: { fields: ['service'] },
      sort: { column: 'count()', desc: true },
    },
    {
      searchExpression: 'ERROR',
      filters: [],
      aggregations: [{ id: 'a', fn: 'avg', field: 'bytes' }],
      groupBy: { fields: ['service'] },
      sort: { column: 'service', desc: false },
    },
    {
      searchExpression: 'ERROR',
      filters: [],
      aggregations: [],
      groupBy: { fields: [] },
      sort: { column: 'bytes', desc: true },
    },
    {
      searchExpression: '',
      filters: [{ id: 'f1', field: 'response', operator: 'is', values: ['200'] }],
      aggregations: [],
      groupBy: { fields: [] },
    },
    {
      searchExpression: 'ERROR',
      filters: [
        { id: 'f1', field: 'service', operator: 'is_not', values: ["o'brien"] },
        { id: 'f2', field: 'status', operator: 'is_one_of', values: ['200', '404'] },
      ],
      aggregations: [],
      groupBy: { fields: [] },
    },
    {
      searchExpression: '',
      filters: [
        { id: 'f1', field: 'method', operator: 'is_not_one_of', values: ['GET', 'POST'] },
        { id: 'f2', field: 'user', operator: 'exists', values: [] },
      ],
      aggregations: [],
      groupBy: { fields: [] },
    },
    {
      searchExpression: '',
      filters: [
        { id: 'f1', field: 'bytes', operator: 'is_between', values: ['100', '500'] },
        { id: 'f2', field: 'latency', operator: 'is_not_between', values: ['10', '20'] },
        { id: 'f3', field: 'agent', operator: 'not_exists', values: [] },
      ],
      aggregations: [],
      groupBy: { fields: [] },
    },
    // Non-bare-identifier field names are back-quoted on emit and must parse back.
    {
      searchExpression: '',
      filters: [
        { id: 'f1', field: 'geo.city name', operator: 'is', values: ['NYC'] },
        { id: 'f2', field: 'field:colon', operator: 'is_not', values: ['x'] },
        { id: 'f3', field: 'req/path', operator: 'is_one_of', values: ['/a', '/b'] },
        { id: 'f4', field: 'weird#hash', operator: 'is_between', values: ['1', '9'] },
        { id: 'f5', field: 'my field', operator: 'exists', values: [] },
      ],
      aggregations: [],
      groupBy: { fields: [] },
    },
    // One-sided ranges compile to a lone comparison; must round-trip to a partial is_between.
    {
      searchExpression: '',
      filters: [{ id: 'f1', field: 'bytes', operator: 'is_between', values: ['10', ''] }],
      aggregations: [],
      groupBy: { fields: [] },
    },
    {
      searchExpression: '',
      filters: [{ id: 'f1', field: 'bytes', operator: 'is_between', values: ['', '500'] }],
      aggregations: [],
      groupBy: { fields: [] },
    },
    {
      searchExpression: 'ERROR',
      filters: [{ id: 'f1', field: 'response', operator: 'is', values: ['500'] }],
      aggregations: [{ id: 'a', fn: 'count' }],
      groupBy: { fields: ['service'] },
      sort: { column: 'count()', desc: true },
    },
    {
      searchExpression: '',
      filters: [],
      aggregations: [{ id: 'a', fn: 'avg', field: 'response-time' }],
      groupBy: { fields: [] },
    },
    {
      searchExpression: '',
      filters: [],
      aggregations: [
        {
          id: 'a',
          fn: 'max',
          field: 'response-time',
          functions: [{ id: 'abs', name: 'abs', params: [] }],
        },
      ],
      groupBy: {
        fields: ['host-name'],
        span: { field: 'event-time', interval: '1m', auto: false },
      },
    },
  ];

  it.each(cases.map((c, i) => [i, c]))('round-trips case %i', (_i, state) => {
    // Cases carry no sourceClause; prepend one (as the execution layer does) so
    // parsePPL sees a full query. stripIds ignores the captured source.
    const ppl = `source = logs ${buildPPL(state as PPLBuilderState)}`.trim();
    const reparsed = parsePPL(ppl);
    expect(reparsed.canBuild).toBe(true);
    expect(stripIds(reparsed.state)).toEqual(stripIds(state as PPLBuilderState));
  });

  it.each<[string, string]>([
    ['spaced source', 'source = logs'],
    ['compact source', 'source=logs'],
    ['back-quoted index', 'source = `my-index`'],
    ['index = alias', 'index = logs'],
  ])('preserves the source clause verbatim through parse -> build -> parse (%s)', (_label, src) => {
    const original = `${src} | WHERE \`bytes\` < 200 | stats count() by service`;
    const parsed = parsePPL(original);
    expect(parsed.canBuild).toBe(true);
    expect(parsed.state.sourceClause).toBe(src);

    const rebuilt = buildPPL(parsed.state);
    expect(rebuilt.startsWith(src)).toBe(true);

    const reparsed = parsePPL(rebuilt);
    expect(reparsed.canBuild).toBe(true);
    expect(reparsed.state.sourceClause).toBe(src);
    expect(stripIds(reparsed.state)).toEqual(stripIds(parsed.state));
  });
});

describe('parsePPL: a condition on alternate field names', () => {
  const parse = (where: string) => parsePPL(`source = t | WHERE ${where}`);

  it.each([
    [
      'a range',
      '(`a` >= 400 AND `a` < 500) OR (`b` >= 400 AND `b` < 500)',
      'is_between',
      ['400', '500'],
    ],
    ['exists', 'ISNOTNULL(`a`) OR ISNOTNULL(`b`)', 'exists', []],
    ['an equality', "`a` = 'x' OR `b` = 'x'", 'is', ['x']],
    ['not exists', 'ISNULL(`a`) AND ISNULL(`b`)', 'not_exists', []],
    ['an inequality', "`a` != 'x' AND `b` != 'x'", 'is_not', ['x']],
  ])('reads %s as one filter on both names', (_name, where, operator, values) => {
    const parsed = parse(where);
    expect(parsed.canBuild).toBe(true);
    expect(parsed.state.filters).toHaveLength(1);
    expect(parsed.state.filters[0]).toMatchObject({
      field: 'a',
      alternates: ['b'],
      operator,
      values,
    });
  });

  it('round-trips through buildPPL', () => {
    const where = '(`a` >= 400 AND `a` < 500) OR (`b` >= 400 AND `b` < 500)';
    expect(buildPPL(parse(where).state)).toContain(`WHERE ${where}`);
  });

  it.each([['a including condition joined with AND', 'ISNOTNULL(`a`) AND ISNOTNULL(`b`)']])(
    'does not read %s as one filter',
    (_name, where) => {
      expect(parse(where).canBuild).toBe(false);
    }
  );

  it('reads an excluding condition joined with OR as an "or" of its parts, not alternate names', () => {
    const parsed = parse('ISNULL(`a`) OR ISNULL(`b`)');
    expect(parsed.canBuild).toBe(true);
    expect(parsed.state.filters[0]).toMatchObject({
      field: 'a',
      operator: 'not_exists',
      orWith: [{ field: 'b', operator: 'not_exists', values: [] }],
    });
    expect(parsed.state.filters[0].alternates).toBeUndefined();
    expect(buildPPL(parsed.state)).toContain('WHERE ISNULL(`a`) OR ISNULL(`b`)');
  });

  describe('different conditions on different fields', () => {
    const where = "`t` = 'ERROR' OR `t` = 'Error' OR (`n` >= 17 AND `n` < 25)";

    it('reads them as one filter that any of them satisfies', () => {
      const parsed = parse("(`t` = 'ERROR' OR `t` = 'Error') OR (`n` >= 17 AND `n` < 25)");
      expect(parsed.canBuild).toBe(true);
      expect(parsed.state.filters).toHaveLength(1);
      expect(parsed.state.filters[0]).toMatchObject({
        field: 't',
        operator: 'is_one_of',
        values: ['ERROR', 'Error'],
        orWith: [{ field: 'n', operator: 'is_between', values: ['17', '25'] }],
      });
    });

    it('round-trips through buildPPL', () => {
      const text = "(`t` = 'ERROR' OR `t` = 'Error') OR (`n` >= 17 AND `n` < 25)";
      expect(buildPPL(parse(text).state)).toContain(`WHERE ${text}`);
    });

    it('reads a plain OR across two fields', () => {
      const parsed = parse('`a` = 1 OR `b` = 2');
      expect(parsed.state.filters[0]).toMatchObject({
        field: 'a',
        operator: 'is',
        orWith: [{ field: 'b', operator: 'is', values: ['2'] }],
      });
    });

    it('still refuses a mix of AND and OR it cannot show', () => {
      expect(parse(where).canBuild).toBe(false);
    });
  });

  it('still reads a list on one field as is_one_of', () => {
    const parsed = parse('`a` = 1 OR `a` = 2');
    expect(parsed.state.filters[0]).toMatchObject({ operator: 'is_one_of', values: ['1', '2'] });
    expect(parsed.state.filters[0].alternates).toBeUndefined();
  });
});

describe('parsePPL: aliased and derived aggregations', () => {
  it('reads an alias on an aggregation', () => {
    const parsed = parsePPL('source = t | stats avg(latency) as avg_latency by service');
    expect(parsed.canBuild).toBe(true);
    expect(parsed.state.aggregations[0]).toMatchObject({
      fn: 'avg',
      field: 'latency',
      alias: 'avg_latency',
    });
  });

  it('reads a field computed ahead of the aggregation', () => {
    const query =
      'source = t | eval duration_ms = durationInNanos / 1000000.0 | stats percentile(duration_ms, 95) as p95_ms by service';
    const parsed = parsePPL(query);
    expect(parsed.canBuild).toBe(true);
    expect(parsed.state.aggregations[0]).toMatchObject({
      fn: 'percentile',
      percentile: 95,
      field: 'duration_ms',
      alias: 'p95_ms',
      derive: { name: 'duration_ms', expression: 'durationInNanos / 1000000.0' },
    });
    expect(buildPPL(parsed.state)).toBe(query);
  });

  it('shares one eval between aggregations of the same field', () => {
    const parsed = parsePPL('source = t | eval d = x / 2 | stats avg(d) as a, max(d) as m');
    expect(parsed.canBuild).toBe(true);
    expect(buildPPL(parsed.state)).toBe(
      'source = t | eval d = x / 2 | stats avg(d) as a, max(d) as m'
    );
  });

  it('cannot show an eval no aggregation uses', () => {
    expect(parsePPL('source = t | eval d = x / 2 | stats count()').canBuild).toBe(false);
    expect(parsePPL('source = t | eval d = x / 2').canBuild).toBe(false);
  });

  it('cannot show an eval after the stats', () => {
    expect(parsePPL('source = t | stats count() as c | eval d = c / 2').canBuild).toBe(false);
  });
});
