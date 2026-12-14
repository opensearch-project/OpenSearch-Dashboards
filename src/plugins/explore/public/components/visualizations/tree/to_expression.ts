/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { EChartsOption, TreeSeriesOption } from 'echarts';
import { AxisRole, VisColumn } from '../types';
import { createBaseConfig, PipelineFn, pipe } from '../utils/echarts_spec';
import { hierarchyTooltipFormatter } from '../utils/tooltip';
import { buildHierarchy, HierarchyNode } from '../utils/hierarchy_builder';
import { TreeChartStyle } from './tree_vis_config';

interface TreeAxisColumnMappings {
  [AxisRole.HIERARCHY]: VisColumn[];
  [AxisRole.Value]: VisColumn;
}

type TreeNodeOption = NonNullable<TreeSeriesOption['data']>[number];

const TREE_LABEL_TRUNCATE = {
  width: 120,
  overflow: 'truncate' as const,
  ellipsis: '…',
};

interface DecorateOptions {
  isRadial: boolean;
  showLabels: boolean;
}

const decorateTreeNode = (
  node: HierarchyNode,
  options: DecorateOptions,
  isRoot: boolean
): TreeNodeOption => {
  const isLeaf = !node.children?.length;
  const children = node.children?.map((child) => decorateTreeNode(child, options, false));

  let nodeStyle: Pick<TreeNodeOption, 'label' | 'emphasis'> = {};
  if (isRoot) {
    // The synthetic root carries no meaning on the chart; its value is still in the tooltip.
    nodeStyle = { label: { show: false }, emphasis: { label: { show: false } } };
  } else if (options.isRadial && !isLeaf) {
    // ECharts points expanded inner-node labels toward the center, where they will be overlapped.
    // Hide them until hover.
    nodeStyle = {
      label: { show: false },
      emphasis: { label: { show: options.showLabels } },
    };
  }

  return {
    name: node.name,
    value: node.value,
    ...(children ? { children } : {}),
    ...nodeStyle,
  };
};

export const createTreeSeries = (root: HierarchyNode, styles: TreeChartStyle): TreeSeriesOption => {
  const { layout, showLabels } = styles.exclusive;
  const isRadial = layout === 'radial';
  const data = decorateTreeNode(root, { isRadial, showLabels }, true);

  return {
    type: 'tree',
    // ECharts reuses the chart view per series id, and its radial branch sets a label
    // rotation that the orthogonal branch never resets. Keying the id on layout forces
    // a fresh view when the layout changes.
    id: `tree-${layout}`,
    data: [data],
    layout,
    orient: 'LR',
    roam: true,
    expandAndCollapse: true,
    // Expand only the first two hierarchy levels; deeper nodes can be expanded on click.
    initialTreeDepth: 2,
    symbol: 'emptyCircle',
    symbolSize: 7,
    // In radial layout, leave position/align unset so ECharts flips labels per half-circle.
    label: isRadial
      ? { show: showLabels, ...TREE_LABEL_TRUNCATE }
      : {
          show: showLabels,
          position: 'left',
          verticalAlign: 'middle',
          align: 'right',
          ...TREE_LABEL_TRUNCATE,
        },
    leaves: {
      label: isRadial
        ? { show: showLabels, ...TREE_LABEL_TRUNCATE }
        : {
            show: showLabels,
            position: 'right',
            verticalAlign: 'middle',
            align: 'left',
            ...TREE_LABEL_TRUNCATE,
          },
    },
    emphasis: {
      focus: 'descendant',
    },
  };
};

const createTreeSeriesStep =
  (axisColumnMappings: TreeAxisColumnMappings): PipelineFn<TreeChartStyle> =>
  (state) => {
    const root = buildHierarchy(
      state.data,
      axisColumnMappings[AxisRole.HIERARCHY],
      axisColumnMappings[AxisRole.Value]
    );
    return { ...state, series: [createTreeSeries(root, state.styles)] };
  };

const assembleTreeSpec: PipelineFn<TreeChartStyle> = (state) => ({
  ...state,
  spec: {
    ...state.baseConfig,
    series: state.series,
  },
});

export const createTreeSpec = (
  data: Array<Record<string, unknown>>,
  styles: TreeChartStyle,
  axisColumnMappings: TreeAxisColumnMappings
): EChartsOption => {
  const result = pipe<TreeChartStyle>(
    createBaseConfig({
      addTrigger: false,
      legend: { show: false },
      tooltipFormatter: hierarchyTooltipFormatter(axisColumnMappings[AxisRole.Value].name, {
        skipDataRoot: true,
      }),
    }),
    createTreeSeriesStep(axisColumnMappings),
    assembleTreeSpec
  )({
    data,
    styles,
    axisColumnMappings,
  });

  return result.spec ?? {};
};
