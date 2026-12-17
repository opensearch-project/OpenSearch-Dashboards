/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { i18n } from '@osd/i18n';
import { Aggregation } from '../types';
import { BuilderProfile, ProfileMeasure, ProfileScope } from './types';

const ONE_SECOND_NS = '1000000000';

/** The durations a "slower than" chip offers, in nanoseconds. */
export const DURATION_OPTIONS = [
  { value: '250000000', label: '250ms' },
  { value: '500000000', label: '500ms' },
  { value: ONE_SECOND_NS, label: '1s' },
  { value: '2000000000', label: '2s' },
  { value: '5000000000', label: '5s' },
  { value: '10000000000', label: '10s' },
];

/** Every spelling of an OpenTelemetry span kind: Data Prepper, bare, and the collector exporter. */
export const spanKindValues = (kind: string): string[] => [
  `SPAN_KIND_${kind.toUpperCase()}`,
  kind.toUpperCase(),
  `${kind[0].toUpperCase()}${kind.slice(1).toLowerCase()}`,
];

export const kindScope = (id: string, label: string): ProfileScope => ({
  id,
  label,
  filters: [{ field: 'kind', operator: 'is_one_of', values: spanKindValues(id) }],
  requiresFields: ['kind'],
});

/** Root spans only: a span with no parent. Shared, with its label, by the profiles that offer it. */
export const ROOT_SPANS_TOGGLE: NonNullable<BuilderProfile['structuralToggle']> = {
  label: i18n.translate('explore.tracesBuilder.rootSpans', { defaultMessage: 'Root spans' }),
  includedLabel: i18n.translate('explore.tracesBuilder.rootSpansIncluded', {
    defaultMessage: 'Included',
  }),
  onlyLabel: i18n.translate('explore.tracesBuilder.rootSpansOnly', { defaultMessage: 'Only' }),
  summary: i18n.translate('explore.tracesBuilder.rootOnly', { defaultMessage: 'Root only' }),
  filter: { field: 'parentSpanId', operator: 'is', values: [''] },
  requiresFields: ['parentSpanId'],
};

/** The span kinds, as one row of choices. */
export const spanKindScopes: ProfileScope[] = [
  {
    id: 'all',
    label: i18n.translate('explore.tracesBuilder.scope.all', { defaultMessage: 'All' }),
    filters: [],
  },
  kindScope(
    'server',
    i18n.translate('explore.tracesBuilder.scope.server', { defaultMessage: 'Server' })
  ),
  kindScope(
    'client',
    i18n.translate('explore.tracesBuilder.scope.client', { defaultMessage: 'Client' })
  ),
  kindScope(
    'producer',
    i18n.translate('explore.tracesBuilder.scope.producer', { defaultMessage: 'Producer' })
  ),
  kindScope(
    'consumer',
    i18n.translate('explore.tracesBuilder.scope.consumer', { defaultMessage: 'Consumer' })
  ),
  kindScope(
    'internal',
    i18n.translate('explore.tracesBuilder.scope.internal', { defaultMessage: 'Internal' })
  ),
];

/** A latency measure in milliseconds: the data holds nanoseconds, which charts show as raw digits. */
export const latencyMeasure = (
  id: string,
  label: string,
  fn: Aggregation['fn'],
  percentile?: number
): ProfileMeasure => ({
  id,
  label,
  description: i18n.translate('explore.profileBuilder.latencyMeasureDescription', {
    defaultMessage: 'In milliseconds',
  }),
  agg: {
    fn,
    field: 'duration_ms',
    alias: `${id.replace('Latency', '')}_latency_ms`,
    ...(percentile ? { percentile } : {}),
    derive: { name: 'duration_ms', expression: 'durationInNanos / 1000000.0' },
  },
  requiresFields: ['durationInNanos'],
});

/** The share of spans with an error status, 0 to 100: the average of a 100-or-0 field. */
export const errorRateMeasure = (label: string): ProfileMeasure => ({
  id: 'errorRate',
  label,
  description: i18n.translate('explore.profileBuilder.errorRateDescription', {
    defaultMessage: 'Percent of spans with an error status',
  }),
  agg: {
    fn: 'avg',
    field: 'error_pct',
    alias: 'error_rate_pct',
    derive: { name: 'error_pct', expression: 'if(`status.code` = 2, 100.0, 0.0)' },
  },
  requiresFields: ['status.code'],
});

const DB = ['attributes.db.system.name', 'attributes.db.system'];
const MESSAGING = ['attributes.messaging.system.name', 'attributes.messaging.system'];
/** The HTTP status under OpenTelemetry's current and older name; a dataset can carry either or both. */
export const HTTP_STATUS = ['attributes.http.response.status_code', 'attributes.http.status_code'];

export const TRACES_PROFILE: BuilderProfile = {
  id: 'traces',
  searchPlaceholder: i18n.translate('explore.tracesBuilder.searchPlaceholder', {
    defaultMessage: 'Search spans: a service, operation, trace ID or any text',
  }),
  summary: {
    everything: i18n.translate('explore.tracesBuilder.summary.everything', {
      defaultMessage: 'All spans',
    }),
    items: i18n.translate('explore.tracesBuilder.summary.items', { defaultMessage: 'Spans' }),
  },
  scopeLabel: i18n.translate('explore.tracesBuilder.scopeLabel', { defaultMessage: 'Span kind' }),
  pinnedFilters: [
    {
      id: 'service',
      label: i18n.translate('explore.tracesBuilder.pinned.service', { defaultMessage: 'Service' }),
      field: 'resource.attributes.service.name',
    },
    {
      id: 'spanName',
      label: i18n.translate('explore.tracesBuilder.pinned.spanName', {
        defaultMessage: 'Span name',
      }),
      field: 'name',
    },
    {
      id: 'status',
      label: i18n.translate('explore.tracesBuilder.pinned.status', { defaultMessage: 'Status' }),
      field: 'status.code',
      options: [
        {
          value: '2',
          label: i18n.translate('explore.tracesBuilder.status.error', { defaultMessage: 'Error' }),
        },
        {
          value: '1',
          label: i18n.translate('explore.tracesBuilder.status.ok', { defaultMessage: 'Ok' }),
        },
        {
          value: '0',
          label: i18n.translate('explore.tracesBuilder.status.unset', { defaultMessage: 'Unset' }),
        },
      ],
    },
  ],
  matchHint: i18n.translate('explore.tracesBuilder.matchHint', {
    defaultMessage: 'Each filter matches individual spans, not whole traces.',
  }),
  scopes: spanKindScopes,
  structuralToggle: ROOT_SPANS_TOGGLE,
  filterPresets: [
    {
      id: 'failedRequests',
      label: i18n.translate('explore.tracesBuilder.filter.failedRequests', {
        defaultMessage: 'Failed requests',
      }),
      description: i18n.translate('explore.tracesBuilder.filter.failedRequestsDescription', {
        defaultMessage: 'Error status, or HTTP status ≥ 500 and < 600',
      }),
      // Either: a span can fail by its own status or by the status of the response it carries.
      conditions: [
        {
          field: 'status.code',
          operator: 'is',
          values: ['2'],
          orWith: HTTP_STATUS.map((name) => ({
            field: name,
            operator: 'is_between' as const,
            values: ['500', '600'],
          })),
        },
      ],
    },
    {
      id: 'httpErrors',
      label: i18n.translate('explore.tracesBuilder.filter.httpErrors', {
        defaultMessage: 'Errors and faults',
      }),
      description: i18n.translate('explore.tracesBuilder.filter.httpErrorsDescription', {
        defaultMessage: 'Error status, or HTTP status ≥ 400 and < 600',
      }),
      // Anything marked as an error, or with a 4xx or 5xx: a gRPC or internal span has the first
      // and no HTTP code at all.
      conditions: [
        {
          field: 'status.code',
          operator: 'is',
          values: ['2'],
          orWith: HTTP_STATUS.map((name) => ({
            field: name,
            operator: 'is_between' as const,
            values: ['400', '600'],
          })),
        },
      ],
    },
    {
      id: 'clientErrors',
      label: i18n.translate('explore.tracesBuilder.filter.clientErrors', {
        defaultMessage: 'HTTP errors',
      }),
      description: i18n.translate('explore.tracesBuilder.filter.clientErrorsDescription', {
        defaultMessage:
          'HTTP status ≥ 400 and < 500. Server spans stay Unset, so Status misses them',
      }),
      conditions: [
        { field: HTTP_STATUS, operator: 'is_between', values: ['400', '500'], anyName: true },
      ],
    },
    {
      id: 'serverErrors',
      label: i18n.translate('explore.tracesBuilder.filter.serverErrors', {
        defaultMessage: 'HTTP faults',
      }),
      description: i18n.translate('explore.tracesBuilder.filter.serverErrorsDescription', {
        defaultMessage: 'HTTP status ≥ 500 and < 600',
      }),
      conditions: [
        { field: HTTP_STATUS, operator: 'is_between', values: ['500', '600'], anyName: true },
      ],
    },
    {
      id: 'throttled',
      label: i18n.translate('explore.tracesBuilder.filter.throttled', {
        defaultMessage: 'Throttled',
      }),
      description: i18n.translate('explore.tracesBuilder.filter.throttledDescription', {
        defaultMessage: 'HTTP status = 429',
      }),
      conditions: [{ field: HTTP_STATUS, operator: 'is', values: ['429'], anyName: true }],
    },
    {
      id: 'errorType',
      label: i18n.translate('explore.tracesBuilder.filter.errorType', {
        defaultMessage: 'Has an error type',
      }),
      description: i18n.translate('explore.tracesBuilder.filter.errorTypeDescription', {
        defaultMessage: 'Has error.type',
      }),
      conditions: [{ field: 'attributes.error.type', operator: 'exists', values: [] }],
    },
    {
      id: 'slow',
      label: i18n.translate('explore.tracesBuilder.filter.slow', {
        defaultMessage: 'Slower than 1 second',
      }),
      description: i18n.translate('explore.tracesBuilder.filter.slowDescription', {
        defaultMessage: 'Duration ≥ 1s. Edit the value in the chip.',
      }),
      conditions: [
        { field: 'durationInNanos', operator: 'is_between', values: [ONE_SECOND_NS, ''] },
      ],
      valueEdit: {
        chipLabel: (value) =>
          i18n.translate('explore.tracesBuilder.filter.slowChip', {
            defaultMessage: 'Slower than {value}',
            values: { value },
          }),
        title: i18n.translate('explore.tracesBuilder.filter.slowTitle', {
          defaultMessage: 'Slower than',
        }),
        valueIndex: 0,
        options: DURATION_OPTIONS,
      },
    },
    {
      id: 'externalCalls',
      label: i18n.translate('explore.tracesBuilder.filter.externalCalls', {
        defaultMessage: 'External calls',
      }),
      description: i18n.translate('explore.tracesBuilder.filter.externalCallsDescription', {
        defaultMessage: 'Client calls to another host or service, not a database',
      }),
      scopeId: 'client',
      conditions: [
        {
          field: ['attributes.server.address', 'attributes.peer.service', 'attributes.url.full'],
          operator: 'exists',
          values: [],
          anyName: true,
        },
        { field: DB, operator: 'not_exists', values: [], anyName: true, optional: true },
      ],
    },
    {
      id: 'databaseCalls',
      label: i18n.translate('explore.tracesBuilder.filter.databaseCalls', {
        defaultMessage: 'Database calls',
      }),
      conditions: [{ field: DB, operator: 'exists', values: [], anyName: true }],
    },
    {
      id: 'messaging',
      label: i18n.translate('explore.tracesBuilder.filter.messaging', {
        defaultMessage: 'Messaging',
      }),
      description: i18n.translate('explore.tracesBuilder.filter.messagingDescription', {
        defaultMessage: 'Spans that publish to or consume from a message broker',
      }),
      conditions: [{ field: MESSAGING, operator: 'exists', values: [], anyName: true }],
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
    errorRateMeasure(
      i18n.translate('explore.tracesBuilder.measure.errorRate', { defaultMessage: 'Error rate' })
    ),
    latencyMeasure(
      'avgLatency',
      i18n.translate('explore.tracesBuilder.measure.avgLatency', {
        defaultMessage: 'Average latency',
      }),
      'avg'
    ),
    latencyMeasure(
      'p50Latency',
      i18n.translate('explore.tracesBuilder.measure.p50Latency', {
        defaultMessage: 'Median latency (p50)',
      }),
      'percentile',
      50
    ),
    latencyMeasure(
      'p95Latency',
      i18n.translate('explore.tracesBuilder.measure.p95Latency', { defaultMessage: 'p95 latency' }),
      'percentile',
      95
    ),
    latencyMeasure(
      'p99Latency',
      i18n.translate('explore.tracesBuilder.measure.p99Latency', { defaultMessage: 'p99 latency' }),
      'percentile',
      99
    ),
    latencyMeasure(
      'maxLatency',
      i18n.translate('explore.tracesBuilder.measure.maxLatency', { defaultMessage: 'Max latency' }),
      'max'
    ),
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
    ...HTTP_STATUS,
    'attributes.http.route',
    'attributes.http.request.method',
    'attributes.server.address',
    'attributes.peer.service',
    ...DB,
    ...MESSAGING,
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
    ...HTTP_STATUS,
  ],
  durationFields: ['durationInNanos'],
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
    duration_ms: i18n.translate('explore.tracesBuilder.field.durationMs', {
      defaultMessage: 'Duration (ms)',
    }),
    traceId: i18n.translate('explore.tracesBuilder.field.traceId', { defaultMessage: 'Trace ID' }),
    spanId: i18n.translate('explore.tracesBuilder.field.spanId', { defaultMessage: 'Span ID' }),
    parentSpanId: i18n.translate('explore.tracesBuilder.field.parentSpanId', {
      defaultMessage: 'Parent span ID',
    }),
    'attributes.http.status_code': i18n.translate('explore.tracesBuilder.field.httpStatus', {
      defaultMessage: 'HTTP status code',
    }),
    'attributes.http.response.status_code': i18n.translate(
      'explore.tracesBuilder.field.httpResponseStatus',
      { defaultMessage: 'HTTP status code' }
    ),
    'attributes.http.route': i18n.translate('explore.tracesBuilder.field.httpRoute', {
      defaultMessage: 'HTTP route',
    }),
    'attributes.http.request.method': i18n.translate('explore.tracesBuilder.field.httpMethod', {
      defaultMessage: 'HTTP method',
    }),
    'attributes.server.address': i18n.translate('explore.tracesBuilder.field.serverAddress', {
      defaultMessage: 'Server address',
    }),
    'attributes.url.full': i18n.translate('explore.tracesBuilder.field.urlFull', {
      defaultMessage: 'URL',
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
