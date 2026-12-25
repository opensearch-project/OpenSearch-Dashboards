/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { schema, TypeOf } from '@osd/config-schema';
import { DEFAULT_DATA } from '../../data/common';

export const configSchema = schema.object({
  enabled: schema.boolean({ defaultValue: false }),
  supportedTypes: schema.arrayOf(schema.string(), {
    defaultValue: [DEFAULT_DATA.SET_TYPES.INDEX, DEFAULT_DATA.SET_TYPES.INDEX_PATTERN],
  }),
  discoverTraces: schema.object({
    enabled: schema.boolean({ defaultValue: false }),
  }),
  discoverMetrics: schema.object({
    enabled: schema.boolean({ defaultValue: false }),
  }),
  logsQueryBuilder: schema.object({
    enabled: schema.boolean({ defaultValue: false }),
  }),
  // The visual query builder on the Explore Traces page.
  tracesQueryBuilder: schema.object({
    enabled: schema.boolean({ defaultValue: false }),
  }),
  agentTraces: schema.object({
    enabled: schema.boolean({ defaultValue: false }),
  }),
  // The visual query builder on the Agent Traces page.
  agentTracesQueryBuilder: schema.object({
    enabled: schema.boolean({ defaultValue: false }),
  }),
  pplAnalyze: schema.object({
    enabled: schema.boolean({ defaultValue: false }),
  }),
  sqlSupport: schema.object({
    enabled: schema.boolean({ defaultValue: false }),
  }),
  queryProfiling: schema.object({
    enabled: schema.boolean({ defaultValue: false }),
  }),
  logsDrilldown: schema.object({
    enabled: schema.boolean({ defaultValue: false }),
  }),
});

export type ConfigSchema = TypeOf<typeof configSchema>;
