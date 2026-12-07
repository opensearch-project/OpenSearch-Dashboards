/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { i18n } from '@osd/i18n';
import { AGG_FN_MAP } from './operations';
import { OPERATOR_DEF_MAP } from './where_operators';
import { formatNanosAsDuration } from './duration_units';
import { Aggregation, PPLBuilderState, WhereFilter } from './types';

/** The field's plain name, as the builder's chips show it. */
type FieldLabeler = (field: string) => string;

const join = (parts: string[]) => parts.filter(Boolean).join(' · ');

const valuesText = (values: string[]) => {
  const shown = values.slice(0, 3).map((value) => (value === '' ? '""' : value));
  return `${shown.join(', ')}${values.length > 3 ? ` +${values.length - 3}` : ''}`;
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
    return `${name} ${OPERATOR_DEF_MAP[operator].shortLabel}`.trim();
  }
  if (operator === 'is_between' || operator === 'is_not_between') {
    const [from = '', to = ''] = values;
    const range = from && to ? `${from} – ${to}` : from ? `≥ ${from}` : `< ${to}`;
    return `${name} ${operator === 'is_not_between' ? 'not ' : ''}${range}`;
  }
  const single = values.length === 1 && (operator === 'is_one_of' || operator === 'is_not_one_of');
  const symbol = single
    ? OPERATOR_DEF_MAP[operator === 'is_one_of' ? 'is' : 'is_not'].shortLabel
    : OPERATOR_DEF_MAP[operator].shortLabel;
  return `${name} ${symbol} ${valuesText(values)}`;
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
    .join(' or ');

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
  return `${fn} of ${fieldLabel(agg.field)}`;
};

export interface QuerySummaryInput {
  state: PPLBuilderState;
  fieldLabel: FieldLabeler;
  measureLabel: (alias?: string) => string | undefined;
  /** What the scope rows say is on, such as "Span kind: Server" and "Root spans only". */
  scopes: string[];
  /** The pinned dropdowns that have a value. */
  pinned: Array<{ label: string; values: string[] }>;
  /** A filter another control already shows, so it is not said twice. */
  isShownElsewhere: (filter: WhereFilter) => boolean;
  /** Fields holding a duration in nanoseconds, said as "1s" rather than the raw number. */
  durationFields?: ReadonlySet<string>;
  /** What the query covers with nothing narrowing it ("All spans"), and what it shows ("Spans"). */
  everything: string;
  items: string;
}

export interface QuerySummary {
  where: string;
  show: string;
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
  pinned,
  isShownElsewhere,
  durationFields,
  everything,
  items,
}: QuerySummaryInput): QuerySummary => {
  const search = state.searchExpression.trim();
  const conditions = [
    ...scopes,
    ...(search ? [`“${search}”`] : []),
    ...pinned.map((entry) =>
      describeCondition(
        {
          field: entry.label,
          operator: entry.values.length > 1 ? 'is_one_of' : 'is',
          values: entry.values,
        },
        (name) => name
      )
    ),
    ...state.filters
      .filter((filter) => !isShownElsewhere(filter))
      .map((filter) => describeFilter(filter, fieldLabel, durationFields)),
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
  const sorted = state.sort
    ? i18n.translate('explore.pplBuilder.summary.sorted', {
        defaultMessage: 'sorted by {column}, {direction}',
        values: {
          column: fieldLabel(state.sort.column),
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
    where: conditions.length ? join(conditions) : everything,
    show: [`${metrics}${by ? ` ${by}` : ''}`, sorted].filter(Boolean).join(', '),
  };
};
