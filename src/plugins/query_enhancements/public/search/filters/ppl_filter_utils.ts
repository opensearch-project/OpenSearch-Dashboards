/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { Filter, insertPPLWhereCommand } from '../../../../data/common';
import { FilterUtils } from './filter_utils';

export class PPLFilterUtils extends FilterUtils {
  /**
   * Inserts a WHERE command into a PPL query string after the first top-level command, or, for a
   * multisearch or union query, into each of its datasets (see `insertPPLWhereCommand`). Pipes in
   * string literals, identifiers and subsearches are not command boundaries.
   *
   * @param query - The original PPL query string
   * @param whereCommand - The where command string to insert
   * @param skipTarget - Returns true for a dataset that must stay unfiltered
   * @returns A new PPL query string with the WHERE command inserted
   */
  public static insertWhereCommand(
    query: string,
    whereCommand: string,
    skipTarget?: (target: string) => boolean
  ): string {
    return insertPPLWhereCommand(query, whereCommand, skipTarget);
  }

  private static addFilterToQuery(query: string, filter: Filter): string {
    const predicate = PPLFilterUtils.toPredicate(filter);
    if (!predicate) return query;

    const whereCommand = 'WHERE ' + predicate;
    const negatedPredicate = PPLFilterUtils.toPredicate({
      ...filter,
      meta: { ...filter.meta, negate: !filter.meta.negate },
    });
    const commands = query.split('|').map((cmd) => cmd.trim());
    let filterExists = false;

    for (let i = 0; i < commands.length; i++) {
      const match = commands[i].match(/^where\s+(.*)$/is);
      if (match) {
        const existingPredicate = match[1];
        if (existingPredicate === predicate) {
          filterExists = true;
          break;
        }
        if (existingPredicate === negatedPredicate) {
          filterExists = true;
          commands[i] = whereCommand;
          break;
        }
      }
    }

    if (!filterExists) {
      commands.splice(1, 0, whereCommand);
    }

    return commands.join(' | ').trim();
  }

  /**
   * Inserts filters into a query string by converting them to PPL predicates
   * and adding WHERE clauses after the first command. If a matching filter
   * already exists, it won't be added again. If a negated version exists, it
   * will be replaced.
   *
   * @param query - The query string
   * @param filter - The Filter objects to insert into the query
   * @returns A new query string with the filters applied as WHERE clauses
   */
  public static addFiltersToQuery(query: string, filters: Filter[]): string {
    return filters.reduce(PPLFilterUtils.addFilterToQuery, query);
  }
}
