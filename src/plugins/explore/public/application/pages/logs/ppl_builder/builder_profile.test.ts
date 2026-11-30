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

    it('swaps the scope filters and keeps the user filters', () => {
      const user = filter({ id: 'u', field: 'name', values: ['GET'] });
      const root = applyScope(scopes, [user], 'root');
      expect(root.map((f) => [f.field, f.values])).toEqual([
        ['parentSpanId', ['']],
        ['name', ['GET']],
      ]);
      const entry = applyScope(scopes, root, 'entry');
      expect(entry.map((f) => f.field)).toEqual(['kind', 'name']);
      expect(applyScope(scopes, entry, 'all').map((f) => f.field)).toEqual(['name']);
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
      const presets = profile.filterPresets.map((preset) => ({
        ...emptyState(),
        filters: [{ id: 'p', ...preset.filter }],
      }));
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
