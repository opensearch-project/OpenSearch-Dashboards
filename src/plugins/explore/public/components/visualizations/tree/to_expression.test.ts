/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { AxisRole, VisColumn, VisFieldType } from '../types';
import { defaultTreeChartStyles } from './tree_vis_config';

import { createTreeSpec } from './to_expression';

const hierarchyColumns: VisColumn[] = [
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
];

const mappings = {
  [AxisRole.HIERARCHY]: hierarchyColumns,
  [AxisRole.Value]: {
    id: 3,
    name: 'requests',
    column: 'requests',
    schema: VisFieldType.Numerical,
  },
};

describe('createTreeSpec', () => {
  it('creates an ECharts tree series', () => {
    const spec = createTreeSpec(
      [
        { region: 'us', service: 'api', requests: 10 },
        { region: 'us', service: 'web', requests: 5 },
      ],
      defaultTreeChartStyles,
      mappings
    );

    expect(spec).toMatchObject({
      legend: { show: false },
      series: [
        {
          type: 'tree',
          data: [
            {
              name: 'root',
              value: 15,
              children: [{ name: 'us', value: 15 }],
            },
          ],
        },
      ],
    });
  });

  it('uses the selected layout and label visibility', () => {
    const spec = createTreeSpec(
      [{ region: 'us', service: 'api', requests: 10 }],
      {
        ...defaultTreeChartStyles,
        exclusive: {
          ...defaultTreeChartStyles.exclusive,
          layout: 'radial',
          showLabels: false,
        },
      },
      mappings
    );

    expect(spec.series).toEqual([
      expect.objectContaining({
        type: 'tree',
        layout: 'radial',
        label: expect.objectContaining({ show: false }),
        leaves: {
          label: expect.objectContaining({ show: false }),
        },
      }),
    ]);
  });

  it('keys the series id on layout so switching layout recreates the chart view', () => {
    const data = [{ region: 'us', service: 'api', requests: 10 }];
    const withLayout = (layout: 'orthogonal' | 'radial') =>
      createTreeSpec(
        data,
        {
          ...defaultTreeChartStyles,
          exclusive: { ...defaultTreeChartStyles.exclusive, layout },
        },
        mappings
      );

    const orthogonal = (withLayout('orthogonal').series as any[])[0];
    const radial = (withLayout('radial').series as any[])[0];

    expect(orthogonal.id).toBe('tree-orthogonal');
    expect(radial.id).toBe('tree-radial');
  });

  it('pins label position only in orthogonal layout', () => {
    const data = [{ region: 'us', service: 'api', requests: 10 }];

    const orthogonal = (createTreeSpec(data, defaultTreeChartStyles, mappings).series as any[])[0];
    expect(orthogonal.label).toMatchObject({ position: 'left', align: 'right' });
    expect(orthogonal.leaves.label).toMatchObject({ position: 'right', align: 'left' });

    const radial = (
      createTreeSpec(
        data,
        {
          ...defaultTreeChartStyles,
          exclusive: { ...defaultTreeChartStyles.exclusive, layout: 'radial' },
        },
        mappings
      ).series as any[]
    )[0];
    expect(radial.label.position).toBeUndefined();
    expect(radial.leaves.label.position).toBeUndefined();
  });

  it('hides the synthetic root label in both layouts', () => {
    (['orthogonal', 'radial'] as const).forEach((layout) => {
      const spec = createTreeSpec(
        [{ region: 'us', service: 'api', requests: 10 }],
        { ...defaultTreeChartStyles, exclusive: { ...defaultTreeChartStyles.exclusive, layout } },
        mappings
      );
      const rootNode = (spec.series as any[])[0].data[0];
      expect(rootNode.name).toBe('root');
      expect(rootNode.label).toEqual({ show: false });
      expect(rootNode.emphasis).toEqual({ label: { show: false } });
    });
  });

  it('truncates long labels', () => {
    const series = (
      createTreeSpec(
        [{ region: 'us', service: 'api', requests: 1 }],
        defaultTreeChartStyles,
        mappings
      ).series as any[]
    )[0];
    expect(series.label).toMatchObject({ width: 120, overflow: 'truncate', ellipsis: '…' });
    expect(series.leaves.label).toMatchObject({ width: 120, overflow: 'truncate', ellipsis: '…' });
  });

  it('in radial layout, hides inner-node labels until hover', () => {
    const spec = createTreeSpec(
      [
        { region: 'a', service: 'a1', requests: 1 },
        { region: 'b', service: 'b1', requests: 1 },
      ],
      {
        ...defaultTreeChartStyles,
        exclusive: { ...defaultTreeChartStyles.exclusive, layout: 'radial' },
      },
      mappings
    );
    const [a, b] = (spec.series as any[])[0].data[0].children;

    expect(a.label).toEqual({ show: false });
    expect(b.label).toEqual({ show: false });
    expect(a.emphasis).toEqual({ label: { show: true } });
    // leaves keep the series-level label
    expect(a.children[0].label).toBeUndefined();
  });

  it('keeps inner-node labels visible in orthogonal layout', () => {
    const spec = createTreeSpec(
      [{ region: 'a', service: 'a1', requests: 1 }],
      defaultTreeChartStyles,
      mappings
    );
    const [a] = (spec.series as any[])[0].data[0].children;
    expect(a.label).toBeUndefined();
  });
});
