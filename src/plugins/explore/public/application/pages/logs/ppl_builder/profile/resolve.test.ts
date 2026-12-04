/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  activeScopeId,
  alternateFieldNames,
  applyScope,
  availableFor,
  findPinned,
  isPresetActive,
  isScopeFilter,
  isStructuralActive,
  localizeProfile,
  matchesShape,
  missingFrom,
  prioritizeFields,
  resolveFilterPresets,
  setPinned,
  setStructural,
  togglePreset,
} from './resolve';
import { BuilderProfile, ProfileFilterPreset, ProfileScope } from './types';
import { WhereFilter } from '../types';

const filter = (f: Partial<WhereFilter>): WhereFilter => ({
  id: 'x',
  field: 'a',
  operator: 'is',
  values: [],
  ...f,
});

const scopes: ProfileScope[] = [
  { id: 'all', label: 'All', filters: [] },
  {
    id: 'server',
    label: 'Server',
    filters: [{ field: 'kind', operator: 'is_one_of', values: ['SERVER'] }],
  },
  {
    id: 'client',
    label: 'Client',
    filters: [{ field: 'kind', operator: 'is_one_of', values: ['CLIENT'] }],
  },
];

const range = (names: string[]): ProfileFilterPreset => ({
  id: 'p',
  label: 'P',
  conditions: [{ field: names, operator: 'is_between', values: ['400', '500'], anyName: true }],
});

describe('profile resolve', () => {
  describe('fields', () => {
    it('keeps what a dataset lacks out of availableFor and names it in missingFrom', () => {
      const items = [
        { id: 1 },
        { id: 2, requiresFields: ['a'] },
        { id: 3, requiresFields: ['a', 'z'] },
      ];
      expect(availableFor(items, ['a', 'b']).map((i) => i.id)).toEqual([1, 2]);
      expect(missingFrom(['a', 'z', 'y'], ['a'])).toEqual(['z', 'y']);
      expect(missingFrom(undefined, [])).toEqual([]);
    });

    it('puts preferred fields that exist first and keeps the rest in order', () => {
      expect(prioritizeFields(['a', 'b', 'c', 'd'], ['d', 'x', 'b'])).toEqual(['d', 'b', 'a', 'c']);
    });
  });

  describe('resolveFilterPresets', () => {
    it('filters on the first name the dataset has when the preset does not span names', () => {
      const preset: ProfileFilterPreset = {
        id: 'p',
        label: 'P',
        conditions: [{ field: ['a', 'b'], operator: 'exists', values: [] }],
      };
      const [only] = resolveFilterPresets([preset], ['b', 'a']);
      expect(only.filters).toEqual([{ field: 'a', operator: 'exists', values: [] }]);
    });

    it('makes one filter on alternate names when the preset spans them', () => {
      const [resolved] = resolveFilterPresets([range(['new', 'old'])], ['old', 'new']);
      expect(resolved.filters).toEqual([
        { field: 'new', alternates: ['old'], operator: 'is_between', values: ['400', '500'] },
      ]);
    });

    it('narrows to the names that hold data, the biggest first', () => {
      const populated = new Map([
        ['old', 6586],
        ['new', 1112],
      ]);
      const [resolved] = resolveFilterPresets([range(['new', 'old'])], ['old', 'new'], populated);
      expect(resolved.filters[0]).toMatchObject({ field: 'old', alternates: ['new'] });

      const [onlyOld] = resolveFilterPresets(
        [range(['new', 'old'])],
        ['old', 'new'],
        new Map([['old', 5]])
      );
      expect(onlyOld.filters[0]).toEqual({
        field: 'old',
        operator: 'is_between',
        values: ['400', '500'],
      });
    });

    it('keeps every name when none is known to hold data', () => {
      const [resolved] = resolveFilterPresets([range(['new', 'old'])], ['old', 'new'], new Map());
      expect(resolved.filters[0].alternates).toEqual(['old']);
    });

    it('names the fields a preset needs when the dataset has none of them', () => {
      const [resolved] = resolveFilterPresets([range(['new', 'old'])], ['other']);
      expect(resolved.filters).toEqual([]);
      expect(resolved.missingFields).toEqual(['new']);
    });

    it('drops an optional condition, and keeps the rest', () => {
      const preset: ProfileFilterPreset = {
        id: 'p',
        label: 'P',
        conditions: [
          { field: 'kind', operator: 'is', values: ['x'] },
          { field: ['db.system'], operator: 'not_exists', values: [], optional: true },
        ],
      };
      const [resolved] = resolveFilterPresets([preset], ['kind']);
      expect(resolved.filters.map((f) => f.field)).toEqual(['kind']);
      expect(resolved.missingFields).toBeUndefined();
    });

    it('excludes every name that holds a database field, for the "not a database" condition', () => {
      const preset: ProfileFilterPreset = {
        id: 'p',
        label: 'P',
        conditions: [
          {
            field: ['db.system.name', 'db.system'],
            operator: 'not_exists',
            values: [],
            anyName: true,
          },
        ],
      };
      const [resolved] = resolveFilterPresets([preset], ['db.system', 'db.system.name']);
      expect(resolved.filters[0]).toEqual({
        field: 'db.system.name',
        alternates: ['db.system'],
        operator: 'not_exists',
        values: [],
      });
    });

    it('lists the names worth checking for data', () => {
      expect(alternateFieldNames([range(['new', 'old'])], ['old', 'new', 'kind'])).toEqual([
        'new',
        'old',
      ]);
      expect(alternateFieldNames([range(['new', 'old'])], ['old'])).toEqual([]);
    });
  });

  describe('shapes', () => {
    it('compares alternate names without regard to their order', () => {
      expect(
        matchesShape(filter({ field: 'a', alternates: ['b', 'c'], operator: 'exists' }), {
          field: 'a',
          alternates: ['c', 'b'],
          operator: 'exists',
          values: [],
        })
      ).toBe(true);
      expect(
        matchesShape(filter({ field: 'a', operator: 'exists' }), {
          field: 'a',
          alternates: ['b'],
          operator: 'exists',
          values: [],
        })
      ).toBe(false);
    });
  });

  describe('scope', () => {
    it('is "all" with no scope filter, and found from a hand-built one', () => {
      expect(activeScopeId(scopes, [filter({ field: 'name', values: ['GET'] })])).toBe('all');
      expect(
        activeScopeId(scopes, [
          filter({ field: 'kind', operator: 'is_one_of', values: ['SERVER'] }),
        ])
      ).toBe('server');
    });

    it('swaps the scope filters and keeps the user filters', () => {
      const user = filter({ id: 'u', field: 'name', values: ['GET'] });
      const server = applyScope(scopes, [user], 'server');
      expect(server.map((f) => f.field)).toEqual(['kind', 'name']);
      const client = applyScope(scopes, server, 'client');
      expect(client.map((f) => f.values)).toEqual([['CLIENT'], ['GET']]);
      expect(applyScope(scopes, client, 'all').map((f) => f.field)).toEqual(['name']);
    });

    it('does not show a scope filter as a chip, nor one of another scope', () => {
      const serverFilter = filter({ field: 'kind', operator: 'is_one_of', values: ['SERVER'] });
      expect(isScopeFilter(scopes, 'server', serverFilter)).toBe(true);
      expect(isScopeFilter(scopes, 'client', serverFilter)).toBe(false);
      expect(isScopeFilter(scopes, undefined, serverFilter)).toBe(false);
    });
  });

  describe('structural toggle', () => {
    const root = { field: 'parentSpanId', operator: 'is' as const, values: [''] };

    it('turns on in front of the user filters, once, and off', () => {
      const user = filter({ id: 'u', field: 'name', values: ['GET'] });
      const on = setStructural([user], root, true);
      expect(on.map((f) => f.field)).toEqual(['parentSpanId', 'name']);
      expect(isStructuralActive(on, root)).toBe(true);
      expect(setStructural(on, root, true).filter((f) => f.field === 'parentSpanId')).toHaveLength(
        1
      );
      expect(setStructural(on, root, false).map((f) => f.field)).toEqual(['name']);
      expect(isStructuralActive([user], root)).toBe(false);
      expect(isStructuralActive(on, undefined)).toBe(false);
    });

    it('combines with a kind scope', () => {
      const both = setStructural(applyScope(scopes, [], 'server'), root, true);
      expect(activeScopeId(scopes, both)).toBe('server');
      expect(isStructuralActive(both, root)).toBe(true);
    });
  });

  describe('quick filter toggle', () => {
    const [resolved] = resolveFilterPresets(
      [
        {
          id: 'e',
          label: 'E',
          conditions: [{ field: 'status.code', operator: 'is', values: ['2'] }],
        },
      ],
      ['status.code']
    );

    it('adds the filter, and takes it out when it is picked again', () => {
      const user = filter({ id: 'u', field: 'name', values: ['GET'] });
      const on = togglePreset([user], resolved);
      expect(on.map((f) => f.field)).toEqual(['name', 'status.code']);
      expect(isPresetActive(on, resolved)).toBe(true);
      expect(togglePreset(on, resolved)).toEqual([user]);
    });

    it('is never on for a preset the dataset cannot express', () => {
      const [unavailable] = resolveFilterPresets(
        [{ id: 'e', label: 'E', conditions: [{ field: 'zzz', operator: 'is', values: [] }] }],
        []
      );
      expect(isPresetActive([filter({ field: 'zzz' })], unavailable)).toBe(false);
    });
  });

  describe('localizeProfile', () => {
    const profile: BuilderProfile = {
      id: 'p',
      searchPlaceholder: '',
      scopeLabel: '',
      scopes: [
        {
          id: 'root',
          label: 'Root',
          filters: [{ field: 'parentSpanId', operator: 'is', values: [''] }],
          requiresFields: ['parentSpanId'],
        },
      ],
      filterPresets: [
        {
          id: 'e',
          label: 'E',
          conditions: [{ field: 'status.code', operator: 'is', values: ['2'] }],
        },
      ],
      measures: [
        {
          id: 'm',
          label: 'M',
          agg: {
            fn: 'avg',
            field: 'duration_ms',
            derive: { name: 'duration_ms', expression: 'durationInNanos / 1000000.0' },
          },
          requiresFields: ['durationInNanos'],
        },
      ],
      groupBySuggestions: ['resource.attributes.service.name', 'name'],
      fieldPriority: ['resource.attributes.service.name'],
      fieldLabels: { 'resource.attributes.service.name': 'Service' },
      durationFields: ['durationInNanos'],
    };
    const dataPrepper = [
      'serviceName',
      'name',
      'statusCode',
      'parent_span_id',
      'duration_in_nanos',
    ];

    it('spells every field the way a Data Prepper style index does', () => {
      const local = localizeProfile(profile, dataPrepper);
      expect(local.groupBySuggestions).toEqual(['serviceName', 'name']);
      expect(local.fieldPriority).toEqual(['serviceName']);
      expect(local.scopes[0].filters[0].field).toBe('parent_span_id');
      expect(local.scopes[0].requiresFields).toEqual(['parent_span_id']);
      expect(local.filterPresets[0].conditions[0].field).toBe('statusCode');
      expect(local.measures[0].requiresFields).toEqual(['duration_in_nanos']);
      expect(local.measures[0].agg.derive?.expression).toBe('duration_in_nanos / 1000000.0');
      expect(local.durationFields).toEqual(['duration_in_nanos']);
    });

    it('keeps the plain label for the field the dataset calls something else', () => {
      const local = localizeProfile(profile, dataPrepper);
      expect(local.fieldLabels.serviceName).toBe('Service');
      expect(local.fieldLabels['resource.attributes.service.name']).toBe('Service');
    });

    it('changes nothing for a dataset that uses the profile names', () => {
      const names = [
        'resource.attributes.service.name',
        'name',
        'status.code',
        'parentSpanId',
        'durationInNanos',
      ];
      expect(localizeProfile(profile, names)).toEqual(profile);
    });
  });
});

describe('pinned filters', () => {
  const field = 'resource.attributes.service.name';
  const userFilter = (f: string) => ({
    id: f,
    field: f,
    operator: 'is' as const,
    values: ['x'],
  });

  it('sets one value as "is" and several as "is one of", in the filter place', () => {
    const one = setPinned([userFilter('name')], field, ['cart']);
    expect(one.map((f) => [f.field, f.operator, f.values])).toEqual([
      [field, 'is', ['cart']],
      ['name', 'is', ['x']],
    ]);
    const two = setPinned(one, field, ['cart', 'pay']);
    expect(two[0]).toMatchObject({ operator: 'is_one_of', values: ['cart', 'pay'] });
    expect(two).toHaveLength(2);
  });

  it('finds the filter it stands for, and takes it out when no value is left', () => {
    const filters = setPinned([], field, ['cart']);
    expect(findPinned(filters, field)?.values).toEqual(['cart']);
    expect(setPinned(filters, field, [])).toEqual([]);
    expect(findPinned([userFilter('name')], field)).toBeUndefined();
  });

  it('leaves a filter with no value yet to its chip, so it can be filled in', () => {
    const empty = { id: 'n', field, operator: 'is' as const, values: [''] };
    expect(findPinned([empty], field)).toBeUndefined();
  });

  it('takes the filter under another name for the same field, as a link from the Services page writes it', () => {
    const linked = { id: 'l', field: 'serviceName', operator: 'is' as const, values: ['flagd'] };
    expect(findPinned([linked], field)).toBe(linked);
    // Changing the value keeps the name the filter already has, rather than adding a second one.
    const next = setPinned([linked], field, ['flagd', 'cart']);
    expect(next).toHaveLength(1);
    expect(next[0]).toMatchObject({
      field: 'serviceName',
      operator: 'is_one_of',
      values: ['flagd', 'cart'],
    });
    expect(setPinned([linked], field, [])).toEqual([]);
  });

  it('does not take a filter on a different field for it', () => {
    expect(
      findPinned([{ id: 'x', field: 'name', operator: 'is' as const, values: ['flagd'] }], field)
    ).toBeUndefined();
  });

  it('does not take a filter that other conditions can satisfy instead', () => {
    const either = {
      id: 'o',
      field,
      operator: 'is_one_of' as const,
      values: ['ERROR'],
      orWith: [{ field: 'severityNumber', operator: 'is_between' as const, values: ['17', ''] }],
    };
    expect(findPinned([either], field)).toBeUndefined();
  });

  it('ignores a condition on the same field that is not a plain value match', () => {
    const exists = { id: 'e', field, operator: 'exists' as const, values: [] };
    expect(findPinned([exists], field)).toBeUndefined();
  });
});

describe('matchesShape', () => {
  const shape = (extra: Partial<FilterShapeLike>) => ({
    field: 'kind',
    operator: 'is_one_of' as const,
    values: ['SPAN_KIND_SERVER'],
    ...extra,
  });
  type FilterShapeLike = Parameters<typeof matchesShape>[1];
  const make = (extra: Partial<WhereFilter>): WhereFilter => ({
    id: 'f',
    field: 'kind',
    operator: 'is',
    values: ['SPAN_KIND_SERVER'],
    ...extra,
  });

  it('takes a list of one as the plain comparison it reads back as', () => {
    expect(matchesShape(make({}), shape({}))).toBe(true);
    expect(
      matchesShape(
        make({ operator: 'is_not', values: ['x'] }),
        shape({ operator: 'is_not_one_of', values: ['x'] })
      )
    ).toBe(true);
    expect(matchesShape(make({ values: ['other'] }), shape({}))).toBe(false);
  });

  it('does not take a list of several for a plain comparison', () => {
    expect(matchesShape(make({}), shape({ values: ['a', 'b'] }))).toBe(false);
  });

  it('ignores the order of a list', () => {
    expect(
      matchesShape(
        make({ operator: 'is_one_of', values: ['b', 'a'] }),
        shape({ values: ['a', 'b'] })
      )
    ).toBe(true);
  });

  it('ignores which of the names is listed first, as counts change', () => {
    expect(
      matchesShape(
        make({ field: 'b', operator: 'is', values: ['x'], alternates: ['a'] }),
        shape({ field: 'a', operator: 'is', values: ['x'], alternates: ['b'] })
      )
    ).toBe(true);
  });
});
