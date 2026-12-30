/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { VisColumn } from '../types';

export const HIERARCHY_ROOT_NAME = 'root';
export const HIERARCHY_EMPTY_VALUE = '(empty)';

export interface HierarchyNode {
  name: string;
  value: number;
  children?: HierarchyNode[];
}

interface InternalHierarchyNode {
  name: string;
  value: number;
  children: Map<string, InternalHierarchyNode>;
}

const getNodeLabel = (value: unknown): string => {
  if (value == null || value === '') {
    return HIERARCHY_EMPTY_VALUE;
  }

  return String(value);
};

const getNumericValue = (value: unknown): number => {
  const numericValue = Number(value);
  return Number.isFinite(numericValue) ? numericValue : Number.NaN;
};

const toPublicNode = (node: InternalHierarchyNode): HierarchyNode => {
  const children = Array.from(node.children.values(), toPublicNode);
  return {
    name: node.name,
    value: node.value,
    ...(children.length > 0 ? { children } : {}),
  };
};

/**
 * Builds the nested data shape required by ECharts tree and sunburst series.
 *
 * Each row contributes its value to every node in its selected hierarchy path.
 * Nodes are scoped by their parent, so equal labels at different levels or under
 * different parents remain distinct.
 *
 * @example
 * hierarchyColumns: [region, service], valueColumn: requests
 * buildHierarchy(
 *   [
 *     { region: 'us', service: 'api', requests: 10 },
 *     { region: 'us', service: 'web', requests: 5 },
 *     { region: 'eu', service: 'api', requests: 3 },
 *   ],
 *   [region, service],
 *   requests
 * );
 * =>
 * {
 *   name: 'root',
 *   value: 18,
 *   children: [
 *     {
 *       name: 'us',
 *       value: 15,
 *       children: [
 *         { name: 'api', value: 10 },
 *         { name: 'web', value: 5 },
 *       ],
 *     },
 *     {
 *       name: 'eu',
 *       value: 3,
 *       children: [
 *         { name: 'api', value: 3 }, // distinct from us/api
 *       ],
 *     },
 *   ],
 * }
 */
export const buildHierarchy = (
  rows: ReadonlyArray<Record<string, unknown>>,
  hierarchyColumns: VisColumn[],
  valueColumn: VisColumn
): HierarchyNode => {
  const root: InternalHierarchyNode = {
    name: HIERARCHY_ROOT_NAME,
    value: 0,
    children: new Map(),
  };

  rows.forEach((row) => {
    const value = getNumericValue(row[valueColumn.column]);
    if (!Number.isFinite(value)) {
      return;
    }

    root.value += value;
    let current = root;

    hierarchyColumns.forEach((column) => {
      const name = getNodeLabel(row[column.column]);
      let child = current.children.get(name);
      if (!child) {
        child = {
          name,
          value: 0,
          children: new Map(),
        };
        current.children.set(name, child);
      }

      child.value += value;
      current = child;
    });
  });

  return toPublicNode(root);
};
