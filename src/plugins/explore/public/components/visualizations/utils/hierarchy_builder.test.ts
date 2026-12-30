/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { VisColumn, VisFieldType } from '../types';
import { buildHierarchy } from './hierarchy_builder';

const regionColumn: VisColumn = {
  id: 1,
  name: 'region',
  column: 'region',
  schema: VisFieldType.Categorical,
};

const serviceColumn: VisColumn = {
  id: 2,
  name: 'service',
  column: 'service',
  schema: VisFieldType.Categorical,
};

const valueColumn: VisColumn = {
  id: 3,
  name: 'requests',
  column: 'requests',
  schema: VisFieldType.Numerical,
};

describe('buildHierarchy', () => {
  it('builds nested nodes and rolls values up to parents', () => {
    expect(
      buildHierarchy(
        [
          { region: 'us', service: 'api', requests: 10 },
          { region: 'us', service: 'api', requests: 5 },
          { region: 'us', service: 'web', requests: 3 },
          { region: 'eu', service: 'api', requests: 2 },
        ],
        [regionColumn, serviceColumn],
        valueColumn
      )
    ).toEqual({
      name: 'root',
      value: 20,
      children: [
        {
          name: 'us',
          value: 18,
          children: [
            { name: 'api', value: 15 },
            { name: 'web', value: 3 },
          ],
        },
        {
          name: 'eu',
          value: 2,
          children: [{ name: 'api', value: 2 }],
        },
      ],
    });
  });

  it('keeps equal labels separate when they have different parents', () => {
    expect(
      buildHierarchy(
        [
          { region: 'us', service: 'api', requests: 1 },
          { region: 'eu', service: 'api', requests: 2 },
        ],
        [regionColumn, serviceColumn],
        valueColumn
      ).children
    ).toEqual([
      { name: 'us', value: 1, children: [{ name: 'api', value: 1 }] },
      { name: 'eu', value: 2, children: [{ name: 'api', value: 2 }] },
    ]);
  });

  it('normalizes empty values and ignores non-numeric measures', () => {
    expect(
      buildHierarchy(
        [
          { region: null, service: '', requests: '4' },
          { region: 'us', service: 'api', requests: 'invalid' },
        ],
        [regionColumn, serviceColumn],
        valueColumn
      )
    ).toEqual({
      name: 'root',
      value: 4,
      children: [
        {
          name: '(empty)',
          value: 4,
          children: [{ name: '(empty)', value: 4 }],
        },
      ],
    });
  });
});
