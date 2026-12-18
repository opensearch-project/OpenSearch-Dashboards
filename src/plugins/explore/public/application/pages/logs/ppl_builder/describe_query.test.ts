/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { describeFilter, summarizeQuery, QuerySummaryInput } from './describe_query';
import { emptyState, PPLBuilderState, WhereFilter } from './types';

const labels: Record<string, string> = {
  'resource.attributes.service.name': 'Service',
  'status.code': 'Status code',
  durationInNanos: 'Duration',
};
const fieldLabel = (field: string) => labels[field] ?? field;

const input = (state: Partial<PPLBuilderState> = {}, extra: Partial<QuerySummaryInput> = {}) => ({
  state: { ...emptyState(), ...state },
  fieldLabel,
  measureLabel: () => undefined,
  scopes: [],
  pinned: [],
  isShownElsewhere: () => false,
  everything: 'All spans',
  items: 'Spans',
  ...extra,
});

const filter = (extra: Partial<WhereFilter>): WhereFilter => ({
  id: 'f',
  field: 'status.code',
  operator: 'is',
  values: ['2'],
  ...extra,
});

describe('summarizeQuery', () => {
  it('leaves out a filter that has no value yet, as the query does', () => {
    const state = {
      filters: [filter({ values: [] }), filter({ id: 'g', field: 'name', values: ['x'] })],
    };
    expect(summarizeQuery(input(state)).where).toBe('name = x');
    expect(summarizeQuery(input({ filters: [filter({ values: [] })] })).where).toBe('All spans');
  });

  it('leaves out what the active language would not write, not only what PPL would not', () => {
    const state = {
      filters: [filter({ id: 'a', field: 'name', values: ['x'] }), filter({ id: 'b' })],
    };
    const summary = summarizeQuery(
      input(state, { isComplete: (candidate: WhereFilter) => candidate.id === 'a' })
    );
    expect(summary.where).toBe('name = x');
  });

  it('says the operator in words that are translated, and the field and values in one message', () => {
    const state = {
      filters: [
        filter({ field: 'name', operator: 'exists', values: [] }),
        filter({ id: 'g', field: 'name', operator: 'is_one_of', values: ['a', 'b'] }),
      ],
    };
    expect(summarizeQuery(input(state)).chips.map((chip) => chip.text)).toEqual([
      'name exists',
      'name in a, b',
    ]);
  });

  it('says which percentile, and names a sort on a metric by that metric', () => {
    const state = {
      aggregations: [
        { id: 'a', fn: 'percentile', field: 'durationInNanos', percentile: 99 },
        { id: 'b', fn: 'count' },
      ],
      sort: { column: 'p99_col', desc: true },
    } as Partial<PPLBuilderState>;
    const summary = summarizeQuery(
      input(state, {
        aggregationColumn: (agg) => (agg.fn === 'percentile' ? 'p99_col' : 'count_col'),
      })
    );
    expect(summary.show).toBe('p99 of Duration, Count, sorted by p99 of Duration, highest first');
  });

  it('says a duration the way its chip does, not as raw nanoseconds', () => {
    const state = {
      filters: [
        filter({ field: 'durationInNanos', operator: 'is_between', values: ['1000000000', ''] }),
      ],
    };
    expect(
      summarizeQuery(input(state, { durationFields: new Set(['durationInNanos']) })).where
    ).toBe('Duration ≥ 1s');
  });

  it('says all of them, and the plain items, when nothing narrows or aggregates', () => {
    expect(summarizeQuery(input())).toEqual(
      expect.objectContaining({ where: 'All spans', show: 'Spans', chips: [] })
    );
  });

  it('says every condition that narrows the results, on one line', () => {
    const { where } = summarizeQuery(
      input(
        { searchExpression: 'checkout', filters: [filter({})] },
        {
          scopes: ['Span kind: Server', 'Root spans only'],
          pinned: [{ label: 'Service', values: ['flagd'] }],
        }
      )
    );
    expect(where).toBe(
      'Span kind: Server · Root spans only · “checkout” · Service = flagd · Status code = 2'
    );
  });

  it('does not say a filter another control already shows', () => {
    const { where } = summarizeQuery(
      input(
        {
          filters: [
            filter({}),
            filter({
              id: 'g',
              field: 'durationInNanos',
              operator: 'is_between',
              values: ['1s', ''],
            }),
          ],
        },
        { isShownElsewhere: (f) => f.id === 'f' }
      )
    );
    expect(where).toBe('Duration ≥ 1s');
  });

  it('says several values as a list, and a range as a range', () => {
    expect(
      describeFilter(filter({ operator: 'is_one_of', values: ['a', 'b', 'c', 'd'] }), fieldLabel)
    ).toBe('Status code in a, b, c +1');
    expect(
      describeFilter(
        filter({ field: 'durationInNanos', operator: 'is_between', values: ['1s', '5s'] }),
        fieldLabel
      )
    ).toBe('Duration 1s – 5s');
    expect(describeFilter(filter({ operator: 'exists', values: [] }), fieldLabel)).toContain(
      'Status code'
    );
  });

  it('says a list of one as a plain comparison, and a filter any of several conditions satisfies as "or"', () => {
    expect(describeFilter(filter({ operator: 'is_one_of', values: ['2'] }), fieldLabel)).toBe(
      'Status code = 2'
    );
    expect(
      describeFilter(
        filter({
          orWith: [{ field: 'resource.attributes.service.name', operator: 'is', values: ['x'] }],
        }),
        fieldLabel
      )
    ).toBe('Status code = 2 or Service = x');
  });

  it('shows the metrics, what they are grouped by and how they are sorted', () => {
    const { show } = summarizeQuery(
      input(
        {
          aggregations: [
            { id: 'a', fn: 'avg', field: 'durationInNanos' },
            { id: 'b', fn: 'count' },
          ],
          groupBy: {
            fields: ['resource.attributes.service.name'],
            span: { field: 'endTime', interval: '12h', auto: false },
          },
          sort: { column: 'count()', desc: true },
        },
        {}
      )
    );
    expect(show).toBe(
      'Average of Duration, Count by Service, every 12h, sorted by count(), highest first'
    );
  });

  it("uses a curated measure's own name", () => {
    const { show } = summarizeQuery(
      input(
        { aggregations: [{ id: 'a', fn: 'avg', field: 'duration_ms', alias: 'avg_latency_ms' }] },
        { measureLabel: (alias) => (alias === 'avg_latency_ms' ? 'Average latency' : undefined) }
      )
    );
    expect(show).toBe('Average latency');
  });

  it('gives the conditions as chips: quick filters first, a single equality as field and value', () => {
    const summary = summarizeQuery(
      input(
        {
          filters: [
            filter({
              field: 'resource.attributes.service.name',
              values: ['flagd'],
              operator: 'is',
            }),
          ],
        },
        { quickFilters: ['Failed requests'], scopes: ['Server'] }
      )
    );
    expect(summary.chips.map((chip) => chip.kind)).toEqual(['quick', 'scope', 'filter']);
    expect(summary.chips[2]).toEqual(expect.objectContaining({ field: 'Service', value: 'flagd' }));
    expect(summary.where).toBe('Failed requests · Server · Service = flagd');
  });

  it('gives the metrics, the groups and the sort apart, for the line after the arrow', () => {
    const summary = summarizeQuery(
      input({
        aggregations: [{ id: 'a', fn: 'count' }],
        groupBy: { fields: ['resource.attributes.service.name'] },
      })
    );
    expect(summary.metrics).toEqual(['Count']);
    expect(summary.groups).toEqual(['Service']);
  });
});
