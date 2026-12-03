/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { WhereFilter } from './types';
import { compileWhereFilter } from './build_ppl';

const quote = (name: string) => `\`${name.replace(/`/g, '')}\``;

/** A `like` pattern for text anywhere in a value: quotes, backslashes and wildcards are literal. */
const containsPattern = (term: string) => `'%${term.replace(/[\\'%_]/g, (char) => `\\${char}`)}%'`;

export const VALUES_LIMIT = 200;

/**
 * The query behind a value picker: the most common values of `field`, narrowed to those holding
 * `searchTerm`, and to rows that satisfy `scope` (the other filters already chosen, so the span
 * names offered are the chosen service's rather than the whole index's).
 */
export const buildValuesQuery = (
  table: string,
  field: string,
  { searchTerm, scope = [] }: { searchTerm?: string; scope?: WhereFilter[] } = {}
): string => {
  const wheres = scope
    .map((filter) => compileWhereFilter(filter))
    .filter((predicate): predicate is string => !!predicate)
    .map((predicate) => ` | where ${/ (AND|OR) /i.test(predicate) ? `(${predicate})` : predicate}`);
  const term = searchTerm?.trim();
  if (term) wheres.push(` | where like(${quote(field)}, ${containsPattern(term)})`);
  // An alias keeps the column name simple: a dotted field name can come back nested.
  return (
    `source = ${quote(table)}${wheres.join('')} | where ISNOTNULL(${quote(field)})` +
    ` | eval v = ${quote(field)} | stats count() as c by v | sort - c | head ${VALUES_LIMIT}`
  );
};
