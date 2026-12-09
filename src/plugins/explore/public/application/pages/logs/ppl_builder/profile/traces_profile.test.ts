/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { buildPPL } from '../build_ppl';
import { parsePPL } from '../parse_ppl';
import { emptyState } from '../types';
import { activeScopeId, applyScope, localizeProfile, resolveFilterPresets } from './resolve';
import { spanKindValues } from './traces_profile';
import { TRACES_PROFILE } from './index';

const EVERY_FIELD = [
  ...new Set([
    ...TRACES_PROFILE.groupBySuggestions,
    ...TRACES_PROFILE.fieldPriority,
    ...TRACES_PROFILE.filterPresets.flatMap((p) =>
      p.conditions.flatMap((c) => (Array.isArray(c.field) ? c.field : [c.field]))
    ),
    ...TRACES_PROFILE.measures.flatMap((m) => m.requiresFields ?? []),
    'kind',
    'parentSpanId',
  ]),
];

describe('TRACES_PROFILE', () => {
  it('matches a span kind however the data writes it', () => {
    expect(spanKindValues('server')).toEqual(['SPAN_KIND_SERVER', 'SERVER', 'Server']);
    const server = TRACES_PROFILE.scopes.find((scope) => scope.id === 'server');
    expect(server?.filters[0].values).toEqual(['SPAN_KIND_SERVER', 'SERVER', 'Server']);
  });

  it('has one scope for each OpenTelemetry span kind, and root spans apart from them', () => {
    expect(TRACES_PROFILE.scopes.map((scope) => scope.id)).toEqual([
      'all',
      'server',
      'client',
      'producer',
      'consumer',
      'internal',
    ]);
    expect(TRACES_PROFILE.structuralToggle?.filter).toEqual({
      field: 'parentSpanId',
      operator: 'is',
      values: [''],
    });
  });

  it('leads with an unscoped "all" and a request count with a stable id', () => {
    expect(TRACES_PROFILE.scopes[0].filters).toEqual([]);
    expect(TRACES_PROFILE.measures[0]).toMatchObject({ id: 'count', agg: { fn: 'count' } });
  });

  it('keeps the chosen scope across a Builder -> Code -> Builder round trip', () => {
    TRACES_PROFILE.scopes.forEach((scope) => {
      const state = applyScope(TRACES_PROFILE.scopes, [], scope.id);
      const reparsed = parsePPL(buildPPL({ ...emptyState(), filters: state }));
      expect(reparsed.canBuild).toBe(true);
      expect(activeScopeId(TRACES_PROFILE.scopes, reparsed.state.filters)).toBe(scope.id);
    });
  });

  it('turns every quick filter into a query the builder reads back as the same filters', () => {
    resolveFilterPresets(TRACES_PROFILE.filterPresets, EVERY_FIELD).forEach(
      ({ preset, filters, missingFields }) => {
        expect(missingFields).toBeUndefined();
        const state = {
          ...emptyState(),
          filters: filters.map((shape, i) => ({ id: `f${i}`, ...shape })),
        };
        const parsed = parsePPL(buildPPL(state));
        expect(parsed.canBuild).toBe(true);
        expect(parsed.state.filters.map(({ id, ...rest }) => rest)).toEqual(
          state.filters.map(({ id, ...rest }) => rest)
        );
        expect(preset.id).toBeTruthy();
      }
    );
  });

  it('turns every measure into a query the builder reads back', () => {
    TRACES_PROFILE.measures.forEach((measure) => {
      const state = {
        ...emptyState(),
        aggregations: [{ id: 'm', fn: 'count' as const, ...measure.agg }],
        groupBy: { fields: [TRACES_PROFILE.groupBySuggestions[0]] },
      };
      const query = buildPPL(state);
      const parsed = parsePPL(query);
      expect(parsed.canBuild).toBe(true);
      expect(buildPPL(parsed.state)).toBe(query);
    });
  });

  it('reports latency in milliseconds, under its own column name', () => {
    const p95 = TRACES_PROFILE.measures.find((measure) => measure.id === 'p95Latency');
    expect(
      buildPPL({ ...emptyState(), aggregations: [{ id: 'm', fn: 'count', ...p95?.agg }] })
    ).toBe(
      '| eval duration_ms = durationInNanos / 1000000.0 | stats percentile(duration_ms, 95) as p95_latency_ms'
    );
  });

  it('measures the error rate as the average of a 100-or-0 field', () => {
    const errorRate = TRACES_PROFILE.measures.find((measure) => measure.id === 'errorRate');
    expect(
      buildPPL({ ...emptyState(), aggregations: [{ id: 'm', fn: 'count', ...errorRate?.agg }] })
    ).toBe(
      '| eval error_pct = if(`status.code` = 2, 100.0, 0.0) | stats avg(error_pct) as error_rate_pct'
    );
  });

  it('sets the client scope for external calls, so the two never contradict', () => {
    const external = TRACES_PROFILE.filterPresets.find((preset) => preset.id === 'externalCalls');
    expect(external?.scopeId).toBe('client');
    expect(TRACES_PROFILE.scopes.some((scope) => scope.id === external?.scopeId)).toBe(true);
  });

  it('offers HTTP errors (4xx) and faults (5xx) on either OpenTelemetry name of the status', () => {
    const names = ['attributes.http.status_code', 'attributes.http.response.status_code'];
    const resolved = resolveFilterPresets(TRACES_PROFILE.filterPresets, names);
    const byId = (id: string) => resolved.find((r) => r.preset.id === id);
    expect(byId('clientErrors')?.preset.label).toBe('HTTP errors');
    expect(byId('serverErrors')?.preset.label).toBe('HTTP faults');
    expect(byId('clientErrors')?.filters[0]).toMatchObject({
      field: 'attributes.http.response.status_code',
      alternates: ['attributes.http.status_code'],
      values: ['400', '500'],
    });
    expect(byId('serverErrors')?.filters[0].values).toEqual(['500', '600']);
  });

  it('has Errors and faults catch anything marked as an error as well as any 4xx or 5xx', () => {
    const fields = [
      'status.code',
      'attributes.http.response.status_code',
      'attributes.http.status_code',
    ];
    const combined = resolveFilterPresets(TRACES_PROFILE.filterPresets, fields).find(
      (r) => r.preset.id === 'httpErrors'
    )?.filters[0];
    // A gRPC or internal span is an error by its status and has no HTTP code at all.
    expect(combined).toMatchObject({ field: 'status.code', operator: 'is', values: ['2'] });
    expect(combined?.orWith?.map((other) => [other.field, other.values])).toEqual([
      ['attributes.http.response.status_code', ['400', '600']],
      ['attributes.http.status_code', ['400', '600']],
    ]);
  });

  it('matches external calls on every name for a peer, and excludes every name for a database', () => {
    const [external] = resolveFilterPresets(
      TRACES_PROFILE.filterPresets.filter((preset) => preset.id === 'externalCalls'),
      [
        'kind',
        'attributes.server.address',
        'attributes.peer.service',
        'attributes.db.system',
        'attributes.db.system.name',
      ]
    );
    expect(external.filters.map((f) => [f.field, f.alternates, f.operator])).toEqual([
      ['attributes.server.address', ['attributes.peer.service'], 'exists'],
      ['attributes.db.system.name', ['attributes.db.system'], 'not_exists'],
    ]);
  });

  it('still offers its presets on a Data Prepper index that names the signals differently', () => {
    const local = localizeProfile(TRACES_PROFILE, ['serviceName', 'statusCode', 'name', 'kind']);
    expect(local.groupBySuggestions).toContain('serviceName');
    expect(local.pinnedFilters?.map((pinned) => pinned.field)).toEqual([
      'serviceName',
      'name',
      'statusCode',
    ]);
  });
});

describe('a status held as text', () => {
  const fields = ['status.code', 'durationInNanos', 'resource.attributes.service.name'];
  const asText = (name: string) => (name === 'status.code' ? 'string' : 'number');
  const asNumber = () => 'number';

  it('lists the values the data has for the Status dropdown, not 2, 1 and 0', () => {
    const text = localizeProfile(TRACES_PROFILE, fields, asText);
    expect(text.pinnedFilters?.find((p) => p.id === 'status')?.options).toBeUndefined();
    const numeric = localizeProfile(TRACES_PROFILE, fields, asNumber);
    expect(numeric.pinnedFilters?.find((p) => p.id === 'status')?.options?.[0].value).toBe('2');
  });

  it('counts an error by its text in the error rate, and by 2 for a number', () => {
    const rate = (type: (name: string) => string) =>
      localizeProfile(TRACES_PROFILE, fields, type).measures.find((m) => m.id === 'errorRate')?.agg
        .derive?.expression;
    expect(rate(asNumber)).toBe('if(`status.code` = 2, 100.0, 0.0)');
    const text = rate(asText);
    expect(text).toContain("`status.code` = 'ERROR'");
    expect(text).toContain("`status.code` = 'STATUS_CODE_ERROR'");
    expect(text).toContain(', 100.0, 0.0)');
    expect(text).not.toContain('= 2');
  });

  it('compares a preset on the numeric error as text too', () => {
    const profile = {
      ...TRACES_PROFILE,
      filterPresets: [
        {
          id: 'errors',
          label: 'Errors',
          conditions: [{ field: 'status.code', operator: 'is' as const, values: ['2'] }],
        },
      ],
    };
    const text = localizeProfile(profile, fields, asText).filterPresets[0].conditions[0];
    expect(text.operator).toBe('is_one_of');
    expect(text.values).toEqual(['ERROR', 'Error', 'error', 'STATUS_CODE_ERROR']);
    const numeric = localizeProfile(profile, fields, asNumber).filterPresets[0].conditions[0];
    expect(numeric).toMatchObject({ operator: 'is', values: ['2'] });
  });

  it('leaves the profile alone when the type is not known', () => {
    expect(localizeProfile(TRACES_PROFILE, fields).pinnedFilters?.[2].options).toBeDefined();
  });
});

describe('the quick filters a new user reaches for', () => {
  const fields = [
    'status.code',
    'attributes.http.response.status_code',
    'attributes.http.status_code',
    'attributes.error.type',
  ];
  const resolved = (id: string) =>
    resolveFilterPresets(TRACES_PROFILE.filterPresets, fields).find((r) => r.preset.id === id);

  it('has Failed requests: an error status, or an HTTP status of 500 and up, under either name', () => {
    const failed = resolved('failedRequests')?.filters[0];
    expect(failed).toMatchObject({ field: 'status.code', operator: 'is', values: ['2'] });
    expect(failed?.orWith?.map((other) => other.field)).toEqual([
      'attributes.http.response.status_code',
      'attributes.http.status_code',
    ]);
    const state = { ...emptyState(), filters: [{ id: 'f', ...failed! }] };
    const query = buildPPL(state);
    expect(query).toContain('`status.code` = 2 OR (');
    expect(query).toContain('`attributes.http.status_code` >= 500');
    // Code -> Builder keeps it one filter, not read as three.
    expect(parsePPL(query).state.filters).toHaveLength(1);
  });

  it('is still offered on a dataset with only one of the HTTP names, or none', () => {
    const only = resolveFilterPresets(TRACES_PROFILE.filterPresets, [
      'status.code',
      'attributes.http.status_code',
    ]).find((r) => r.preset.id === 'failedRequests');
    expect(only?.filters[0].orWith?.map((other) => other.field)).toEqual([
      'attributes.http.status_code',
    ]);
    const none = resolveFilterPresets(TRACES_PROFILE.filterPresets, ['status.code']).find(
      (r) => r.preset.id === 'failedRequests'
    );
    expect(none?.filters[0].orWith).toBeUndefined();
  });

  it('has Throttled (429) on either HTTP name, and Has an error type', () => {
    expect(resolved('throttled')?.filters[0]).toMatchObject({
      operator: 'is',
      values: ['429'],
      alternates: ['attributes.http.status_code'],
    });
    expect(resolved('errorType')?.filters[0]).toMatchObject({
      field: 'attributes.error.type',
      operator: 'exists',
    });
  });
});
