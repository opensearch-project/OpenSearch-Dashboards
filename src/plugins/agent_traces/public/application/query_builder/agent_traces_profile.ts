/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { i18n } from '@osd/i18n';
import {
  BuilderProfile,
  ProfileScope,
  HTTP_STATUS,
  ROOT_SPANS_TOGGLE,
  errorRateMeasure,
  spanKindScopes,
  latencyMeasure,
} from '../../../../explore/public';
import { SpanCategory, getOperationNamesForCategory } from '../../services/span_categorization';

const FIVE_SECONDS_NS = '5000000000';

const DURATION_OPTIONS = [
  { value: '1000000000', label: '1s' },
  { value: '2000000000', label: '2s' },
  { value: FIVE_SECONDS_NS, label: '5s' },
  { value: '10000000000', label: '10s' },
  { value: '30000000000', label: '30s' },
];
const OPERATION = 'attributes.gen_ai.operation.name';

/** A scope for one kind of GenAI work, made of the operations the Kind column puts in it. */
const categoryScope = (id: string, label: string, category: SpanCategory): ProfileScope => ({
  id,
  label,
  filters: [
    { field: OPERATION, operator: 'is_one_of', values: getOperationNamesForCategory(category) },
  ],
  requiresFields: [OPERATION],
});

/**
 * How the visual query builder is curated for agent spans. It lives here, next to the span
 * categories it is built from, so the scopes and the Kind column stay one list.
 */
export const AGENT_TRACES_PROFILE: BuilderProfile = {
  id: 'agentTraces',
  searchPlaceholder: i18n.translate('agentTraces.queryBuilder.searchPlaceholder', {
    defaultMessage: 'Search agent spans: an agent, model, tool or any text',
  }),
  summary: {
    everything: i18n.translate('agentTraces.queryBuilder.summary.everything', {
      defaultMessage: 'All spans',
    }),
    items: i18n.translate('agentTraces.queryBuilder.summary.items', { defaultMessage: 'Spans' }),
  },
  scopeLabel: i18n.translate('agentTraces.queryBuilder.scopeLabel', {
    defaultMessage: 'AI operation',
  }),
  scopeHint: i18n.translate('agentTraces.queryBuilder.scopeHint', {
    defaultMessage:
      'The kind of GenAI work a span does, from its gen_ai.operation.name: an agent, a model call, a tool, embeddings or retrieval.',
  }),
  // The span kind is as common on these spans as the kind of AI work, and combines with it.
  secondaryScopes: {
    label: i18n.translate('agentTraces.queryBuilder.spanKindLabel', {
      defaultMessage: 'Span kind',
    }),
    scopes: spanKindScopes,
  },
  // The root span of a trace: one row per agent run, so "root + error" lists the runs that failed.
  structuralToggle: ROOT_SPANS_TOGGLE,
  pinnedFilters: [
    {
      id: 'agent',
      label: i18n.translate('agentTraces.queryBuilder.pinned.agent', { defaultMessage: 'Agent' }),
      field: 'attributes.gen_ai.agent.name',
    },
    {
      id: 'model',
      label: i18n.translate('agentTraces.queryBuilder.pinned.model', { defaultMessage: 'Model' }),
      field: 'attributes.gen_ai.request.model',
    },
  ],
  matchHint: i18n.translate('agentTraces.queryBuilder.matchHint', {
    defaultMessage:
      'Each filter matches individual spans, so the Traces tab lists the traces that contain a matching span.',
  }),
  scopes: [
    {
      id: 'all',
      label: i18n.translate('agentTraces.queryBuilder.scope.all', { defaultMessage: 'All' }),
      filters: [],
    },
    categoryScope(
      'agent',
      i18n.translate('agentTraces.queryBuilder.scope.agent', { defaultMessage: 'Agent' }),
      'AGENT'
    ),
    categoryScope(
      'llm',
      i18n.translate('agentTraces.queryBuilder.scope.llm', { defaultMessage: 'LLM' }),
      'LLM'
    ),
    categoryScope(
      'tool',
      i18n.translate('agentTraces.queryBuilder.scope.tool', { defaultMessage: 'Tool' }),
      'TOOL'
    ),
    categoryScope(
      'embeddings',
      i18n.translate('agentTraces.queryBuilder.scope.embeddings', { defaultMessage: 'Embeddings' }),
      'EMBEDDINGS'
    ),
    categoryScope(
      'retrieval',
      i18n.translate('agentTraces.queryBuilder.scope.retrieval', { defaultMessage: 'Retrieval' }),
      'RETRIEVAL'
    ),
  ],
  filterPresets: [
    {
      id: 'errors',
      label: i18n.translate('agentTraces.queryBuilder.filter.errors', {
        defaultMessage: 'Error status',
      }),
      description: i18n.translate('agentTraces.queryBuilder.filter.errorsDescription', {
        defaultMessage: 'status.code = 2 (error)',
      }),
      conditions: [{ field: 'status.code', operator: 'is', values: ['2'] }],
    },
    {
      id: 'errorType',
      label: i18n.translate('agentTraces.queryBuilder.filter.errorType', {
        defaultMessage: 'Has an error type',
      }),
      description: i18n.translate('agentTraces.queryBuilder.filter.errorTypeDescription', {
        defaultMessage: 'Has error.type',
      }),
      conditions: [{ field: 'attributes.error.type', operator: 'exists', values: [] }],
    },
    {
      id: 'failedToolCalls',
      label: i18n.translate('agentTraces.queryBuilder.filter.failedToolCalls', {
        defaultMessage: 'Failed tool calls',
      }),
      description: i18n.translate('agentTraces.queryBuilder.filter.failedToolCallsDescription', {
        defaultMessage: 'Tool operation with an error status',
      }),
      scopeId: 'tool',
      conditions: [{ field: 'status.code', operator: 'is', values: ['2'] }],
    },
    {
      id: 'failedModelCalls',
      label: i18n.translate('agentTraces.queryBuilder.filter.failedModelCalls', {
        defaultMessage: 'Failed model calls',
      }),
      description: i18n.translate('agentTraces.queryBuilder.filter.failedModelCallsDescription', {
        defaultMessage: 'LLM operation with an error status',
      }),
      scopeId: 'llm',
      conditions: [{ field: 'status.code', operator: 'is', values: ['2'] }],
    },
    {
      id: 'rateLimited',
      label: i18n.translate('agentTraces.queryBuilder.filter.rateLimited', {
        defaultMessage: 'Rate limited',
      }),
      description: i18n.translate('agentTraces.queryBuilder.filter.rateLimitedDescription', {
        defaultMessage: 'HTTP status = 429 from a provider',
      }),
      scopeId: 'client',
      conditions: [{ field: HTTP_STATUS, operator: 'is', values: ['429'], anyName: true }],
    },
    {
      id: 'cutOffByLength',
      label: i18n.translate('agentTraces.queryBuilder.filter.cutOffByLength', {
        defaultMessage: 'Cut off by length',
      }),
      description: i18n.translate('agentTraces.queryBuilder.filter.cutOffByLengthDescription', {
        defaultMessage: 'finish_reason = length (a truncated answer)',
      }),
      conditions: [
        {
          field: 'attributes.gen_ai.response.finish_reasons',
          operator: 'is',
          values: ['length'],
        },
      ],
    },
    {
      id: 'providerErrors4xx',
      label: i18n.translate('agentTraces.queryBuilder.filter.providerClientErrors', {
        defaultMessage: 'Provider errors',
      }),
      description: i18n.translate(
        'agentTraces.queryBuilder.filter.providerClientErrorsDescription',
        {
          defaultMessage: 'HTTP status ≥ 400 and < 500 from a provider',
        }
      ),
      // The Span kind row's own Client choice, so picking it sets that row instead of adding a
      // second kind filter that clashes with whatever the row already has.
      scopeId: 'client',
      conditions: [
        { field: HTTP_STATUS, operator: 'is_between', values: ['400', '500'], anyName: true },
      ],
    },
    {
      id: 'providerErrors5xx',
      label: i18n.translate('agentTraces.queryBuilder.filter.providerServerErrors', {
        defaultMessage: 'Provider faults',
      }),
      description: i18n.translate(
        'agentTraces.queryBuilder.filter.providerServerErrorsDescription',
        {
          defaultMessage: 'HTTP status ≥ 500 and < 600 from a provider',
        }
      ),
      scopeId: 'client',
      conditions: [
        { field: HTTP_STATUS, operator: 'is_between', values: ['500', '600'], anyName: true },
      ],
    },
    {
      id: 'slow',
      label: i18n.translate('agentTraces.queryBuilder.filter.slow', {
        defaultMessage: 'Slower than 5 seconds',
      }),
      description: i18n.translate('agentTraces.queryBuilder.filter.slowDescription', {
        defaultMessage: 'Duration ≥ 5s. Edit the value in the chip.',
      }),
      conditions: [
        { field: 'durationInNanos', operator: 'is_between', values: [FIVE_SECONDS_NS, ''] },
      ],
      valueEdit: {
        chipLabel: (value) =>
          i18n.translate('agentTraces.queryBuilder.filter.slowChip', {
            defaultMessage: 'Slower than {value}',
            values: { value },
          }),
        title: i18n.translate('agentTraces.queryBuilder.filter.slowTitle', {
          defaultMessage: 'Slower than',
        }),
        valueIndex: 0,
        options: DURATION_OPTIONS,
      },
    },
    {
      id: 'highTokenUsage',
      label: i18n.translate('agentTraces.queryBuilder.filter.highTokenUsage', {
        defaultMessage: 'High token usage',
      }),
      description: i18n.translate('agentTraces.queryBuilder.filter.highTokenUsageDescription', {
        defaultMessage: 'input_tokens ≥ 10k. Edit the value in the chip.',
      }),
      conditions: [
        {
          field: 'attributes.gen_ai.usage.input_tokens',
          operator: 'is_between',
          values: ['10000', ''],
        },
      ],
      valueEdit: {
        chipLabel: (value) =>
          i18n.translate('agentTraces.queryBuilder.filter.highTokenUsageChip', {
            defaultMessage: 'Input tokens ≥ {value}',
            values: { value },
          }),
        title: i18n.translate('agentTraces.queryBuilder.filter.highTokenUsageTitle', {
          defaultMessage: 'Input tokens at least',
        }),
        valueIndex: 0,
        options: [
          { value: '1000', label: '1k' },
          { value: '5000', label: '5k' },
          { value: '10000', label: '10k' },
          { value: '50000', label: '50k' },
          { value: '100000', label: '100k' },
        ],
      },
    },
    {
      id: 'inConversation',
      label: i18n.translate('agentTraces.queryBuilder.filter.inConversation', {
        defaultMessage: 'Part of a conversation',
      }),
      description: i18n.translate('agentTraces.queryBuilder.filter.inConversationDescription', {
        defaultMessage: 'Has a conversation ID',
      }),
      conditions: [{ field: 'attributes.gen_ai.conversation.id', operator: 'exists', values: [] }],
    },
    {
      id: 'usesTools',
      label: i18n.translate('agentTraces.queryBuilder.filter.usesTools', {
        defaultMessage: 'Tool calls',
      }),
      conditions: [{ field: 'attributes.gen_ai.tool.name', operator: 'exists', values: [] }],
    },
  ],
  measures: [
    {
      id: 'count',
      label: i18n.translate('agentTraces.queryBuilder.measure.spans', {
        defaultMessage: 'Span count',
      }),
      agg: { fn: 'count' },
    },
    {
      id: 'traces',
      label: i18n.translate('agentTraces.queryBuilder.measure.traces', {
        defaultMessage: 'Distinct traces',
      }),
      description: 'distinct_count(traceId)',
      agg: { fn: 'distinct_count', field: 'traceId' },
      requiresFields: ['traceId'],
    },
    {
      id: 'conversations',
      label: i18n.translate('agentTraces.queryBuilder.measure.conversations', {
        defaultMessage: 'Distinct conversations',
      }),
      description: 'distinct_count(attributes.gen_ai.conversation.id)',
      agg: { fn: 'distinct_count', field: 'attributes.gen_ai.conversation.id' },
      requiresFields: ['attributes.gen_ai.conversation.id'],
    },
    {
      id: 'inputTokens',
      label: i18n.translate('agentTraces.queryBuilder.measure.inputTokens', {
        defaultMessage: 'Input tokens',
      }),
      description: 'sum(attributes.gen_ai.usage.input_tokens)',
      agg: { fn: 'sum', field: 'attributes.gen_ai.usage.input_tokens' },
      requiresFields: ['attributes.gen_ai.usage.input_tokens'],
    },
    {
      id: 'outputTokens',
      label: i18n.translate('agentTraces.queryBuilder.measure.outputTokens', {
        defaultMessage: 'Output tokens',
      }),
      description: 'sum(attributes.gen_ai.usage.output_tokens)',
      agg: { fn: 'sum', field: 'attributes.gen_ai.usage.output_tokens' },
      requiresFields: ['attributes.gen_ai.usage.output_tokens'],
    },
    {
      id: 'totalTokens',
      label: i18n.translate('agentTraces.queryBuilder.measure.totalTokens', {
        defaultMessage: 'Total tokens',
      }),
      description: i18n.translate('agentTraces.queryBuilder.measure.totalTokensDescription', {
        defaultMessage: 'Input plus output tokens',
      }),
      agg: {
        fn: 'sum',
        field: 'total_tokens',
        alias: 'total_tokens',
        derive: {
          name: 'total_tokens',
          expression:
            'coalesce(`attributes.gen_ai.usage.input_tokens`, 0) + coalesce(`attributes.gen_ai.usage.output_tokens`, 0)',
        },
      },
      requiresFields: [
        'attributes.gen_ai.usage.input_tokens',
        'attributes.gen_ai.usage.output_tokens',
      ],
    },
    errorRateMeasure(
      i18n.translate('agentTraces.queryBuilder.measure.errorRate', { defaultMessage: 'Error rate' })
    ),
    latencyMeasure(
      'avgLatency',
      i18n.translate('agentTraces.queryBuilder.measure.avgLatency', {
        defaultMessage: 'Average latency',
      }),
      'avg'
    ),
    latencyMeasure(
      'p95Latency',
      i18n.translate('agentTraces.queryBuilder.measure.p95Latency', {
        defaultMessage: 'p95 latency',
      }),
      'percentile',
      95
    ),
  ],
  groupBySuggestions: [
    'attributes.gen_ai.agent.name',
    'attributes.gen_ai.request.model',
    'attributes.gen_ai.response.model',
    OPERATION,
    'attributes.gen_ai.provider.name',
    'attributes.gen_ai.tool.name',
    'status.code',
    'attributes.error.type',
  ],
  fieldPriority: [
    OPERATION,
    'attributes.gen_ai.agent.name',
    'attributes.gen_ai.request.model',
    'attributes.gen_ai.response.model',
    'attributes.gen_ai.provider.name',
    'attributes.gen_ai.tool.name',
    'attributes.gen_ai.conversation.id',
    'status.code',
    'durationInNanos',
    'traceId',
  ],
  durationFields: ['durationInNanos'],
  fieldLabels: {
    [OPERATION]: i18n.translate('agentTraces.queryBuilder.field.operation', {
      defaultMessage: 'AI operation',
    }),
    'attributes.gen_ai.agent.name': i18n.translate('agentTraces.queryBuilder.field.agent', {
      defaultMessage: 'Agent',
    }),
    'attributes.gen_ai.request.model': i18n.translate('agentTraces.queryBuilder.field.model', {
      defaultMessage: 'Model',
    }),
    'attributes.gen_ai.response.model': i18n.translate(
      'agentTraces.queryBuilder.field.responseModel',
      { defaultMessage: 'Response model' }
    ),
    'attributes.gen_ai.provider.name': i18n.translate('agentTraces.queryBuilder.field.provider', {
      defaultMessage: 'Provider',
    }),
    'attributes.gen_ai.tool.name': i18n.translate('agentTraces.queryBuilder.field.tool', {
      defaultMessage: 'Tool',
    }),
    'attributes.gen_ai.conversation.id': i18n.translate(
      'agentTraces.queryBuilder.field.conversation',
      { defaultMessage: 'Conversation' }
    ),
    'attributes.gen_ai.usage.input_tokens': i18n.translate(
      'agentTraces.queryBuilder.field.inputTokens',
      { defaultMessage: 'Input tokens' }
    ),
    'attributes.gen_ai.usage.output_tokens': i18n.translate(
      'agentTraces.queryBuilder.field.outputTokens',
      { defaultMessage: 'Output tokens' }
    ),
    'status.code': i18n.translate('agentTraces.queryBuilder.field.statusCode', {
      defaultMessage: 'Status code',
    }),
    durationInNanos: i18n.translate('agentTraces.queryBuilder.field.duration', {
      defaultMessage: 'Duration',
    }),
    duration_ms: i18n.translate('agentTraces.queryBuilder.field.durationMs', {
      defaultMessage: 'Duration (ms)',
    }),
    traceId: i18n.translate('agentTraces.queryBuilder.field.traceId', {
      defaultMessage: 'Trace ID',
    }),
    kind: i18n.translate('agentTraces.queryBuilder.field.kind', { defaultMessage: 'Span kind' }),
    'attributes.error.type': i18n.translate('agentTraces.queryBuilder.field.errorType', {
      defaultMessage: 'Error type',
    }),
    'attributes.http.response.status_code': i18n.translate(
      'agentTraces.queryBuilder.field.httpResponseStatus',
      { defaultMessage: 'HTTP status code' }
    ),
    'attributes.http.status_code': i18n.translate('agentTraces.queryBuilder.field.httpStatus', {
      defaultMessage: 'HTTP status code',
    }),
  },
};
