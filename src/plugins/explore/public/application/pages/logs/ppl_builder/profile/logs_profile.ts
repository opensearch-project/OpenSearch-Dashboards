/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { i18n } from '@osd/i18n';
import { BuilderProfile, ProfileFilterPreset } from './types';
import { HTTP_STATUS } from './traces_profile';

/** OTel severity numbers: 1-4 trace, 5-8 debug, 9-12 info, 13-16 warn, 17-20 error, 21-24 fatal. */
const SEVERITY = 'severityNumber';
/** The level as text, which a log can carry with or without the number. */
const LEVEL_TEXT = 'severityText';

/** Other fields that carry the level as text, when a pipeline fills those and not `severityText`. */
const LEVEL_TEXT_ALIASES = ['level', 'log.level'];

/**
 * A level told by its text, by another text field, or by its OTel number: any one is enough, and a
 * dataset with only one of them still gets the filter.
 */
const levelCondition = (
  levels: string[],
  range: [string, string],
  // For "not these levels", as in hiding debug: text that is not one of them, or a number above.
  exclude = false
): ProfileFilterPreset['conditions'][number] => {
  const values = levelText(levels);
  const operator = exclude ? 'is_not_one_of' : 'is_one_of';
  return {
    field: LEVEL_TEXT,
    operator,
    values,
    orWith: [
      { field: LEVEL_TEXT_ALIASES, operator, values },
      { field: SEVERITY, operator: 'is_between', values: range },
    ],
  };
};

/** Each level spelled the ways logs spell it: ERROR, Error and error. */
const levelText = (levels: string[]): string[] =>
  levels.flatMap((level) => [
    level.toUpperCase(),
    `${level[0].toUpperCase()}${level.slice(1)}`,
    level,
  ]);
const SERVICE = 'resource.attributes.service.name';
const EXCEPTION = 'attributes.exception.type';
const STACKTRACE = 'attributes.exception.stacktrace';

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
  summary: {
    everything: i18n.translate('explore.logsBuilder.summary.everything', {
      defaultMessage: 'All logs',
    }),
    items: i18n.translate('explore.logsBuilder.summary.items', { defaultMessage: 'Logs' }),
  },
  scopeLabel: i18n.translate('explore.logsBuilder.scopeLabel', { defaultMessage: 'Logs' }),
  scopes: [{ id: 'all', label: 'All', filters: [] }],
  filterPresets: [
    {
      id: 'errors',
      label: i18n.translate('explore.logsBuilder.filter.errors', { defaultMessage: 'Errors' }),
      description: i18n.translate('explore.logsBuilder.filter.errorsDescription', {
        defaultMessage: 'OTel severity ≥ 17 (error, fatal)',
      }),
      conditions: [levelCondition(['error', 'fatal', 'critical'], ['17', ''])],
    },
    {
      id: 'warnings',
      label: i18n.translate('explore.logsBuilder.filter.warnings', {
        defaultMessage: 'Warnings',
      }),
      description: i18n.translate('explore.logsBuilder.filter.warningsDescription', {
        defaultMessage: 'OTel severity ≥ 13 and < 17',
      }),
      conditions: [levelCondition(['warn', 'warning'], ['13', '17'])],
    },
    {
      id: 'warningsAndAbove',
      label: i18n.translate('explore.logsBuilder.filter.warningsAndAbove', {
        defaultMessage: 'Warnings and errors',
      }),
      description: i18n.translate('explore.logsBuilder.filter.warningsAndAboveDescription', {
        defaultMessage: 'OTel severity ≥ 13',
      }),
      conditions: [levelCondition(['warn', 'warning', 'error', 'fatal', 'critical'], ['13', ''])],
    },
    {
      id: 'hasTrace',
      label: i18n.translate('explore.logsBuilder.filter.hasTrace', {
        defaultMessage: 'Linked to a trace',
      }),
      description: i18n.translate('explore.logsBuilder.filter.hasTraceDescription', {
        defaultMessage: 'Has a traceId',
      }),
      conditions: [
        { field: 'traceId', operator: 'exists', values: [] },
        // Data Prepper writes an empty string, not null, for a log with no trace.
        { field: 'traceId', operator: 'is_not', values: [''] },
      ],
    },
    {
      id: 'hasException',
      label: i18n.translate('explore.logsBuilder.filter.hasException', {
        defaultMessage: 'With an exception',
      }),
      description: i18n.translate('explore.logsBuilder.filter.hasExceptionDescription', {
        defaultMessage: 'Has exception.type',
      }),
      conditions: [{ field: EXCEPTION, operator: 'exists', values: [] }],
    },
    {
      id: 'hasStackTrace',
      label: i18n.translate('explore.logsBuilder.filter.hasStackTrace', {
        defaultMessage: 'With a stack trace',
      }),
      description: i18n.translate('explore.logsBuilder.filter.hasStackTraceDescription', {
        defaultMessage: 'Has exception.stacktrace',
      }),
      conditions: [{ field: STACKTRACE, operator: 'exists', values: [] }],
    },
    {
      id: 'fatal',
      label: i18n.translate('explore.logsBuilder.filter.fatal', { defaultMessage: 'Fatal' }),
      description: i18n.translate('explore.logsBuilder.filter.fatalDescription', {
        defaultMessage: 'OTel severity ≥ 21',
      }),
      conditions: [levelCondition(['fatal', 'critical'], ['21', ''])],
    },
    {
      id: 'hideDebug',
      label: i18n.translate('explore.logsBuilder.filter.hideDebug', {
        defaultMessage: 'Hide debug and trace',
      }),
      description: i18n.translate('explore.logsBuilder.filter.hideDebugDescription', {
        defaultMessage: 'OTel severity ≥ 9 (not debug, trace)',
      }),
      conditions: [levelCondition(['debug', 'trace'], ['9', ''], true)],
    },
    {
      id: 'httpClientErrors',
      label: i18n.translate('explore.logsBuilder.filter.httpClientErrors', {
        defaultMessage: 'HTTP errors',
      }),
      description: i18n.translate('explore.logsBuilder.filter.httpClientErrorsDescription', {
        defaultMessage: 'HTTP status ≥ 400 and < 500',
      }),
      conditions: [
        { field: HTTP_STATUS, operator: 'is_between', values: ['400', '500'], anyName: true },
      ],
    },
    {
      id: 'httpServerErrors',
      label: i18n.translate('explore.logsBuilder.filter.httpServerErrors', {
        defaultMessage: 'HTTP faults',
      }),
      description: i18n.translate('explore.logsBuilder.filter.httpServerErrorsDescription', {
        defaultMessage: 'HTTP status ≥ 500 and < 600',
      }),
      conditions: [
        { field: HTTP_STATUS, operator: 'is_between', values: ['500', '600'], anyName: true },
      ],
    },
  ],
  pinnedFilters: [
    {
      id: 'service',
      label: i18n.translate('explore.logsBuilder.pinned.service', { defaultMessage: 'Service' }),
      field: SERVICE,
    },
    {
      // The level as the data spells it (Error, ERROR), so the choices are the ones that exist.
      id: 'severity',
      label: i18n.translate('explore.logsBuilder.pinned.severity', {
        defaultMessage: 'Severity',
      }),
      field: LEVEL_TEXT,
    },
  ],
  measures: [
    {
      id: 'count',
      label: i18n.translate('explore.logsBuilder.measure.count', { defaultMessage: 'Log count' }),
      agg: { fn: 'count' },
    },
    {
      id: 'errorRate',
      label: i18n.translate('explore.logsBuilder.measure.errorRate', {
        defaultMessage: 'Error rate',
      }),
      description: i18n.translate('explore.logsBuilder.measure.errorRateDescription', {
        defaultMessage: 'Percent of logs with OTel severity ≥ 17',
      }),
      agg: {
        fn: 'avg',
        field: 'error_pct',
        alias: 'error_rate_pct',
        derive: { name: 'error_pct', expression: `if(\`${SEVERITY}\` >= 17, 100.0, 0.0)` },
      },
      requiresFields: [SEVERITY],
    },
  ],
  groupBySuggestions: [
    SERVICE,
    SEVERITY,
    'severityText',
    'resource.attributes.k8s.namespace.name',
    'resource.attributes.k8s.pod.name',
    'resource.attributes.k8s.deployment.name',
    'resource.attributes.service.version',
    'resource.attributes.deployment.environment.name',
    'resource.attributes.deployment.environment',
    'instrumentationScope.name',
    'resource.attributes.host.name',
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
