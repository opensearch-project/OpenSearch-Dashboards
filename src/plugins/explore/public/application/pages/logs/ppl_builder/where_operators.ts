/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { i18n } from '@osd/i18n';
import { WhereOperator, indexBy } from './types';

export type OperatorArity = 'none' | 'one' | 'many' | 'range';

export interface OperatorDef {
  value: WhereOperator;
  label: string;
  shortLabel: string;
  arity: OperatorArity;
  fieldTypes?: string[];
  /** Offered only by a language that lists it in `filterOperators`, not by default. */
  optIn?: boolean;
}

const LIST_FIELD_TYPES = ['string', 'number', 'date', 'ip', 'geo_point', 'geo_shape'];
const RANGE_FIELD_TYPES = ['number', 'date', 'ip'];

export const OPERATOR_DEFS: OperatorDef[] = [
  {
    value: 'is',
    label: i18n.translate('explore.pplBuilder.filterOperator.is', { defaultMessage: 'is' }),
    shortLabel: '=',
    arity: 'one',
  },
  {
    value: 'is_not',
    label: i18n.translate('explore.pplBuilder.filterOperator.isNot', { defaultMessage: 'is not' }),
    shortLabel: '≠',
    arity: 'one',
  },
  {
    value: 'is_one_of',
    label: i18n.translate('explore.pplBuilder.filterOperator.isOneOf', {
      defaultMessage: 'is one of',
    }),
    shortLabel: i18n.translate('explore.pplBuilder.filterOperator.short.in', {
      defaultMessage: 'in',
    }),
    arity: 'many',
    fieldTypes: LIST_FIELD_TYPES,
  },
  {
    value: 'is_not_one_of',
    label: i18n.translate('explore.pplBuilder.filterOperator.isNotOneOf', {
      defaultMessage: 'is not one of',
    }),
    shortLabel: i18n.translate('explore.pplBuilder.filterOperator.short.notIn', {
      defaultMessage: 'not in',
    }),
    arity: 'many',
    fieldTypes: LIST_FIELD_TYPES,
  },
  {
    value: 'is_between',
    label: i18n.translate('explore.pplBuilder.filterOperator.isBetween', {
      defaultMessage: 'is between',
    }),
    shortLabel: i18n.translate('explore.pplBuilder.filterOperator.short.between', {
      defaultMessage: 'between',
    }),
    arity: 'range',
    fieldTypes: RANGE_FIELD_TYPES,
  },
  {
    value: 'is_not_between',
    label: i18n.translate('explore.pplBuilder.filterOperator.isNotBetween', {
      defaultMessage: 'is not between',
    }),
    shortLabel: i18n.translate('explore.pplBuilder.filterOperator.short.notBetween', {
      defaultMessage: 'not between',
    }),
    arity: 'range',
    fieldTypes: RANGE_FIELD_TYPES,
  },
  {
    value: 'exists',
    label: i18n.translate('explore.pplBuilder.filterOperator.exists', { defaultMessage: 'exists' }),
    shortLabel: i18n.translate('explore.pplBuilder.filterOperator.short.exists', {
      defaultMessage: 'exists',
    }),
    arity: 'none',
  },
  {
    value: 'not_exists',
    label: i18n.translate('explore.pplBuilder.filterOperator.notExists', {
      defaultMessage: 'does not exist',
    }),
    shortLabel: i18n.translate('explore.pplBuilder.filterOperator.short.notExists', {
      defaultMessage: 'not exists',
    }),
    arity: 'none',
  },
  {
    value: 'matches',
    label: i18n.translate('explore.pplBuilder.filterOperator.matches', {
      defaultMessage: 'matches',
    }),
    shortLabel: i18n.translate('explore.pplBuilder.filterOperator.short.matches', {
      defaultMessage: 'matches',
    }),
    arity: 'one',
    fieldTypes: ['string'],
    optIn: true,
  },
];

export const OPERATOR_DEF_MAP: Record<WhereOperator, OperatorDef> = indexBy(
  OPERATOR_DEFS,
  (def) => def.value
);

export const operatorArity = (operator: WhereOperator): OperatorArity =>
  OPERATOR_DEF_MAP[operator].arity;

/**
 * The operators a field of this type can use. A field of unknown type (a source's `getFields` can
 * leave it unset) takes any value, so it gets every operator.
 */
export function operatorsForFieldType(
  fieldType?: string,
  defs: OperatorDef[] = OPERATOR_DEFS.filter((def) => !def.optIn)
): OperatorDef[] {
  if (!fieldType) return defs;
  return defs.filter((def) => !def.fieldTypes || def.fieldTypes.includes(fieldType));
}
