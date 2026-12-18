/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  createTooltipValueFormatter,
  formatTimeLabel,
  hierarchyTooltipFormatter,
  getTooltipAxesMappingEncode,
  renderTooltipContent,
  resolveDisplayName,
  seriesDisplayNameTooltipFormatter,
} from './tooltip';
import { AxisRole, VisColumn, VisFieldType } from '../types';

describe('tooltip utils', () => {
  const xValueColumn: VisColumn = {
    id: 1,
    name: 'Count',
    column: 'count',
    schema: VisFieldType.Numerical,
  };

  const yCategoryColumn: VisColumn = {
    id: 2,
    name: 'Category',
    column: 'category',
    schema: VisFieldType.Categorical,
  };

  const xCategoryColumn: VisColumn = {
    id: 3,
    name: 'Date',
    column: 'date',
    schema: VisFieldType.Date,
  };

  const yValueColumn: VisColumn = {
    id: 4,
    name: 'Average',
    column: 'average',
    schema: VisFieldType.Numerical,
  };

  it('uses y as category and x as value when x is numerical and y is categorical', () => {
    expect(
      getTooltipAxesMappingEncode({
        [AxisRole.X]: xValueColumn,
        [AxisRole.Y]: yCategoryColumn,
      })
    ).toEqual({
      categoryEncode: 'y',
      valueEncode: 'x',
    });
  });

  it('uses x as category and y as value when x is category-like and y is numerical', () => {
    expect(
      getTooltipAxesMappingEncode({
        [AxisRole.X]: xCategoryColumn,
        [AxisRole.Y]: yValueColumn,
      })
    ).toEqual({
      categoryEncode: 'x',
      valueEncode: 'y',
    });
  });

  it('keeps array-axis mappings for horizontal multi-metric charts', () => {
    expect(
      getTooltipAxesMappingEncode({
        [AxisRole.X]: [xValueColumn, yValueColumn],
        [AxisRole.Y]: yCategoryColumn,
      })
    ).toEqual({
      categoryEncode: 'y',
      valueEncode: 'x',
    });
  });

  it('keeps array-axis mappings for vertical multi-metric charts', () => {
    expect(
      getTooltipAxesMappingEncode({
        [AxisRole.X]: xCategoryColumn,
        [AxisRole.Y]: [xValueColumn, yValueColumn],
      })
    ).toEqual({
      categoryEncode: 'x',
      valueEncode: 'y',
    });
  });

  it('escapes tooltip content', () => {
    const html = renderTooltipContent({
      title: '<script>alert(1)</script>',
      rows: [
        {
          label: '<b>label</b>',
          value: '<img src=x onerror=alert(1)>',
        },
      ],
    });

    expect(html).toContain('&lt;b&gt;label&lt;/b&gt;');
    expect(html).not.toContain('<script>');
    expect(html).not.toContain('<img');
  });

  it('formats percentage values through the shared value formatter', () => {
    const formatValue = createTooltipValueFormatter({
      styles: {
        stackMode: 'percentage',
        decimals: 1,
      } as any,
    });

    expect(formatValue(0.123)).toBe('12.3%');
  });

  it('formats horizontal value-category params with the category as title', () => {
    const formatter = seriesDisplayNameTooltipFormatter({
      styles: {} as any,
      axesMappingEncode: getTooltipAxesMappingEncode({
        [AxisRole.X]: xValueColumn,
        [AxisRole.Y]: yCategoryColumn,
      }),
      formatValue: (value) => String(value),
      getDisplayName: resolveDisplayName(),
      renderTooltipContent,
    });

    const html = formatter({
      encode: {
        x: [0],
        y: [1],
      },
      value: [42, 'A'],
      seriesName: 'Count',
    });

    expect(html).toContain('A');
    expect(html).toContain('42');
  });

  it('formats Date objects as compact local time labels', () => {
    expect(formatTimeLabel(new Date(2026, 7, 10, 7, 0, 0))).toBe('2026-08-10 07:00:00');
    expect(formatTimeLabel('A')).toBe('A');
  });

  it('formats Date category labels before rendering series tooltip title', () => {
    const formatter = seriesDisplayNameTooltipFormatter({
      styles: {} as any,
      axesMappingEncode: {
        categoryEncode: 'x',
        valueEncode: 'y',
      },
      formatValue: (value) => String(value),
      getDisplayName: resolveDisplayName(),
      renderTooltipContent,
    });

    const html = formatter({
      encode: {
        x: [0],
        y: [1],
      },
      value: [new Date(2026, 7, 10, 7, 0, 0), 42],
      seriesName: 'Count',
    });

    expect(html).toContain('2026-08-10 07:00:00');
    expect(html).not.toContain('GMT');
  });

  describe('hierarchyTooltipFormatter', () => {
    const context = {
      formatValue: (value: unknown) => String(value),
      renderTooltipContent,
    } as any;

    it('uses sunburst treePathInfo as the title and shows the value', () => {
      const html = hierarchyTooltipFormatter('requests')(context)({
        name: 'api',
        value: 10,
        marker: '',
        treePathInfo: [
          { name: '', dataIndex: 0 },
          { name: 'us', dataIndex: 1 },
          { name: 'api', dataIndex: 2 },
        ],
      });

      expect(html).toContain('us / api');
      expect(html).not.toMatch(/>\s*\/ /);
      expect(html).toContain('requests');
      expect(html).toContain('10');
      expect(html).not.toContain('series0');
    });

    it('drops the synthetic data root for tree treeAncestors', () => {
      const html = hierarchyTooltipFormatter('requests', { skipDataRoot: true })(context)({
        name: 'api',
        value: 10,
        treeAncestors: [
          { name: '', dataIndex: 0 },
          { name: 'root', dataIndex: 1 },
          { name: 'us', dataIndex: 2 },
          { name: 'api', dataIndex: 3 },
        ],
      });

      expect(html).toContain('us / api');
      expect(html).not.toContain('root');
    });

    it('falls back to the node name when hovering the tree root', () => {
      const html = hierarchyTooltipFormatter('requests', { skipDataRoot: true })(context)({
        name: 'root',
        value: 15,
        treeAncestors: [
          { name: '', dataIndex: 0 },
          { name: 'root', dataIndex: 1 },
        ],
      });

      expect(html).toContain('root');
      expect(html).toContain('15');
    });
  });
});
