/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { EchartsRender } from '../echarts_render';
import { AxisRole, StandardOptions, TooltipOptions, VisFieldType } from '../types';
import { VisRule, VisualizationType } from '../utils/use_visualization_types';
import { createTreeSpec } from './to_expression';
import { TreeVisStyleControls } from './tree_vis_options';

export type TreeLayout = 'orthogonal' | 'radial';

export interface TreeExclusiveStyleOptions {
  layout: TreeLayout;
  showLabels: boolean;
}

export interface TreeChartStyleOptions extends StandardOptions {
  tooltipOptions?: TooltipOptions;
  exclusive?: TreeExclusiveStyleOptions;
}

export type TreeChartStyle = Required<
  Omit<TreeChartStyleOptions, 'unitId' | 'unitSuffix' | 'decimals' | 'min' | 'max'>
> &
  Pick<TreeChartStyleOptions, 'unitId' | 'unitSuffix' | 'decimals'>;

export const defaultTreeChartStyles: TreeChartStyle = {
  tooltipOptions: {
    mode: 'all',
  },
  exclusive: {
    layout: 'orthogonal',
    showLabels: true,
  },
};

export const createTreeConfig = (): VisualizationType<'tree'> => ({
  name: 'Tree',
  type: 'tree',
  icon: 'indexMapping',
  metadata: {
    description:
      'Hierarchical relationships shown as a tree. Use when data has ordered categorical levels and a numeric value.',
  },
  getRules: () => {
    const rules: Array<VisRule<'tree'>> = [
      {
        priority: 40,
        mappings: [
          {
            [AxisRole.HIERARCHY]: { type: VisFieldType.Categorical, multi: true },
            [AxisRole.Value]: { type: VisFieldType.Numerical },
          },
        ],
        render(props) {
          const hierarchy = props.axisColumnMappings[AxisRole.HIERARCHY];
          const value = props.axisColumnMappings[AxisRole.Value]?.[0];
          if (!hierarchy || hierarchy.length === 0 || !value) {
            throw Error('Missing hierarchy or value field for tree chart');
          }

          const spec = createTreeSpec(props.data, props.styleOptions, {
            [AxisRole.HIERARCHY]: hierarchy,
            [AxisRole.Value]: value,
          });

          return <EchartsRender spec={spec} />;
        },
      },
    ];

    return rules;
  },
  ui: {
    style: {
      defaults: defaultTreeChartStyles,
      render: (props) => React.createElement(TreeVisStyleControls, props),
    },
  },
});
