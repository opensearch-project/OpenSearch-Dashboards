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

  it('offers HTTP errors, 4xx and 5xx on either OpenTelemetry name of the status', () => {
    const resolved = resolveFilterPresets(TRACES_PROFILE.filterPresets, [
      'attributes.http.status_code',
      'attributes.http.response.status_code',
    ]).filter((r) => /Errors$|errors$/i.test(r.preset.id) && r.preset.id.startsWith('http'));
    expect(resolved).toHaveLength(1);
    expect(resolved[0].filters[0]).toMatchObject({
      field: 'attributes.http.response.status_code',
      alternates: ['attributes.http.status_code'],
      values: ['400', '600'],
    });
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
    const errors = resolveFilterPresets(local.filterPresets, ['serviceName', 'statusCode']).find(
      (r) => r.preset.id === 'errors'
    );
    expect(errors?.filters[0].field).toBe('statusCode');
  });
});
