/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { i18n } from '@osd/i18n';
import { BuilderProfile } from './types';

/** OpenTelemetry severity numbers: 1-4 trace, 5-8 debug, 9-12 info, 13-16 warn, 17-20 error, 21-24 fatal. */
const SEVERITY = 'severityNumber';
const SERVICE = 'resource.attributes.service.name';
const EXCEPTION = 'attributes.exception.type';

/**
 * How the visual query builder is curated for logs: the quick filters people reach for first (a
 * level, a trace, an exception), and the fields worth grouping by. Logs keep the general
 * aggregation list, so there are no curated metrics and no scopes.
 */
export const LOGS_PROFILE: BuilderProfile = {
  id: 'logs',
  searchPlaceholder: i18n.translate('explore.logsBuilder.searchPlaceholder', {
    defaultMessage: 'Search logs: a message, service, trace ID or any text',
  }),
  scopeLabel: i18n.translate('explore.logsBuilder.scopeLabel', { defaultMessage: 'Logs' }),
  scopes: [{ id: 'all', label: 'All', filters: [] }],
  filterPresets: [
    {
      id: 'errors',
      label: i18n.translate('explore.logsBuilder.filter.errors', { defaultMessage: 'Errors' }),
      description: i18n.translate('explore.logsBuilder.filter.errorsDescription', {
        defaultMessage: 'Severity error or fatal (OpenTelemetry severity 17 and above)',
      }),
      conditions: [{ field: SEVERITY, operator: 'is_between', values: ['17', '25'] }],
    },
    {
      id: 'warnings',
      label: i18n.translate('explore.logsBuilder.filter.warnings', {
        defaultMessage: 'Warnings',
      }),
      description: i18n.translate('explore.logsBuilder.filter.warningsDescription', {
        defaultMessage: 'Severity warn (OpenTelemetry severity 13 to 16)',
      }),
      conditions: [{ field: SEVERITY, operator: 'is_between', values: ['13', '17'] }],
    },
    {
      id: 'warningsAndAbove',
      label: i18n.translate('explore.logsBuilder.filter.warningsAndAbove', {
        defaultMessage: 'Warnings and errors',
      }),
      description: i18n.translate('explore.logsBuilder.filter.warningsAndAboveDescription', {
        defaultMessage: 'Severity warn or higher (OpenTelemetry severity 13 and above)',
      }),
      conditions: [{ field: SEVERITY, operator: 'is_between', values: ['13', '25'] }],
    },
    {
      id: 'hasTrace',
      label: i18n.translate('explore.logsBuilder.filter.hasTrace', {
        defaultMessage: 'Linked to a trace',
      }),
      description: i18n.translate('explore.logsBuilder.filter.hasTraceDescription', {
        defaultMessage: 'Logs written inside a traced request, so they open in Traces',
      }),
      conditions: [{ field: 'traceId', operator: 'exists', values: [] }],
    },
    {
      id: 'hasException',
      label: i18n.translate('explore.logsBuilder.filter.hasException', {
        defaultMessage: 'With an exception',
      }),
      description: i18n.translate('explore.logsBuilder.filter.hasExceptionDescription', {
        defaultMessage: 'Logs that carry an exception type',
      }),
      conditions: [{ field: EXCEPTION, operator: 'exists', values: [] }],
    },
  ],
  // No curated metrics: Logs keep the general aggregation list.
  measures: [],
  groupBySuggestions: [
    SERVICE,
    SEVERITY,
    'severityText',
    'instrumentationScope.name',
    'resource.attributes.host.name',
    'resource.attributes.deployment.environment',
    EXCEPTION,
  ],
  fieldPriority: [SERVICE, SEVERITY, 'severityText', 'body', 'traceId', 'spanId'],
  fieldLabels: {
    [SERVICE]: i18n.translate('explore.logsBuilder.field.service', { defaultMessage: 'Service' }),
    [SEVERITY]: i18n.translate('explore.logsBuilder.field.severityNumber', {
      defaultMessage: 'Severity number',
    }),
    severityText: i18n.translate('explore.logsBuilder.field.severityText', {
      defaultMessage: 'Severity',
    }),
    body: i18n.translate('explore.logsBuilder.field.body', { defaultMessage: 'Message' }),
    [EXCEPTION]: i18n.translate('explore.logsBuilder.field.exception', {
      defaultMessage: 'Exception type',
    }),
  },
};
