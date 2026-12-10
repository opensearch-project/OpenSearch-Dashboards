/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { i18n } from '@osd/i18n';
import { AGG_FN_MAP } from './operations';
import { compileWhereFilter } from './build_ppl';
import { OPERATOR_DEF_MAP } from './where_operators';
import { formatNanosAsDuration } from './duration_units';
import { Aggregation, PPLBuilderState, WhereFilter } from './types';

/** The field's plain name, as the builder's chips show it. */
type FieldLabeler = (field: string) => string;

const join = (parts: string[]) => parts.filter(Boolean).join(' · ');

const valuesText = (values: string[]) => {
  const shown = values
    .slice(0, 3)
    .map((value) => (value === '' ? '""' : value))
    .join(', ');
  return values.length > 3
    ? i18n.translate('explore.pplBuilder.summary.moreValues', {
        defaultMessage: '{values} +{count}',
        values: { values: shown, count: values.length - 3 },
      })
    : shown;
};

/** One condition as text: "Service = flagd", "Duration 1s – 5s", "Error type exists". */
const describeCondition = (
  condition: Pick<WhereFilter, 'field' | 'operator' | 'values'>,
  fieldLabel: FieldLabeler,
  durationFields: ReadonlySet<string> = new Set()
): string => {
  const { field, operator } = condition;
  // A duration is held in nanoseconds; the summary says "1s", as the filter chip does.
  const values = durationFields.has(field)
    ? condition.values.map((value) => (value === '' ? value : formatNanosAsDuration(value)))
    : condition.values;
  const name = fieldLabel(field);
  if (operator === 'exists' || operator === 'not_exists') {
    return i18n.translate('explore.pplBuilder.summary.exists', {
      defaultMessage: '{field} {operator}',
      values: { field: name, operator: OPERATOR_DEF_MAP[operator].shortLabel },
    });
  }
  if (operator === 'is_between' || operator === 'is_not_between') {
    const [from = '', to = ''] = values;
    const negated = operator === 'is_not_between';
    if (from && to) {
      return negated
        ? i18n.translate('explore.pplBuilder.summary.notRange', {
            defaultMessage: '{field} not {from} – {to}',
            values: { field: name, from, to },
          })
        : i18n.translate('explore.pplBuilder.summary.range', {
            defaultMessage: '{field} {from} – {to}',
            values: { field: name, from, to },
          });
    }
    if (from) {
      return negated
        ? i18n.translate('explore.pplBuilder.summary.notAtLeast', {
            defaultMessage: '{field} not ≥ {from}',
            values: { field: name, from },
          })
        : i18n.translate('explore.pplBuilder.summary.atLeast', {
            defaultMessage: '{field} ≥ {from}',
            values: { field: name, from },
          });
    }
    return negated
      ? i18n.translate('explore.pplBuilder.summary.notBelow', {
          defaultMessage: '{field} not < {to}',
          values: { field: name, to },
        })
      : i18n.translate('explore.pplBuilder.summary.below', {
          defaultMessage: '{field} < {to}',
          values: { field: name, to },
        });
  }
  const single = values.length === 1 && (operator === 'is_one_of' || operator === 'is_not_one_of');
  const symbol = single
    ? OPERATOR_DEF_MAP[operator === 'is_one_of' ? 'is' : 'is_not'].shortLabel
    : OPERATOR_DEF_MAP[operator].shortLabel;
  return i18n.translate('explore.pplBuilder.summary.comparison', {
    defaultMessage: '{field} {operator} {values}',
    values: { field: name, operator: symbol, values: valuesText(values) },
  });
};

/** A condition as a chip: a plain equality is its field, in grey, and the value. */
const conditionChip = (
  condition: Pick<WhereFilter, 'field' | 'operator' | 'values'> & { orWith?: unknown[] },
  fieldLabel: FieldLabeler,
  durationFields: ReadonlySet<string> = new Set()
): SummaryChip => {
  const text = describeCondition(condition, fieldLabel, durationFields);
  const single =
    !condition.orWith?.length &&
    condition.operator === 'is' &&
    condition.values.length === 1 &&
    condition.values[0] !== '';
  return single
    ? {
        kind: 'filter',
        text,
        field: fieldLabel(condition.field),
        value: durationFields.has(condition.field)
          ? formatNanosAsDuration(condition.values[0])
          : condition.values[0],
      }
    : { kind: 'filter', text };
};

/** A filter as text; one that any of several conditions satisfies reads "A or B". */
export const describeFilter = (
  filter: WhereFilter,
  fieldLabel: FieldLabeler,
  durationFields?: ReadonlySet<string>
): string =>
  [filter, ...(filter.orWith ?? [])]
    .map((condition) => describeCondition(condition, fieldLabel, durationFields))
    .filter((text, index, all) => all.indexOf(text) === index)
    .reduce(
      (all, text) =>
        all
          ? i18n.translate('explore.pplBuilder.summary.either', {
              defaultMessage: '{first} or {second}',
              values: { first: all, second: text },
            })
          : text,
      ''
    );

const describeAggregation = (
  agg: Aggregation,
  fieldLabel: FieldLabeler,
  measureLabel: (alias?: string) => string | undefined
): string => {
  const curated = measureLabel(agg.alias);
  if (curated) return curated;
  const def = AGG_FN_MAP[agg.fn];
  const fn = def?.label ?? agg.fn;
  if (agg.fn === 'count' || !agg.field) return fn;
  if (agg.fn === 'percentile') {
    return i18n.translate('explore.pplBuilder.summary.percentileOf', {
      defaultMessage: 'p{percentile} of {field}',
      values: { percentile: agg.percentile ?? 95, field: fieldLabel(agg.field) },
    });
  }
  return i18n.translate('explore.pplBuilder.summary.aggregationOf', {
    defaultMessage: '{fn} of {field}',
    values: { fn, field: fieldLabel(agg.field) },
  });
};

export interface QuerySummaryInput {
  state: PPLBuilderState;
  fieldLabel: FieldLabeler;
  measureLabel: (alias?: string) => string | undefined;
  /** What the scope rows say is on, such as "Span kind: Server" and "Root only". */
  scopes: string[];
  /** The quick filters that are on, by name. */
  quickFilters?: string[];
  /** The pinned dropdowns that have a value. */
  pinned: Array<{ label: string; values: string[] }>;
  /** The column an aggregation produces, so a sort on it reads as the aggregation. */
  aggregationColumn?: (agg: Aggregation) => string | null;
  /**
   * Whether the language would write the filter into the query: one still being filled in is not
   * in it, so it is not said either. Defaults to what the PPL builder compiles.
   */
  isComplete?: (filter: WhereFilter) => boolean;
  /** A filter another control already shows, so it is not said twice. */
  isShownElsewhere: (filter: WhereFilter) => boolean;
  /** Fields holding a duration in nanoseconds, said as "1s" rather than the raw number. */
  durationFields?: ReadonlySet<string>;
  /** What the query covers with nothing narrowing it ("All spans"), and what it shows ("Spans"). */
  everything: string;
  items: string;
}

/** One condition of the folded line: a quick filter (with its bolt), a scope, or a filter. */
export interface SummaryChip {
  kind: 'quick' | 'scope' | 'filter';
  /** The whole condition as text. */
  text: string;
  /** A filter on one value is shown as its field, in grey, and the value. */
  field?: string;
  value?: string;
}

export interface QuerySummary {
  where: string;
  show: string;
  /** The conditions, as chips for the folded line; "All spans" when nothing narrows the query. */
  chips: SummaryChip[];
  metrics: string[];
  groups: string[];
  sorted: string;
}

/**
 * The query as two short lines, for the collapsed builder: what narrows the results, and what
 * they show. Everything that narrows them is said, so a collapsed builder never hides a filter.
 */
export const summarizeQuery = ({
  state,
  fieldLabel,
  measureLabel,
  scopes,
  quickFilters = [],
  pinned,
  isShownElsewhere,
  isComplete = (filter) => compileWhereFilter(filter) !== null,
  aggregationColumn,
  durationFields,
  everything,
  items,
}: QuerySummaryInput): QuerySummary => {
  const search = state.searchExpression.trim();
  const chips: SummaryChip[] = [
    ...quickFilters.map((text) => ({ kind: 'quick' as const, text })),
    ...scopes.map((text) => ({ kind: 'scope' as const, text })),
    ...(search
      ? [
          {
            kind: 'filter' as const,
            text: i18n.translate('explore.pplBuilder.summary.search', {
              defaultMessage: '“{search}”',
              values: { search },
            }),
          },
        ]
      : []),
    ...pinned.map((entry) =>
      conditionChip(
        {
          field: entry.label,
          operator: entry.values.length > 1 ? 'is_one_of' : 'is',
          values: entry.values,
        },
        (name) => name
      )
    ),
    ...state.filters
      // Only a filter the query keeps: one still being filled in (no value yet) is not in it.
      .filter(isComplete)
      .filter((filter) => !isShownElsewhere(filter))
      .map((filter) => ({
        ...conditionChip(filter, fieldLabel, durationFields),
        text: describeFilter(filter, fieldLabel, durationFields),
      })),
  ];

  const aggregations = state.aggregations.map((agg) =>
    describeAggregation(agg, fieldLabel, measureLabel)
  );
  const groups = [
    ...state.groupBy.fields.map(fieldLabel),
    ...(state.groupBy.span
      ? [
          state.groupBy.span.auto
            ? i18n.translate('explore.pplBuilder.summary.overTime', { defaultMessage: 'over time' })
            : i18n.translate('explore.pplBuilder.summary.every', {
                defaultMessage: 'every {interval}',
                values: { interval: state.groupBy.span.interval },
              }),
        ]
      : []),
  ];
  // A sort on a metric names the metric ("p95 latency"), as the line before it does.
  const sortColumnLabel = (column: string) => {
    const index = aggregationColumn
      ? state.aggregations.findIndex((agg) => aggregationColumn(agg) === column)
      : -1;
    return index >= 0 ? aggregations[index] : fieldLabel(column);
  };
  const sorted = state.sort
    ? i18n.translate('explore.pplBuilder.summary.sorted', {
        defaultMessage: 'sorted by {column}, {direction}',
        values: {
          column: sortColumnLabel(state.sort.column),
          direction: state.sort.desc
            ? i18n.translate('explore.pplBuilder.summary.descending', {
                defaultMessage: 'highest first',
              })
            : i18n.translate('explore.pplBuilder.summary.ascending', {
                defaultMessage: 'lowest first',
              }),
        },
      })
    : '';

  const metrics = aggregations.length ? aggregations.join(', ') : items;
  const by = groups.length
    ? i18n.translate('explore.pplBuilder.summary.by', {
        defaultMessage: 'by {groups}',
        values: { groups: groups.join(', ') },
      })
    : '';
  return {
    where: chips.length ? join(chips.map((chip) => chip.text)) : everything,
    show: [`${metrics}${by ? ` ${by}` : ''}`, sorted].filter(Boolean).join(', '),
    chips,
    metrics: aggregations,
    groups,
    sorted,
  };
};
