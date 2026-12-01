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

/**
 * One condition of a quick filter. `field` may list the names a signal goes by (OpenTelemetry
 * renamed `http.status_code` to `http.response.status_code`); the first the dataset has is used.
 */
export interface PresetCondition {
  field: string | string[];
  operator: WhereFilter['operator'];
  values: string[];
  /** Left out, rather than hiding the whole preset, when the dataset lacks every field named. */
  optional?: boolean;
}

export interface ProfileFilterPreset {
  id: string;
  label: string;
  description?: string;
  conditions: PresetCondition[];
  /**
   * When a dataset has more than one of the names a condition lists, offer the preset once for
   * each instead of guessing which one holds the data. A dataset can map both names while only
   * one is filled in, and a filter can't tell.
   */
  variantPerField?: boolean;
}

/** A quick filter resolved against a dataset: what it adds, or nothing if the dataset can't say it. */
export interface ResolvedFilterPreset {
  preset: ProfileFilterPreset;
  filters: FilterShape[];
  /**
   * Set instead of `filters` when the preset has to match any of several field names. Filters are
   * all required, so "either name" is written into the search box, which can say "or".
   */
  searchExpression?: string;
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
      id: 'server',
      label: i18n.translate('explore.tracesBuilder.scope.server', { defaultMessage: 'Server' }),
      filters: [
        {
          field: 'kind',
          operator: 'is_one_of',
          values: ['SPAN_KIND_SERVER', 'SERVER'],
        },
      ],
      requiresFields: ['kind'],
    },
    {
      id: 'client',
      label: i18n.translate('explore.tracesBuilder.scope.client', { defaultMessage: 'Client' }),
      filters: [
        {
          field: 'kind',
          operator: 'is_one_of',
          values: ['SPAN_KIND_CLIENT', 'CLIENT'],
        },
      ],
      requiresFields: ['kind'],
    },
    {
      id: 'producer',
      label: i18n.translate('explore.tracesBuilder.scope.producer', { defaultMessage: 'Producer' }),
      filters: [
        {
          field: 'kind',
          operator: 'is_one_of',
          values: ['SPAN_KIND_PRODUCER', 'PRODUCER'],
        },
      ],
      requiresFields: ['kind'],
    },
    {
      id: 'consumer',
      label: i18n.translate('explore.tracesBuilder.scope.consumer', { defaultMessage: 'Consumer' }),
      filters: [
        {
          field: 'kind',
          operator: 'is_one_of',
          values: ['SPAN_KIND_CONSUMER', 'CONSUMER'],
        },
      ],
      requiresFields: ['kind'],
    },
    {
      id: 'internal',
      label: i18n.translate('explore.tracesBuilder.scope.internal', { defaultMessage: 'Internal' }),
      filters: [
        {
          field: 'kind',
          operator: 'is_one_of',
          values: ['SPAN_KIND_INTERNAL', 'INTERNAL'],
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
      conditions: [{ field: 'status.code', operator: 'is', values: ['2'] }],
    },
    {
      id: 'clientErrors',
      variantPerField: true,
      label: i18n.translate('explore.tracesBuilder.filter.clientErrors', {
        defaultMessage: 'HTTP 4xx responses',
      }),
      description: i18n.translate('explore.tracesBuilder.filter.clientErrorsDescription', {
        defaultMessage:
          'Server spans leave their status unset on a 4xx, so this finds what Errors misses',
      }),
      conditions: [
        {
          field: ['attributes.http.response.status_code', 'attributes.http.status_code'],
          operator: 'is_between',
          values: ['400', '500'],
        },
      ],
    },
    {
      id: 'serverErrors',
      variantPerField: true,
      label: i18n.translate('explore.tracesBuilder.filter.serverErrors', {
        defaultMessage: 'HTTP 5xx responses',
      }),
      conditions: [
        {
          field: ['attributes.http.response.status_code', 'attributes.http.status_code'],
          operator: 'is_between',
          values: ['500', '600'],
        },
      ],
    },
    {
      id: 'slow',
      label: i18n.translate('explore.tracesBuilder.filter.slow', {
        defaultMessage: 'Slower than 1 second',
      }),
      conditions: [
        { field: 'durationInNanos', operator: 'is_between', values: [ONE_SECOND_NS, ''] },
      ],
    },
    {
      id: 'externalCalls',
      label: i18n.translate('explore.tracesBuilder.filter.externalCalls', {
        defaultMessage: 'External calls',
      }),
      description: i18n.translate('explore.tracesBuilder.filter.externalCallsDescription', {
        defaultMessage: 'Client calls to another host or service, not a database',
      }),
      conditions: [
        { field: 'kind', operator: 'is_one_of', values: ['SPAN_KIND_CLIENT', 'CLIENT'] },
        {
          field: ['attributes.server.address', 'attributes.peer.service', 'attributes.url.full'],
          operator: 'exists',
          values: [],
        },
        {
          field: ['attributes.db.system.name', 'attributes.db.system'],
          operator: 'not_exists',
          values: [],
          optional: true,
        },
      ],
    },
    {
      id: 'databaseCalls',
      label: i18n.translate('explore.tracesBuilder.filter.databaseCalls', {
        defaultMessage: 'Database calls',
      }),
      conditions: [
        {
          field: ['attributes.db.system.name', 'attributes.db.system'],
          operator: 'exists',
          values: [],
        },
      ],
    },
    {
      id: 'messaging',
      label: i18n.translate('explore.tracesBuilder.filter.messaging', {
        defaultMessage: 'Messaging',
      }),
      description: i18n.translate('explore.tracesBuilder.filter.messagingDescription', {
        defaultMessage: 'Spans that publish to or consume from a message broker',
      }),
      conditions: [
        {
          field: ['attributes.messaging.system.name', 'attributes.messaging.system'],
          operator: 'exists',
          values: [],
        },
      ],
    },
    {
      id: 'grpcErrors',
      label: i18n.translate('explore.tracesBuilder.filter.grpcErrors', {
        defaultMessage: 'gRPC errors',
      }),
      conditions: [
        { field: 'attributes.rpc.grpc.status_code', operator: 'is_between', values: ['1', ''] },
      ],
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
    'attributes.http.response.status_code',
    'attributes.http.status_code',
    'attributes.http.route',
    'attributes.http.request.method',
    'attributes.server.address',
    'attributes.peer.service',
    'attributes.db.system.name',
    'attributes.db.system',
    'attributes.messaging.system.name',
    'attributes.messaging.system',
    'attributes.error.type',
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
    'attributes.http.response.status_code': i18n.translate(
      'explore.tracesBuilder.field.httpResponseStatus',
      { defaultMessage: 'HTTP status code' }
    ),
    'attributes.server.address': i18n.translate('explore.tracesBuilder.field.serverAddress', {
      defaultMessage: 'Server address',
    }),
    'attributes.peer.service': i18n.translate('explore.tracesBuilder.field.peerService', {
      defaultMessage: 'Peer service',
    }),
    'attributes.db.system.name': i18n.translate('explore.tracesBuilder.field.dbSystemName', {
      defaultMessage: 'Database',
    }),
    'attributes.db.system': i18n.translate('explore.tracesBuilder.field.dbSystem', {
      defaultMessage: 'Database',
    }),
    'attributes.messaging.system.name': i18n.translate(
      'explore.tracesBuilder.field.messagingSystemName',
      { defaultMessage: 'Messaging system' }
    ),
    'attributes.messaging.system': i18n.translate('explore.tracesBuilder.field.messagingSystem', {
      defaultMessage: 'Messaging system',
    }),
    'attributes.error.type': i18n.translate('explore.tracesBuilder.field.errorType', {
      defaultMessage: 'Error type',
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
      conditions: [{ field: 'status.code', operator: 'is', values: ['2'] }],
    },
    {
      id: 'errorType',
      label: i18n.translate('explore.agentTracesBuilder.filter.errorType', {
        defaultMessage: 'Has an error type',
      }),
      description: i18n.translate('explore.agentTracesBuilder.filter.errorTypeDescription', {
        defaultMessage: 'Spans that record error.type, such as a model or tool failure',
      }),
      conditions: [{ field: 'attributes.error.type', operator: 'exists', values: [] }],
    },
    {
      id: 'clientErrors',
      variantPerField: true,
      label: i18n.translate('explore.agentTracesBuilder.filter.clientErrors', {
        defaultMessage: 'Provider HTTP 4xx',
      }),
      description: i18n.translate('explore.agentTracesBuilder.filter.clientErrorsDescription', {
        defaultMessage: 'Rate limits and bad requests from a model provider',
      }),
      conditions: [
        {
          field: ['attributes.http.response.status_code', 'attributes.http.status_code'],
          operator: 'is_between',
          values: ['400', '500'],
        },
      ],
    },
    {
      id: 'serverErrors',
      variantPerField: true,
      label: i18n.translate('explore.agentTracesBuilder.filter.serverErrors', {
        defaultMessage: 'Provider HTTP 5xx',
      }),
      conditions: [
        {
          field: ['attributes.http.response.status_code', 'attributes.http.status_code'],
          operator: 'is_between',
          values: ['500', '600'],
        },
      ],
    },
    {
      id: 'slow',
      label: i18n.translate('explore.agentTracesBuilder.filter.slow', {
        defaultMessage: 'Slower than 5 seconds',
      }),
      conditions: [
        { field: 'durationInNanos', operator: 'is_between', values: [FIVE_SECONDS_NS, ''] },
      ],
    },
    {
      id: 'inConversation',
      label: i18n.translate('explore.agentTracesBuilder.filter.inConversation', {
        defaultMessage: 'Part of a conversation',
      }),
      description: i18n.translate('explore.agentTracesBuilder.filter.inConversationDescription', {
        defaultMessage: 'Spans that have a conversation ID',
      }),
      conditions: [{ field: 'attributes.gen_ai.conversation.id', operator: 'exists', values: [] }],
    },
    {
      id: 'usesTools',
      label: i18n.translate('explore.agentTracesBuilder.filter.usesTools', {
        defaultMessage: 'Tool calls',
      }),
      conditions: [{ field: 'attributes.gen_ai.tool.name', operator: 'exists', values: [] }],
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
    'attributes.error.type',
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
    'attributes.error.type': i18n.translate('explore.agentTracesBuilder.field.errorType', {
      defaultMessage: 'Error type',
    }),
    'attributes.http.response.status_code': i18n.translate(
      'explore.agentTracesBuilder.field.httpResponseStatus',
      { defaultMessage: 'HTTP status code' }
    ),
    'attributes.http.status_code': i18n.translate('explore.agentTracesBuilder.field.httpStatus', {
      defaultMessage: 'HTTP status code',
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

/** The names a preset may filter on when a dataset has several of them, so data can be checked. */
export const variantCandidates = (
  presets: ProfileFilterPreset[],
  fieldNames: string[]
): string[] => {
  const present = new Set(fieldNames);
  const names = new Set<string>();
  for (const preset of presets) {
    if (!preset.variantPerField) continue;
    for (const condition of preset.conditions) {
      if (!Array.isArray(condition.field)) continue;
      const found = condition.field.filter((name) => present.has(name));
      if (found.length > 1) found.forEach((name) => names.add(name));
    }
  }
  return [...names];
};

const searchField = (field: string) => `\`${field.replace(/`/g, '')}\``;

/** A range on a field as search text: `field >= lo AND field < hi`. */
const rangeSearchClause = (field: string, [lo, hi]: string[]): string =>
  [lo ? `${searchField(field)} >= ${lo}` : '', hi ? `${searchField(field)} < ${hi}` : '']
    .filter(Boolean)
    .join(' AND ');

/** `existing AND (addition)`, or just `(addition)`, and the existing text as it was if it has it. */
export const appendSearchExpression = (existing: string, addition: string): string => {
  const current = existing.trim();
  if (current.includes(addition)) return current;
  return current ? `(${current}) AND (${addition})` : `(${addition})`;
};

/** The quick filters a dataset can express, each with the concrete fields it will filter on. */
export const resolveFilterPresets = (
  presets: ProfileFilterPreset[],
  fieldNames: string[],
  /**
   * How many values each field is known to hold. A variant preset narrows to the fields that hold
   * some, most first, unless none of its names do.
   */
  populatedFields?: ReadonlyMap<string, number>
): ResolvedFilterPreset[] => {
  const present = new Set(fieldNames);
  const resolved: ResolvedFilterPreset[] = [];
  for (const preset of presets) {
    // Which name each condition takes: the first the dataset has, or every one for a variant.
    const choices: Array<string[] | null> = preset.conditions.map((condition) => {
      const candidates = Array.isArray(condition.field) ? condition.field : [condition.field];
      const found = candidates.filter((name) => present.has(name));
      if (found.length === 0) return condition.optional ? [] : null;
      if (!preset.variantPerField) return [found[0]];
      const withData = populatedFields ? found.filter((name) => populatedFields.has(name)) : [];
      return withData.length > 0
        ? withData.sort((a, c) => (populatedFields?.get(c) ?? 0) - (populatedFields?.get(a) ?? 0))
        : found;
    });
    if (choices.some((choice) => choice === null)) continue;

    const variantIndex = choices.findIndex((choice) => (choice?.length ?? 0) > 1);
    const variantFields = variantIndex >= 0 ? (choices[variantIndex] as string[]) : [undefined];

    // A range that can sit on several names matches any of them, in one entry.
    const only = preset.conditions[0];
    if (
      variantFields.length > 1 &&
      preset.conditions.length === 1 &&
      only.operator === 'is_between'
    ) {
      const shortName = (field: string) => field.replace(/^attributes\./, '');
      resolved.push({
        preset: {
          ...preset,
          description: i18n.translate('explore.pplBuilder.eitherName', {
            defaultMessage: 'Matches {names}',
            values: {
              names: variantFields
                .map((field) =>
                  populatedFields?.has(field)
                    ? `${shortName(field)} (${(populatedFields.get(field) ?? 0).toLocaleString()})`
                    : shortName(field)
                )
                .join(' or '),
            },
          }),
        },
        filters: [],
        searchExpression: variantFields
          .map((field) => `(${rangeSearchClause(field as string, only.values)})`)
          .join(' OR '),
      });
      continue;
    }
    for (const variantField of variantFields) {
      const filters: FilterShape[] = [];
      preset.conditions.forEach((condition, index) => {
        const choice = choices[index] as string[];
        const field = index === variantIndex ? variantField : choice[0];
        if (field) {
          filters.push({ field, operator: condition.operator, values: [...condition.values] });
        }
      });
      if (filters.length === 0) continue;
      resolved.push(
        variantField
          ? {
              preset: {
                ...preset,
                id: `${preset.id}:${variantField}`,
                // The field a variant filters on, and how much data it covers, tell the entries apart.
                description: populatedFields?.has(variantField)
                  ? i18n.translate('explore.pplBuilder.variantCoverage', {
                      defaultMessage: '{field} · {count} spans',
                      values: {
                        field: variantField,
                        count: (populatedFields.get(variantField) ?? 0).toLocaleString(),
                      },
                    })
                  : variantField,
              },
              filters,
            }
          : { preset, filters }
      );
    }
  }
  return resolved;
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
