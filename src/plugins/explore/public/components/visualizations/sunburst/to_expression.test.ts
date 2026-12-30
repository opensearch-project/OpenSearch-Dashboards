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
                { name: 'api', value: 10, itemStyle: { color: getColors().categories[0] } },
                { name: 'web', value: 5, itemStyle: { color: getColors().categories[0] } },
              ],
            },
          ],
        },
      ],
    });
  });

  it('colors the first ring only and lets children inherit the parent color', () => {
    const spec = createSunburstSpec(
      [
        { region: 'x', service: 'p', requests: 1 },
        { region: 'x', service: 'q', requests: 1 },
        { region: 'y', service: 'p', requests: 1 },
        { region: 'z', service: 'p', requests: 1 },
      ],
      defaultSunburstChartStyles,
      mappings
    );

    const palette = getColors().categories;
    const data = (
      spec.series as Array<{
        data: Array<{
          itemStyle: { color: string };
          children: Array<{ itemStyle: { color: string } }>;
        }>;
      }>
    )[0].data;
    const ringColors = data.map((node) => node.itemStyle.color);

    expect(ringColors).toEqual([palette[0], palette[1], palette[2]]);
    expect(new Set(ringColors).size).toBe(3);
    data.forEach((node) => {
      node.children.forEach((child) => expect(child.itemStyle.color).toBe(node.itemStyle.color));
    });
  });

  it('hides labels on thin slices', () => {
    const spec = createSunburstSpec(
      [{ region: 'us', service: 'api', requests: 10 }],
      defaultSunburstChartStyles,
      mappings
    );

    expect(spec).toMatchObject({ series: [{ label: { minAngle: 6 } }] });
  });

  describe('level opacity', () => {
    const getLevelOpacities = (levelCount: number) => {
      const hierarchy = Array.from({ length: levelCount }, (_, i) => ({
        id: i + 10,
        name: `level_${i}`,
        column: `level_${i}`,
        schema: VisFieldType.Categorical,
      })) as VisColumn[];
      const row: Record<string, unknown> = { requests: 1 };
      hierarchy.forEach((column, i) => {
        row[column.column] = `value_${i}`;
      });
      const spec = createSunburstSpec([row], defaultSunburstChartStyles, {
        ...mappings,
        [AxisRole.HIERARCHY]: hierarchy,
      });

      const levels = (
        spec.series as Array<{
          levels: Array<{ itemStyle?: { opacity: number } }>;
        }>
      )[0].levels;
      expect(levels).toHaveLength(levelCount + 1);
      expect(levels[0]).toEqual({});
      return levels.slice(1).map((level) => level.itemStyle?.opacity);
    };

    it('lowers level opacity by a fixed step', () => {
      [1, 0.85, 0.7, 0.55, 0.4].forEach((expected, i) => {
        expect(getLevelOpacities(5)[i]).toBeCloseTo(expected);
      });
    });

    it('keeps the outer ring readable for shallow hierarchies', () => {
      [1, 0.85].forEach((expected, i) => {
        expect(getLevelOpacities(2)[i]).toBeCloseTo(expected);
      });
    });

    it('clamps level opacity at 0.1 for deep hierarchies', () => {
      const opacities = getLevelOpacities(8);
      expect(opacities[6]).toBeCloseTo(0.1);
      expect(opacities[7]).toBeCloseTo(0.1);
    });
  });

  it('skips rows whose value is zero or negative', () => {
    const spec = createSunburstSpec(
      [
        { region: 'x', service: 'p', requests: 10 },
        { region: 'x', service: 'q', requests: -4 },
        { region: 'x', service: 'r', requests: 0 },
        { region: 'y', service: 'p', requests: -1 },
      ],
      defaultSunburstChartStyles,
      mappings
    );

    const data = (spec.series as Array<{ data: unknown[] }>)[0].data;
    expect(data).toHaveLength(1);
    expect(data[0]).toMatchObject({
      name: 'x',
      value: 10,
      children: [{ name: 'p', value: 10 }],
    });
    expect((data[0] as { children: unknown[] }).children).toHaveLength(1);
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
