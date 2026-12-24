/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { EChartsOption, SunburstSeriesOption } from 'echarts';
import { AxisRole, VisColumn } from '../types';
import { createBaseConfig, PipelineFn, pipe } from '../utils/echarts_spec';
import { hierarchyTooltipFormatter } from '../utils/tooltip';
import { buildHierarchy, HierarchyNode } from '../utils/hierarchy_builder';
import { getColors } from '../theme/default_colors';
import { SunburstChartStyle } from './sunburst_vis_config';

interface SunburstAxisColumnMappings {
  [AxisRole.HIERARCHY]: VisColumn[];
  [AxisRole.Value]: VisColumn;
}

interface ColorizedHierarchyNode extends HierarchyNode {
  itemStyle: {
    color: string;
  };
  children?: ColorizedHierarchyNode[];
}

const colorizeHierarchy = (
  node: HierarchyNode,
  palette: string[],
  colorIndex: number
): ColorizedHierarchyNode => ({
  name: node.name,
  value: node.value,
  itemStyle: {
    color: palette[colorIndex % palette.length],
  },
  ...(node.children
    ? {
        children: node.children.map((child) => colorizeHierarchy(child, palette, colorIndex)),
      }
    : {}),
});

const LEVEL_OPACITY_STEP = 0.15;
const MIN_LEVEL_OPACITY = 0.1;

// levels[0] is the ECharts virtual root; lower the opacity by a fixed step per depth
const createSunburstLevels = (levelCount: number): SunburstSeriesOption['levels'] => [
  {},
  ...Array.from({ length: levelCount }, (_, i) => ({
    itemStyle: {
      opacity: Math.max(1 - LEVEL_OPACITY_STEP * i, MIN_LEVEL_OPACITY),
    },
  })),
];

export const createSunburstSeries = (
  root: HierarchyNode,
  styles: SunburstChartStyle,
  levelCount: number
): SunburstSeriesOption => {
  const palette = getColors().categories;

  return {
    type: 'sunburst',
    // Render the first hierarchy level as the innermost ring instead of a synthetic "root" disc.
    data: (root.children ?? []).map((child, index) => colorizeHierarchy(child, palette, index)),
    radius: ['8%', '90%'],
    // levels[0] is the ECharts virtual root; lower the opacity per depth so levels stay distinguishable.
    levels: createSunburstLevels(levelCount),
    sort: 'desc',
    nodeClick: 'rootToNode',
    ...(styles.exclusive.showDecal
      ? {
          itemStyle: {
            decal: {
              symbol: 'rect',
              symbolSize: 1,
              rotation: Math.PI / 4,
              dashArrayX: [1, 0],
              dashArrayY: [2, 2],
              color: 'rgba(0, 0, 0, 0.2)',
            },
          },
        }
      : {}),
    label: {
      show: styles.exclusive.showLabels,
      rotate: 'radial',
      // Hide labels on slices too thin to fit text; the tooltip still shows the full name.
      minAngle: 6,
      width: 100,
      overflow: 'truncate',
      ellipsis: '…',
    },
    emphasis: {
      focus: 'ancestor',
    },
  };
};

const createSunburstSeriesStep =
  (axisColumnMappings: SunburstAxisColumnMappings): PipelineFn<SunburstChartStyle> =>
  (state) => {
    // Sunburst sizes slices by value, so non-positive values cannot be rendered correctly.
    const valueColumn = axisColumnMappings[AxisRole.Value].column;
    const positiveRows = state.data.filter((row) => Number(row[valueColumn]) > 0);
    const root = buildHierarchy(
      positiveRows,
      axisColumnMappings[AxisRole.HIERARCHY],
      axisColumnMappings[AxisRole.Value]
    );
    return {
      ...state,
      series: [
        createSunburstSeries(root, state.styles, axisColumnMappings[AxisRole.HIERARCHY].length),
      ],
    };
  };

const assembleSunburstSpec: PipelineFn<SunburstChartStyle> = (state) => ({
  ...state,
  spec: {
    ...state.baseConfig,
    series: state.series,
  },
});

export const createSunburstSpec = (
  data: Array<Record<string, unknown>>,
  styles: SunburstChartStyle,
  axisColumnMappings: SunburstAxisColumnMappings
): EChartsOption => {
  const result = pipe<SunburstChartStyle>(
    createBaseConfig({
      addTrigger: false,
      legend: { show: false },
      tooltipFormatter: hierarchyTooltipFormatter(axisColumnMappings[AxisRole.Value].name),
    }),
    createSunburstSeriesStep(axisColumnMappings),
    assembleSunburstSpec
  )({
    data,
    styles,
    axisColumnMappings,
  });

  return result.spec ?? {};
};
