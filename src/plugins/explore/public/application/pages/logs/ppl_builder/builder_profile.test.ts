/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  AGENT_TRACES_PROFILE,
  TRACES_PROFILE,
  activeScopeId,
  applyScope,
  availableFor,
  prioritizeFields,
  appendSearchExpression,
  resolveFilterPresets,
  variantCandidates,
} from './builder_profile';
import { buildPPL } from './build_ppl';
import { parsePPL } from './parse_ppl';
import { WhereFilter, emptyState } from './types';

describe('builder profiles', () => {
  describe('prioritizeFields', () => {
    it('puts preferred fields that exist first and keeps the rest in order', () => {
      expect(prioritizeFields(['a', 'b', 'c', 'd'], ['d', 'x', 'b'])).toEqual(['d', 'b', 'a', 'c']);
    });
  });

  describe('availableFor', () => {
    it('keeps items whose required fields exist, and items that require none', () => {
      const items = [
        { id: 1 },
        { id: 2, requiresFields: ['a'] },
        { id: 3, requiresFields: ['a', 'z'] },
      ];
      expect(availableFor(items, ['a', 'b']).map((i) => i.id)).toEqual([1, 2]);
    });
  });

  describe('resolveFilterPresets', () => {
    const ids = (fields: string[]) =>
      resolveFilterPresets(TRACES_PROFILE.filterPresets, fields).map((r) => r.preset.id);

    it('offers HTTP 4xx / 5xx on either name OpenTelemetry has used for the status code', () => {
      expect(ids(['attributes.http.status_code'])).toEqual(['clientErrors', 'serverErrors']);
      expect(ids(['attributes.http.response.status_code'])).toEqual([
        'clientErrors',
        'serverErrors',
      ]);
    });

    it('offers one entry that matches either name when a dataset has both', () => {
      const resolved = resolveFilterPresets(TRACES_PROFILE.filterPresets, [
        'attributes.http.status_code',
        'attributes.http.response.status_code',
      ]).filter((r) => r.preset.id === 'clientErrors');
      expect(resolved).toHaveLength(1);
      expect(resolved[0].preset.label).toBe('HTTP 4xx responses');
      expect(resolved[0].filters).toEqual([]);
      expect(resolved[0].searchExpression).toBe(
        '(`attributes.http.response.status_code` >= 400 AND `attributes.http.response.status_code` < 500) OR (`attributes.http.status_code` >= 400 AND `attributes.http.status_code` < 500)'
      );
    });

    describe('with the fields known to hold data', () => {
      const both = ['attributes.http.status_code', 'attributes.http.response.status_code'];
      const clientErrors = (populated?: Record<string, number>) =>
        resolveFilterPresets(
          TRACES_PROFILE.filterPresets,
          both,
          populated ? new Map(Object.entries(populated)) : undefined
        ).filter((r) => r.preset.id.startsWith('clientErrors'));

      it('offers one plain entry on the only name with data', () => {
        const [only, ...rest] = clientErrors({ 'attributes.http.status_code': 6586 });
        expect(rest).toEqual([]);
        expect(only.preset.id).toBe('clientErrors');
        expect(only.preset.label).toBe('HTTP 4xx responses');
        expect(only.filters[0].field).toBe('attributes.http.status_code');
      });

      it('matches both when both hold data, naming the one with more data first', () => {
        const [both2, ...rest] = clientErrors({
          'attributes.http.response.status_code': 1112,
          'attributes.http.status_code': 6586,
        });
        expect(rest).toEqual([]);
        expect(both2.preset.description).toBe(
          'Matches http.status_code (6,586) or http.response.status_code (1,112)'
        );
        expect(both2.searchExpression?.startsWith('(`attributes.http.status_code`')).toBe(true);
      });

      it('matches both when none is known to hold data', () => {
        const [fallback, ...rest] = clientErrors({});
        expect(rest).toEqual([]);
        expect(fallback.searchExpression).toContain('attributes.http.response.status_code');
        expect(fallback.searchExpression).toContain('attributes.http.status_code');
      });
    });

    it('lists the names worth checking for data', () => {
      expect(
        variantCandidates(TRACES_PROFILE.filterPresets, [
          'attributes.http.status_code',
          'attributes.http.response.status_code',
          'kind',
        ])
      ).toEqual(['attributes.http.response.status_code', 'attributes.http.status_code']);
      expect(
        variantCandidates(TRACES_PROFILE.filterPresets, ['attributes.http.status_code'])
      ).toEqual([]);
    });

    it('finds the 4xx that the span status misses, since server spans leave it unset', () => {
      const [client] = resolveFilterPresets(TRACES_PROFILE.filterPresets, [
        'attributes.http.status_code',
      ]);
      expect(client.preset.description).toMatch(/unset/);
      expect(client.filters.map((f) => f.field)).not.toContain('status.code');
    });

    it('describes external calls as client spans with a peer, leaving databases out when it can', () => {
      const fields = [
        'kind',
        'attributes.server.address',
        'attributes.peer.service',
        'attributes.db.system',
      ];
      const external = resolveFilterPresets(TRACES_PROFILE.filterPresets, fields).find(
        (r) => r.preset.id === 'externalCalls'
      );
      expect(external?.filters.map((f) => [f.field, f.operator])).toEqual([
        ['kind', 'is_one_of'],
        ['attributes.server.address', 'exists'],
        ['attributes.db.system', 'not_exists'],
      ]);
    });

    it('prefers the server address over a peer service as the sign of an outside host', () => {
      const external = resolveFilterPresets(TRACES_PROFILE.filterPresets, [
        'kind',
        'attributes.peer.service',
        'attributes.server.address',
      ]).find((r) => r.preset.id === 'externalCalls');
      expect(external?.filters[1].field).toBe('attributes.server.address');
    });

    it('keeps external calls without the database condition when the dataset has no database field', () => {
      const external = resolveFilterPresets(TRACES_PROFILE.filterPresets, [
        'kind',
        'attributes.peer.service',
      ]).find((r) => r.preset.id === 'externalCalls');
      expect(external?.filters.map((f) => f.operator)).toEqual(['is_one_of', 'exists']);
    });

    it('hides a preset the dataset cannot express', () => {
      expect(ids(['status.code'])).toEqual(['errors']);
      expect(ids(['kind'])).toEqual([]);
    });
  });

  describe('appendSearchExpression', () => {
    it('adds to an empty search box as a group', () => {
      expect(appendSearchExpression('', 'a >= 1')).toBe('(a >= 1)');
    });

    it('keeps what the user typed and requires the addition as well', () => {
      expect(appendSearchExpression('error', 'a >= 1')).toBe('(error) AND (a >= 1)');
    });

    it('does not add the same condition twice', () => {
      expect(appendSearchExpression('(a >= 1)', 'a >= 1')).toBe('(a >= 1)');
    });

    it('writes a query the builder can read back', () => {
      const searchExpression = appendSearchExpression(
        '',
        '(`a.b` >= 400 AND `a.b` < 500) OR (`c` >= 400 AND `c` < 500)'
      );
      const parsed = parsePPL(buildPPL({ ...emptyState(), searchExpression }));
      expect(parsed.canBuild).toBe(true);
      expect(parsed.state.searchExpression).toBe(searchExpression);
    });
  });

  describe('scope', () => {
    const scopes = TRACES_PROFILE.scopes;
    const filter = (f: Partial<WhereFilter>): WhereFilter => ({
      id: 'x',
      field: '',
      operator: 'is',
      values: [],
      ...f,
    });

    it('is "all" with no scope filter', () => {
      expect(activeScopeId(scopes, [filter({ field: 'name', values: ['GET'] })])).toBe('all');
    });

    it('is detected from a typed or hand-built filter', () => {
      expect(activeScopeId(scopes, [filter({ field: 'parentSpanId', values: [''] })])).toBe('root');
    });

    it('has one scope for each OpenTelemetry span kind', () => {
      expect(scopes.map((scope) => scope.id)).toEqual([
        'all',
        'root',
        'server',
        'client',
        'producer',
        'consumer',
        'internal',
      ]);
    });

    it('swaps the scope filters and keeps the user filters', () => {
      const user = filter({ id: 'u', field: 'name', values: ['GET'] });
      const root = applyScope(scopes, [user], 'root');
      expect(root.map((f) => [f.field, f.values])).toEqual([
        ['parentSpanId', ['']],
        ['name', ['GET']],
      ]);
      const server = applyScope(scopes, root, 'server');
      expect(server.map((f) => f.field)).toEqual(['kind', 'name']);
      expect(applyScope(scopes, server, 'all').map((f) => f.field)).toEqual(['name']);
    });
  });

  describe.each([[TRACES_PROFILE], [AGENT_TRACES_PROFILE]])('%# profile presets', (profile) => {
    it('leads with an unscoped "all" choice', () => {
      expect(profile.scopes[0].filters).toEqual([]);
    });

    it('has a count measure with a stable id', () => {
      expect(profile.measures[0]).toMatchObject({ id: 'count', agg: { fn: 'count' } });
    });

    it('compiles every scope, filter preset and measure to PPL that parses back to the builder', () => {
      const scoped = profile.scopes.map((scope) => ({
        ...emptyState(),
        filters: scope.filters.map((shape, i) => ({ id: `s${i}`, ...shape })),
      }));
      const everyField = profile.filterPresets.flatMap((preset) =>
        preset.conditions.flatMap((c) => (Array.isArray(c.field) ? c.field : [c.field]))
      );
      const presets = resolveFilterPresets(profile.filterPresets, everyField).map(
        ({ filters }) => ({
          ...emptyState(),
          filters: filters.map((shape, i) => ({ id: `p${i}`, ...shape })),
        })
      );
      const measures = profile.measures.map((measure) => ({
        ...emptyState(),
        aggregations: [{ id: 'm', fn: 'count' as const, ...measure.agg }],
        groupBy: { fields: [profile.groupBySuggestions[0]] },
      }));
      [...scoped, ...presets, ...measures].forEach((state) => {
        const query = buildPPL(state);
        expect(parsePPL(query).canBuild).toBe(true);
      });
    });

    it('keeps the chosen scope across a Builder -> Code -> Builder round trip', () => {
      profile.scopes.forEach((scope) => {
        const state = applyScope(profile.scopes, [], scope.id);
        const reparsed = parsePPL(buildPPL({ ...emptyState(), filters: state }));
        expect(activeScopeId(profile.scopes, reparsed.state.filters)).toBe(scope.id);
      });
    });
  });
});
