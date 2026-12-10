/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { AxisRole, VisColumn, VisFieldType } from '../types';
import { getColors } from '../theme/default_colors';
import { defaultSunburstChartStyles } from './sunburst_vis_config';
import { createSunburstSpec } from './to_expression';

const mappings = {
  [AxisRole.HIERARCHY]: [
    {
      id: 1,
      name: 'region',
      column: 'region',
      schema: VisFieldType.Categorical,
    },
    {
      id: 2,
      name: 'service',
      column: 'service',
      schema: VisFieldType.Categorical,
    },
  ] as VisColumn[],
  [AxisRole.Value]: {
    id: 3,
    name: 'requests',
    column: 'requests',
    schema: VisFieldType.Numerical,
  },
};

describe('createSunburstSpec', () => {
  it('creates an ECharts sunburst series', () => {
    const spec = createSunburstSpec(
      [
        { region: 'us', service: 'api', requests: 10 },
        { region: 'us', service: 'web', requests: 5 },
      ],
      defaultSunburstChartStyles,
      mappings
    );

    expect(spec).toMatchObject({
      legend: { show: false },
      series: [
        {
          type: 'sunburst',
          data: [
            {
              name: 'us',
              value: 15,
              itemStyle: { color: getColors().categories[0] },
              children: [
                { name: 'api', value: 10, itemStyle: { color: getColors().categories[1] } },
                { name: 'web', value: 5, itemStyle: { color: getColors().categories[2] } },
              ],
            },
          ],
        },
      ],
    });
  });

  it('adds a decal pattern when enabled', () => {
    const spec = createSunburstSpec(
      [{ region: 'us', service: 'api', requests: 10 }],
      {
        ...defaultSunburstChartStyles,
        exclusive: {
          ...defaultSunburstChartStyles.exclusive,
          showDecal: true,
          showLabels: false,
        },
      },
      mappings
    );

    expect(spec.series).toEqual([
      expect.objectContaining({
        type: 'sunburst',
        itemStyle: {
          decal: expect.objectContaining({
            symbol: 'rect',
            rotation: Math.PI / 4,
          }),
        },
        label: expect.objectContaining({
          show: false,
          width: 100,
          overflow: 'truncate',
          ellipsis: '…',
        }),
      }),
    ]);
  });

  it('does not set a string decal value when patterns are disabled', () => {
    const spec = createSunburstSpec(
      [{ region: 'us', service: 'api', requests: 10 }],
      defaultSunburstChartStyles,
      mappings
    );

    expect(spec.series).toEqual([
      expect.not.objectContaining({
        itemStyle: expect.anything(),
      }),
    ]);
  });
});
