/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { EchartsRender } from '../echarts_render';
import { AxisRole, StandardOptions, TooltipOptions, VisFieldType } from '../types';
import { VisRule, VisualizationType } from '../utils/use_visualization_types';
import { createSunburstSpec } from './to_expression';
import { SunburstVisStyleControls } from './sunburst_vis_options';

export interface SunburstExclusiveStyleOptions {
  showDecal: boolean;
  showLabels: boolean;
}

export interface SunburstChartStyleOptions extends StandardOptions {
  tooltipOptions?: TooltipOptions;
  exclusive?: SunburstExclusiveStyleOptions;
}

export type SunburstChartStyle = Required<
  Omit<SunburstChartStyleOptions, 'unitId' | 'unitSuffix' | 'decimals' | 'min' | 'max'>
> &
  Pick<SunburstChartStyleOptions, 'unitId' | 'unitSuffix' | 'decimals'>;

export const defaultSunburstChartStyles: SunburstChartStyle = {
  tooltipOptions: {
    mode: 'all',
  },
  exclusive: {
    showDecal: false,
    showLabels: true,
  },
};

export const createSunburstConfig = (): VisualizationType<'sunburst'> => ({
  name: 'Sunburst',
  type: 'sunburst',
  icon: 'bullseye',
  metadata: {
    description:
      'Hierarchical proportions shown as concentric rings. Use when data has ordered categorical levels and a numeric value.',
  },
  getRules: () => {
    const rules: Array<VisRule<'sunburst'>> = [
      {
        // Higher than tree (40) so sunburst is the explicit default for hierarchical data.
        priority: 50,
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
            throw Error('Missing hierarchy or value field for sunburst chart');
          }

          const spec = createSunburstSpec(props.data, props.styleOptions, {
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
      defaults: defaultSunburstChartStyles,
      render: (props) => React.createElement(SunburstVisStyleControls, props),
    },
  },
});
