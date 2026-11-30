/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { i18n } from '@osd/i18n';
import { Aggregation, WhereFilter, nextFilterId } from './types';

/**
 * A builder profile curates the visual builder for one kind of data. The builder keeps its state,
 * query translation and Code <-> Builder round trip; a profile only changes what it offers up
 * front: a scope switch, one-click filters, metrics and group-by fields that fit the data.
 * Presets compile to ordinary filters and aggregations, so any query still opens in Code.
 */

type FilterShape = Pick<WhereFilter, 'field' | 'operator' | 'values'>;

export interface ProfileScope {
  id: string;
  label: string;
  /** Filters this scope stands for. Empty for the unscoped "all" choice. */
  filters: FilterShape[];
  /** Hidden when the dataset lacks one of these fields. */
  requiresFields?: string[];
}

export interface ProfileFilterPreset {
  id: string;
  label: string;
  description?: string;
  filter: FilterShape;
  requiresFields?: string[];
}

export interface ProfileMeasure {
  id: string;
  label: string;
  description?: string;
  agg: Partial<Aggregation>;
  requiresFields?: string[];
}

export interface BuilderProfile {
  id: 'traces' | 'agentTraces';
  searchPlaceholder: string;
  scopeLabel: string;
  scopes: ProfileScope[];
  filterPresets: ProfileFilterPreset[];
  measures: ProfileMeasure[];
  /** Offered first in the Group by picker, when the dataset has them. */
  groupBySuggestions: string[];
  /** Offered first in field pickers, when the dataset has them. */
  fieldPriority: string[];
  /** Plain names for fields, shown in place of their paths. */
  fieldLabels: Record<string, string>;
}

const ONE_SECOND_NS = '1000000000';
const FIVE_SECONDS_NS = '5000000000';

export const TRACES_PROFILE: BuilderProfile = {
  id: 'traces',
  searchPlaceholder: i18n.translate('explore.tracesBuilder.searchPlaceholder', {
    defaultMessage: 'Search spans: a service, operation, trace ID or any text',
  }),
  scopeLabel: i18n.translate('explore.tracesBuilder.scopeLabel', { defaultMessage: 'Spans' }),
  scopes: [
    {
      id: 'all',
      label: i18n.translate('explore.tracesBuilder.scope.all', { defaultMessage: 'All spans' }),
      filters: [],
    },
    {
      id: 'root',
      label: i18n.translate('explore.tracesBuilder.scope.root', { defaultMessage: 'Root spans' }),
      filters: [{ field: 'parentSpanId', operator: 'is', values: [''] }],
      requiresFields: ['parentSpanId'],
    },
    {
      id: 'entry',
      label: i18n.translate('explore.tracesBuilder.scope.entry', {
        defaultMessage: 'Service entry spans',
      }),
      filters: [
        {
          field: 'kind',
          operator: 'is_one_of',
          values: ['SPAN_KIND_SERVER', 'SPAN_KIND_CONSUMER'],
        },
      ],
      requiresFields: ['kind'],
    },
  ],
  filterPresets: [
    {
      id: 'errors',
      label: i18n.translate('explore.tracesBuilder.filter.errors', { defaultMessage: 'Errors' }),
      description: i18n.translate('explore.tracesBuilder.filter.errorsDescription', {
        defaultMessage: 'Spans with an error status',
      }),
      filter: { field: 'status.code', operator: 'is', values: ['2'] },
      requiresFields: ['status.code'],
    },
    {
      id: 'slow',
      label: i18n.translate('explore.tracesBuilder.filter.slow', {
        defaultMessage: 'Slower than 1 second',
      }),
      filter: { field: 'durationInNanos', operator: 'is_between', values: [ONE_SECOND_NS, ''] },
      requiresFields: ['durationInNanos'],
    },
    {
      id: 'http5xx',
      label: i18n.translate('explore.tracesBuilder.filter.http5xx', {
        defaultMessage: 'HTTP 5xx responses',
      }),
      filter: {
        field: 'attributes.http.status_code',
        operator: 'is_between',
        values: ['500', '600'],
      },
      requiresFields: ['attributes.http.status_code'],
    },
  ],
  measures: [
    {
      id: 'count',
      label: i18n.translate('explore.tracesBuilder.measure.requests', {
        defaultMessage: 'Request count',
      }),
      description: i18n.translate('explore.tracesBuilder.measure.requestsDescription', {
        defaultMessage: 'Number of spans',
      }),
      agg: { fn: 'count' },
    },
    {
      id: 'avgLatency',
      label: i18n.translate('explore.tracesBuilder.measure.avgLatency', {
        defaultMessage: 'Average latency',
      }),
      description: 'avg(durationInNanos)',
      agg: { fn: 'avg', field: 'durationInNanos' },
      requiresFields: ['durationInNanos'],
    },
    {
      id: 'p50Latency',
      label: i18n.translate('explore.tracesBuilder.measure.p50Latency', {
        defaultMessage: 'Median latency (p50)',
      }),
      description: 'percentile(durationInNanos, 50)',
      agg: { fn: 'percentile', field: 'durationInNanos', percentile: 50 },
      requiresFields: ['durationInNanos'],
    },
    {
      id: 'p95Latency',
      label: i18n.translate('explore.tracesBuilder.measure.p95Latency', {
        defaultMessage: 'p95 latency',
      }),
      description: 'percentile(durationInNanos, 95)',
      agg: { fn: 'percentile', field: 'durationInNanos', percentile: 95 },
      requiresFields: ['durationInNanos'],
    },
    {
      id: 'p99Latency',
      label: i18n.translate('explore.tracesBuilder.measure.p99Latency', {
        defaultMessage: 'p99 latency',
      }),
      description: 'percentile(durationInNanos, 99)',
      agg: { fn: 'percentile', field: 'durationInNanos', percentile: 99 },
      requiresFields: ['durationInNanos'],
    },
    {
      id: 'maxLatency',
      label: i18n.translate('explore.tracesBuilder.measure.maxLatency', {
        defaultMessage: 'Max latency',
      }),
      description: 'max(durationInNanos)',
      agg: { fn: 'max', field: 'durationInNanos' },
      requiresFields: ['durationInNanos'],
    },
    {
      id: 'distinctTraces',
      label: i18n.translate('explore.tracesBuilder.measure.distinctTraces', {
        defaultMessage: 'Distinct traces',
      }),
      description: 'distinct_count(traceId)',
      agg: { fn: 'distinct_count', field: 'traceId' },
      requiresFields: ['traceId'],
    },
  ],
  groupBySuggestions: [
    'resource.attributes.service.name',
    'name',
    'status.code',
    'kind',
    'attributes.http.status_code',
    'attributes.http.route',
    'attributes.http.request.method',
  ],
  fieldPriority: [
    'resource.attributes.service.name',
    'name',
    'status.code',
    'durationInNanos',
    'kind',
    'traceId',
    'spanId',
    'parentSpanId',
    'attributes.http.status_code',
  ],
  fieldLabels: {
    'resource.attributes.service.name': i18n.translate('explore.tracesBuilder.field.service', {
      defaultMessage: 'Service',
    }),
    name: i18n.translate('explore.tracesBuilder.field.operation', { defaultMessage: 'Operation' }),
    'status.code': i18n.translate('explore.tracesBuilder.field.statusCode', {
      defaultMessage: 'Status code',
    }),
    kind: i18n.translate('explore.tracesBuilder.field.kind', { defaultMessage: 'Span kind' }),
    durationInNanos: i18n.translate('explore.tracesBuilder.field.duration', {
      defaultMessage: 'Duration',
    }),
    traceId: i18n.translate('explore.tracesBuilder.field.traceId', { defaultMessage: 'Trace ID' }),
    spanId: i18n.translate('explore.tracesBuilder.field.spanId', { defaultMessage: 'Span ID' }),
    parentSpanId: i18n.translate('explore.tracesBuilder.field.parentSpanId', {
      defaultMessage: 'Parent span ID',
    }),
    'attributes.http.status_code': i18n.translate('explore.tracesBuilder.field.httpStatus', {
      defaultMessage: 'HTTP status code',
    }),
    'attributes.http.route': i18n.translate('explore.tracesBuilder.field.httpRoute', {
      defaultMessage: 'HTTP route',
    }),
    'attributes.http.request.method': i18n.translate('explore.tracesBuilder.field.httpMethod', {
      defaultMessage: 'HTTP method',
    }),
  },
};

const OPERATION = 'attributes.gen_ai.operation.name';

export const AGENT_TRACES_PROFILE: BuilderProfile = {
  id: 'agentTraces',
  searchPlaceholder: i18n.translate('explore.agentTracesBuilder.searchPlaceholder', {
    defaultMessage: 'Search agent spans: an agent, model, tool or any text',
  }),
  scopeLabel: i18n.translate('explore.agentTracesBuilder.scopeLabel', { defaultMessage: 'Kind' }),
  scopes: [
    {
      id: 'all',
      label: i18n.translate('explore.agentTracesBuilder.scope.all', { defaultMessage: 'All' }),
      filters: [],
    },
    {
      id: 'agent',
      label: i18n.translate('explore.agentTracesBuilder.scope.agent', { defaultMessage: 'Agent' }),
      filters: [
        { field: OPERATION, operator: 'is_one_of', values: ['invoke_agent', 'create_agent'] },
      ],
      requiresFields: [OPERATION],
    },
    {
      id: 'llm',
      label: i18n.translate('explore.agentTracesBuilder.scope.llm', { defaultMessage: 'LLM' }),
      filters: [
        {
          field: OPERATION,
          operator: 'is_one_of',
          values: ['chat', 'text_completion', 'generate_content'],
        },
      ],
      requiresFields: [OPERATION],
    },
    {
      id: 'tool',
      label: i18n.translate('explore.agentTracesBuilder.scope.tool', { defaultMessage: 'Tool' }),
      filters: [{ field: OPERATION, operator: 'is', values: ['execute_tool'] }],
      requiresFields: [OPERATION],
    },
    {
      id: 'retrieval',
      label: i18n.translate('explore.agentTracesBuilder.scope.retrieval', {
        defaultMessage: 'Retrieval',
      }),
      filters: [{ field: OPERATION, operator: 'is_one_of', values: ['embeddings', 'retrieval'] }],
      requiresFields: [OPERATION],
    },
  ],
  filterPresets: [
    {
      id: 'errors',
      label: i18n.translate('explore.agentTracesBuilder.filter.errors', {
        defaultMessage: 'Errors',
      }),
      description: i18n.translate('explore.agentTracesBuilder.filter.errorsDescription', {
        defaultMessage: 'Spans with an error status',
      }),
      filter: { field: 'status.code', operator: 'is', values: ['2'] },
      requiresFields: ['status.code'],
    },
    {
      id: 'slow',
      label: i18n.translate('explore.agentTracesBuilder.filter.slow', {
        defaultMessage: 'Slower than 5 seconds',
      }),
      filter: { field: 'durationInNanos', operator: 'is_between', values: [FIVE_SECONDS_NS, ''] },
      requiresFields: ['durationInNanos'],
    },
    {
      id: 'inConversation',
      label: i18n.translate('explore.agentTracesBuilder.filter.inConversation', {
        defaultMessage: 'Part of a conversation',
      }),
      description: i18n.translate('explore.agentTracesBuilder.filter.inConversationDescription', {
        defaultMessage: 'Spans that have a conversation ID',
      }),
      filter: { field: 'attributes.gen_ai.conversation.id', operator: 'exists', values: [] },
      requiresFields: ['attributes.gen_ai.conversation.id'],
    },
    {
      id: 'usesTools',
      label: i18n.translate('explore.agentTracesBuilder.filter.usesTools', {
        defaultMessage: 'Tool calls',
      }),
      filter: { field: 'attributes.gen_ai.tool.name', operator: 'exists', values: [] },
      requiresFields: ['attributes.gen_ai.tool.name'],
    },
  ],
  measures: [
    {
      id: 'count',
      label: i18n.translate('explore.agentTracesBuilder.measure.spans', {
        defaultMessage: 'Span count',
      }),
      agg: { fn: 'count' },
    },
    {
      id: 'traces',
      label: i18n.translate('explore.agentTracesBuilder.measure.traces', {
        defaultMessage: 'Distinct traces',
      }),
      description: 'distinct_count(traceId)',
      agg: { fn: 'distinct_count', field: 'traceId' },
      requiresFields: ['traceId'],
    },
    {
      id: 'conversations',
      label: i18n.translate('explore.agentTracesBuilder.measure.conversations', {
        defaultMessage: 'Distinct conversations',
      }),
      description: 'distinct_count(attributes.gen_ai.conversation.id)',
      agg: { fn: 'distinct_count', field: 'attributes.gen_ai.conversation.id' },
      requiresFields: ['attributes.gen_ai.conversation.id'],
    },
    {
      id: 'inputTokens',
      label: i18n.translate('explore.agentTracesBuilder.measure.inputTokens', {
        defaultMessage: 'Input tokens',
      }),
      description: 'sum(attributes.gen_ai.usage.input_tokens)',
      agg: { fn: 'sum', field: 'attributes.gen_ai.usage.input_tokens' },
      requiresFields: ['attributes.gen_ai.usage.input_tokens'],
    },
    {
      id: 'outputTokens',
      label: i18n.translate('explore.agentTracesBuilder.measure.outputTokens', {
        defaultMessage: 'Output tokens',
      }),
      description: 'sum(attributes.gen_ai.usage.output_tokens)',
      agg: { fn: 'sum', field: 'attributes.gen_ai.usage.output_tokens' },
      requiresFields: ['attributes.gen_ai.usage.output_tokens'],
    },
    {
      id: 'avgLatency',
      label: i18n.translate('explore.agentTracesBuilder.measure.avgLatency', {
        defaultMessage: 'Average latency (ns)',
      }),
      description: 'avg(durationInNanos)',
      agg: { fn: 'avg', field: 'durationInNanos' },
      requiresFields: ['durationInNanos'],
    },
    {
      id: 'p95Latency',
      label: i18n.translate('explore.agentTracesBuilder.measure.p95Latency', {
        defaultMessage: 'p95 latency (ns)',
      }),
      description: 'percentile(durationInNanos, 95)',
      agg: { fn: 'percentile', field: 'durationInNanos', percentile: 95 },
      requiresFields: ['durationInNanos'],
    },
  ],
  groupBySuggestions: [
    'attributes.gen_ai.agent.name',
    'attributes.gen_ai.request.model',
    OPERATION,
    'attributes.gen_ai.provider.name',
    'attributes.gen_ai.tool.name',
    'status.code',
    'attributes.gen_ai.conversation.id',
  ],
  fieldPriority: [
    OPERATION,
    'attributes.gen_ai.agent.name',
    'attributes.gen_ai.request.model',
    'attributes.gen_ai.provider.name',
    'attributes.gen_ai.tool.name',
    'attributes.gen_ai.conversation.id',
    'status.code',
    'durationInNanos',
    'traceId',
  ],
  fieldLabels: {
    [OPERATION]: i18n.translate('explore.agentTracesBuilder.field.operation', {
      defaultMessage: 'Operation',
    }),
    'attributes.gen_ai.agent.name': i18n.translate('explore.agentTracesBuilder.field.agent', {
      defaultMessage: 'Agent',
    }),
    'attributes.gen_ai.request.model': i18n.translate('explore.agentTracesBuilder.field.model', {
      defaultMessage: 'Model',
    }),
    'attributes.gen_ai.provider.name': i18n.translate('explore.agentTracesBuilder.field.provider', {
      defaultMessage: 'Provider',
    }),
    'attributes.gen_ai.tool.name': i18n.translate('explore.agentTracesBuilder.field.tool', {
      defaultMessage: 'Tool',
    }),
    'attributes.gen_ai.conversation.id': i18n.translate(
      'explore.agentTracesBuilder.field.conversation',
      { defaultMessage: 'Conversation' }
    ),
    'attributes.gen_ai.usage.input_tokens': i18n.translate(
      'explore.agentTracesBuilder.field.inputTokens',
      { defaultMessage: 'Input tokens' }
    ),
    'attributes.gen_ai.usage.output_tokens': i18n.translate(
      'explore.agentTracesBuilder.field.outputTokens',
      { defaultMessage: 'Output tokens' }
    ),
    'status.code': i18n.translate('explore.agentTracesBuilder.field.statusCode', {
      defaultMessage: 'Status code',
    }),
    durationInNanos: i18n.translate('explore.agentTracesBuilder.field.duration', {
      defaultMessage: 'Duration',
    }),
    traceId: i18n.translate('explore.agentTracesBuilder.field.traceId', {
      defaultMessage: 'Trace ID',
    }),
  },
};

const hasFields = (required: string[] | undefined, fieldNames: string[]) =>
  !required || required.every((field) => fieldNames.includes(field));

/** Keeps the presets whose fields the dataset has. */
export const availableFor = <T extends { requiresFields?: string[] }>(
  items: T[],
  fieldNames: string[]
): T[] => items.filter((item) => hasFields(item.requiresFields, fieldNames));

/** Puts the profile's preferred fields first, keeping the rest in their order. */
export const prioritizeFields = (fieldNames: string[], preferred: string[]): string[] => {
  const present = new Set(fieldNames);
  const first = preferred.filter((field) => present.has(field));
  const firstSet = new Set(first);
  return [...first, ...fieldNames.filter((field) => !firstSet.has(field))];
};

const sameValues = (a: string[], b: string[]) =>
  a.length === b.length && a.every((value, index) => value === b[index]);

const matchesShape = (filter: WhereFilter, shape: FilterShape) =>
  filter.field === shape.field &&
  filter.operator === shape.operator &&
  sameValues(filter.values ?? [], shape.values);

const scopeIsActive = (scope: ProfileScope, filters: WhereFilter[]) =>
  scope.filters.length > 0 &&
  scope.filters.every((shape) => filters.some((filter) => matchesShape(filter, shape)));

/** The scope a query's filters stand for: the most specific one that matches, else "all". */
export const activeScopeId = (scopes: ProfileScope[], filters: WhereFilter[]): string => {
  const active = scopes
    .filter((scope) => scopeIsActive(scope, filters))
    .sort((a, b) => b.filters.length - a.filters.length)[0];
  return active?.id ?? scopes.find((scope) => scope.filters.length === 0)?.id ?? scopes[0].id;
};

/** The filters with the old scope's removed and the chosen scope's added. */
export const applyScope = (
  scopes: ProfileScope[],
  filters: WhereFilter[],
  scopeId: string
): WhereFilter[] => {
  const scopeShapes = scopes.flatMap((scope) => scope.filters);
  const kept = filters.filter(
    (filter) => !scopeShapes.some((shape) => matchesShape(filter, shape))
  );
  const target = scopes.find((scope) => scope.id === scopeId);
  const added: WhereFilter[] = (target?.filters ?? []).map((shape) => ({
    id: nextFilterId(),
    field: shape.field,
    operator: shape.operator,
    values: [...shape.values],
  }));
  return [...added, ...kept];
};

/** Whether a filter only stands for the active scope, so the scope control shows it, not a chip. */
export const isScopeFilter = (
  scopes: ProfileScope[],
  activeId: string | undefined,
  filter: WhereFilter
): boolean =>
  !!activeId &&
  (scopes.find((scope) => scope.id === activeId)?.filters ?? []).some((shape) =>
    matchesShape(filter, shape)
  );
