/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { buildValuesQuery } from './values_query';

describe('buildValuesQuery', () => {
  it('counts the values of a field, most common first', () => {
    expect(buildValuesQuery('spans-*', 'name')).toBe(
      'source = `spans-*` | where ISNOTNULL(`name`) | eval v = `name` | stats count() as c by v | sort - c | head 200'
    );
  });

  it('narrows to values holding the typed text, taking its wildcards and quotes literally', () => {
    expect(buildValuesQuery('t', 'name', { searchTerm: "50%_o'x" })).toContain(
      "| where like(`name`, '%50\\%\\_o\\'x%')"
    );
  });

  it("scopes to the other filters, such as the chosen service's span names", () => {
    const query = buildValuesQuery('t', 'name', {
      scope: [
        { id: 'a', field: 'service', operator: 'is', values: ['checkout'] },
        { id: 'b', field: 'status.code', operator: 'is_one_of', values: ['1', '2'] },
      ],
    });
    expect(query).toContain("| where `service` = 'checkout'");
    expect(query).toContain('| where (`status.code` = 1 OR `status.code` = 2)');
    expect(query.indexOf('checkout')).toBeLessThan(query.indexOf('ISNOTNULL'));
  });

  it('leaves out a filter that is not complete', () => {
    const query = buildValuesQuery('t', 'name', {
      scope: [{ id: 'a', field: '', operator: 'is', values: ['x'] }],
    });
    expect(query).not.toContain('| where ``');
  });
});
