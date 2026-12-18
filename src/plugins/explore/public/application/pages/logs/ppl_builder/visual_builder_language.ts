/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { createContext, useContext } from 'react';
import type { SourceTypeVisualBuilder } from '../../../../services/source_type_registry';
import { getSourceTypeRegistry } from '../../../../services/source_type_registry';
import { aggregationColumnName, buildPPL, compileWhereFilter } from './build_ppl';
import { parsePPL } from './parse_ppl';
import { AGG_FUNCTIONS, AggDef, SCALAR_FN_CATEGORIES } from './operations';
import { OPERATOR_DEFS, OperatorDef, operatorsForFieldType } from './where_operators';
import { AggFn, WhereOperator } from './types';

/** The builder's PPL translation: what the builder uses unless a source brings its own. */
export const pplVisualBuilder: SourceTypeVisualBuilder = {
  build: buildPPL,
  parse: parsePPL,
  aggregationColumn: aggregationColumnName,
  filterText: (filter, getFieldType) => {
    const predicate = compileWhereFilter(filter, getFieldType);
    return predicate ? `where ${predicate}` : null;
  },
  filtersText: (filters, getFieldType) => {
    const predicates = filters
      .map((filter) => compileWhereFilter(filter, getFieldType))
      .filter((predicate): predicate is string => !!predicate);
    return predicates.length > 0 ? predicates.join(' AND ') : null;
  },
  functions: SCALAR_FN_CATEGORIES,
  timeBucketText: (field, interval) => `span(${field}, ${interval})`,
};

/**
 * The visual builder translation for a language on a dataset, or undefined when the builder isn't
 * offered for it (the editor is code-only).
 */
export const resolveVisualBuilder = (
  languageId?: string,
  dataset?: { type?: string }
): SourceTypeVisualBuilder | undefined => {
  const registry = getSourceTypeRegistry();
  if (!registry.supportsVisualBuilder(languageId, dataset)) return undefined;
  return registry.getVisualBuilder(languageId, dataset) ?? pplVisualBuilder;
};

/** The translation the builder's controls read their options from. PPL outside a builder. */
export const VisualBuilderContext = createContext<SourceTypeVisualBuilder>(pplVisualBuilder);

export const useVisualBuilder = (): SourceTypeVisualBuilder => useContext(VisualBuilderContext);

/** The aggregations a translation offers, in Explore's menu order. */
export const aggregationsFor = (language: SourceTypeVisualBuilder): AggDef[] =>
  language.aggregations
    ? AGG_FUNCTIONS.filter((def) => language.aggregations?.includes(def.id))
    : AGG_FUNCTIONS;

/**
 * The filter operators a translation offers, in Explore's menu order. An opt-in operator
 * (`matches`) only when the translation lists it.
 */
export const filterOperatorsFor = (language: SourceTypeVisualBuilder): OperatorDef[] =>
  language.filterOperators
    ? OPERATOR_DEFS.filter((def) => language.filterOperators?.includes(def.value))
    : OPERATOR_DEFS.filter((def) => !def.optIn);

/** The aggregation a new metric starts as: `count` when the translation offers it, else its first. */
export const defaultAggregationFor = (language: SourceTypeVisualBuilder): AggFn => {
  const offered = aggregationsFor(language);
  return offered.some((def) => def.id === 'count') ? 'count' : (offered[0]?.id ?? 'count');
};

/**
 * The operator a new filter (or one whose field changed) starts with: `is` when the translation
 * offers it for the field's type, else the first it offers.
 */
export const defaultFilterOperatorFor = (
  language: SourceTypeVisualBuilder,
  fieldType?: string
): WhereOperator => {
  const offered = operatorsForFieldType(fieldType, filterOperatorsFor(language));
  return offered.some((def) => def.value === 'is') ? 'is' : (offered[0]?.value ?? 'is');
};
