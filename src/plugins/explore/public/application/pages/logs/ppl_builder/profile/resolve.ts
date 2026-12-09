/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { WhereFilter, nextFilterId } from '../types';
import { FIELD_ALIAS_SETS, resolveFieldName, resolveFieldNamesIn } from './field_aliases';
import {
  BuilderProfile,
  FilterShape,
  ProfileFilterPreset,
  ProfileScope,
  ResolvedFilterPreset,
} from './types';

const hasAll = (required: string[] | undefined, fields: ReadonlySet<string>) =>
  !required || required.every((field) => fields.has(field));

/** The fields from `required` a dataset lacks. */
export const missingFrom = (required: string[] | undefined, fieldNames: string[]): string[] => {
  const present = new Set(fieldNames);
  return (required ?? []).filter((field) => !present.has(field));
};

/** Keeps the items whose required fields the dataset has. */
export const availableFor = <T extends { requiresFields?: string[] }>(
  items: T[],
  fieldNames: string[]
): T[] => {
  const present = new Set(fieldNames);
  return items.filter((item) => hasAll(item.requiresFields, present));
};

/** Puts the preferred fields that exist first, keeping the rest in their order. */
export const prioritizeFields = (fieldNames: string[], preferred: string[]): string[] => {
  const present = new Set(fieldNames);
  const first = preferred.filter((field) => present.has(field));
  const firstSet = new Set(first);
  return [...first, ...fieldNames.filter((field) => !firstSet.has(field))];
};

const unique = (names: string[]) => [...new Set(names)];

/**
 * The profile with its field names spelled the way the dataset spells them (`serviceName` on a
 * Data Prepper index where the profile says `resource.attributes.service.name`), so a dataset that
 * names a signal differently still gets the curated presets.
 */
export const localizeProfile = (
  profile: BuilderProfile,
  fieldNames: string[],
  /** The type of a field, so a status held as text (`ERROR`) is compared as text, not as 2. */
  fieldType?: (name: string) => string | undefined
): BuilderProfile => {
  const present = new Set(fieldNames);
  const name = (field: string) => resolveFieldName(field, present);
  const names = (fields: string[]) => unique(fields.map(name));
  const shape = (filter: FilterShape): FilterShape => ({
    ...filter,
    field: name(filter.field),
    alternates: filter.alternates && names(filter.alternates),
    orWith: filter.orWith?.map((condition) => ({ ...condition, field: name(condition.field) })),
  });

  const labels: Record<string, string> = { ...profile.fieldLabels };
  Object.entries(profile.fieldLabels).forEach(([field, label]) => {
    labels[name(field)] = label;
  });

  const localScopes = (scopes: ProfileScope[]) =>
    scopes.map((scope) => ({
      ...scope,
      filters: scope.filters.map(shape),
      requiresFields: scope.requiresFields && names(scope.requiresFields),
    }));

  const localized: BuilderProfile = {
    ...profile,
    scopes: localScopes(profile.scopes),
    secondaryScopes: profile.secondaryScopes && {
      ...profile.secondaryScopes,
      scopes: localScopes(profile.secondaryScopes.scopes),
    },
    pinnedFilters: profile.pinnedFilters?.map((pinned) => ({
      ...pinned,
      field: name(pinned.field),
    })),
    structuralToggle: profile.structuralToggle && {
      ...profile.structuralToggle,
      filter: shape(profile.structuralToggle.filter),
      requiresFields: profile.structuralToggle.requiresFields
        ? names(profile.structuralToggle.requiresFields)
        : undefined,
    },
    filterPresets: profile.filterPresets.map((preset) => ({
      ...preset,
      conditions: preset.conditions.map((condition) => ({
        ...condition,
        field: Array.isArray(condition.field) ? names(condition.field) : name(condition.field),
        orWith: condition.orWith?.map((other) => ({
          ...other,
          field: Array.isArray(other.field) ? names(other.field) : name(other.field),
        })),
      })),
    })),
    measures: profile.measures.map((measure) => ({
      ...measure,
      requiresFields: measure.requiresFields && names(measure.requiresFields),
      agg: {
        ...measure.agg,
        field: measure.agg.field && name(measure.agg.field),
        derive: measure.agg.derive && {
          ...measure.agg.derive,
          expression: resolveFieldNamesIn(measure.agg.derive.expression, present),
        },
      },
    })),
    groupBySuggestions: names(profile.groupBySuggestions),
    fieldPriority: names(profile.fieldPriority),
    fieldLabels: labels,
    durationFields: profile.durationFields && names(profile.durationFields),
  };
  const statusField = name(STATUS_FIELD);
  return fieldType?.(statusField) === 'string' ? forTextStatus(localized, statusField) : localized;
};

/**
 * The quick filters for a dataset. One it can't express is still returned, with the fields it
 * lacks, so the menu can say why it is off instead of leaving it out.
 */
/** How a text status spells an error: the OTel enum name, with or without its prefix, in any case. */
export const STATUS_ERROR_TEXT = ['ERROR', 'Error', 'error', 'STATUS_CODE_ERROR'];

const STATUS_FIELD = 'status.code';

/**
 * The profile with its status comparisons made for a status held as text. A profile compares the
 * numeric `status.code` (2 is an error); a dataset that maps it as text ("ERROR") would match
 * nothing, so an error is the text spellings of one, the Status dropdown lists the values the data
 * has, and the error rate counts the same.
 */
const forTextStatus = (profile: BuilderProfile, statusField: string): BuilderProfile => {
  const numeric = new RegExp(`\\\`${statusField.replace(/\./g, '\\.')}\\\`\\s*=\\s*2`, 'g');
  const textError = `(${STATUS_ERROR_TEXT.map((value) => `\`${statusField}\` = '${value}'`).join(
    ' or '
  )})`;
  return {
    ...profile,
    pinnedFilters: profile.pinnedFilters?.map((pinned) =>
      pinned.field === statusField ? { ...pinned, options: undefined } : pinned
    ),
    filterPresets: profile.filterPresets.map((preset) => ({
      ...preset,
      conditions: preset.conditions.map((condition) =>
        condition.field === statusField &&
        condition.operator === 'is' &&
        condition.values[0] === '2'
          ? { ...condition, operator: 'is_one_of' as const, values: [...STATUS_ERROR_TEXT] }
          : condition
      ),
    })),
    measures: profile.measures.map((measure) => ({
      ...measure,
      agg: {
        ...measure.agg,
        derive: measure.agg.derive && {
          ...measure.agg.derive,
          expression: measure.agg.derive.expression.replace(numeric, textError),
        },
      },
    })),
  };
};

export const resolveFilterPresets = (
  presets: ProfileFilterPreset[],
  fieldNames: string[],
  /** How many values each field is known to hold. A preset on alternate names narrows to those that hold some. */
  populatedFields?: ReadonlyMap<string, number>
): ResolvedFilterPreset[] => {
  const present = new Set(fieldNames);
  return presets.map((preset) => {
    const filters: FilterShape[] = [];
    const missing: string[] = [];
    for (const condition of preset.conditions) {
      const candidates = Array.isArray(condition.field) ? condition.field : [condition.field];
      const found = candidates.filter((candidate) => present.has(candidate));
      if (condition.orWith?.length) {
        // The same fact told by several fields (a level by its text or its number): the ones the
        // dataset has are joined with OR, the first of them standing for the filter.
        const have = [
          { ...condition, field: found[0] },
          ...condition.orWith.map((other) => ({
            ...other,
            field: (Array.isArray(other.field) ? other.field : [other.field]).find((name) =>
              present.has(name)
            ),
          })),
        ].filter((entry) => !!entry.field) as Array<{
          field: string;
          operator: WhereFilter['operator'];
          values: string[];
        }>;
        if (have.length === 0) {
          if (!condition.optional) missing.push(candidates[0]);
          continue;
        }
        const [head, ...others] = have;
        filters.push({
          field: head.field,
          operator: head.operator,
          values: [...head.values],
          ...(others.length
            ? {
                orWith: others.map(({ field, operator, values }) => ({
                  field,
                  operator,
                  values: [...values],
                })),
              }
            : {}),
        });
        continue;
      }
      if (found.length === 0) {
        if (!condition.optional) missing.push(candidates[0]);
        continue;
      }
      let names = condition.anyName ? found : [found[0]];
      if (condition.anyName && populatedFields) {
        const withData = names.filter((candidate) => populatedFields.has(candidate));
        if (withData.length > 0) {
          names = [...withData].sort(
            (a, b) => (populatedFields.get(b) ?? 0) - (populatedFields.get(a) ?? 0)
          );
        }
      }
      filters.push({
        field: names[0],
        operator: condition.operator,
        values: [...condition.values],
        ...(names.length > 1 ? { alternates: names.slice(1) } : {}),
      });
    }
    return missing.length > 0 || filters.length === 0
      ? { preset, filters: [], missingFields: missing.length > 0 ? missing : undefined }
      : { preset, filters };
  });
};

/** The names that more than one preset condition lists, so data can say which hold some. */
export const alternateFieldNames = (
  presets: ProfileFilterPreset[],
  fieldNames: string[]
): string[] => {
  const present = new Set(fieldNames);
  const names = new Set<string>();
  for (const preset of presets) {
    for (const condition of preset.conditions) {
      if (!condition.anyName || !Array.isArray(condition.field)) continue;
      const found = condition.field.filter((candidate) => present.has(candidate));
      if (found.length > 1) found.forEach((candidate) => names.add(candidate));
    }
  }
  return [...names];
};

const sameSet = (a: string[] = [], b: string[] = []) =>
  a.length === b.length && [...a].sort().join('\n') === [...b].sort().join('\n');

const sameValues = (a: string[], b: string[]) =>
  a.length === b.length && a.every((value, index) => value === b[index]);

/** The names a profile's measures give their result columns, for headers and chips. */
export const measureLabelsOf = (
  profile: Pick<BuilderProfile, 'measures'>
): Record<string, string> =>
  Object.fromEntries(
    profile.measures
      .filter((measure) => measure.agg.alias)
      .map((measure) => [measure.agg.alias as string, measure.label])
  );

/** A list of one reads back from PPL as a plain comparison, so the two mean the same here. */
const canonicalOperator = (operator: WhereFilter['operator'], values: string[]) => {
  if (values.length === 1 && operator === 'is_one_of') return 'is';
  if (values.length === 1 && operator === 'is_not_one_of') return 'is_not';
  return operator;
};

const isList = (operator: WhereFilter['operator']) =>
  operator === 'is_one_of' || operator === 'is_not_one_of';

const sameCondition = (
  a: Pick<WhereFilter, 'operator' | 'values'>,
  b: Pick<WhereFilter, 'operator' | 'values'>
) => {
  const operator = canonicalOperator(a.operator, a.values ?? []);
  if (operator !== canonicalOperator(b.operator, b.values ?? [])) return false;
  // The order of a list does not change what it matches.
  return isList(operator)
    ? sameSet(a.values, b.values)
    : sameValues(a.values ?? [], b.values ?? []);
};

const sameConditions = (a: FilterShape['orWith'] = [], b: FilterShape['orWith'] = []) =>
  a.length === b.length &&
  a.every(
    (condition, index) => condition.field === b[index].field && sameCondition(condition, b[index])
  );

/**
 * Whether a filter is the one a scope, quick filter or toggle stands for. The names it covers are
 * compared as a set (which one is listed first follows how much data each holds, and that changes
 * as counts arrive), and a list of one equals a plain comparison, as it reads back from PPL.
 */
export const matchesShape = (filter: WhereFilter, shape: FilterShape) =>
  sameSet(
    [filter.field, ...(filter.alternates ?? [])],
    [shape.field, ...(shape.alternates ?? [])]
  ) &&
  sameCondition(filter, shape) &&
  sameConditions(filter.orWith, shape.orWith);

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

const toFilter = (shape: FilterShape): WhereFilter => ({
  id: nextFilterId(),
  field: shape.field,
  operator: shape.operator,
  values: [...shape.values],
  ...(shape.alternates ? { alternates: [...shape.alternates] } : {}),
  ...(shape.orWith ? { orWith: shape.orWith.map((c) => ({ ...c, values: [...c.values] })) } : {}),
});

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
  return [...(target?.filters ?? []).map(toFilter), ...kept];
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

export const isStructuralActive = (filters: WhereFilter[], shape?: FilterShape) =>
  !!shape && filters.some((filter) => matchesShape(filter, shape));

/** The filters with the structural condition (e.g. root spans only) turned on or off. */
export const setStructural = (
  filters: WhereFilter[],
  shape: FilterShape,
  on: boolean
): WhereFilter[] => {
  const without = filters.filter((filter) => !matchesShape(filter, shape));
  return on ? [toFilter(shape), ...without] : without;
};

/**
 * The filter a pinned row stands for: the first plain "is" / "is one of" on its field that has a
 * value. One still being filled in from "Add filter" keeps its chip until it has one.
 */
export const findPinned = (filters: WhereFilter[], field: string): WhereFilter | undefined => {
  // The name the same signal goes by elsewhere: a link from the Services page filters on
  // `serviceName`, where the dropdown is for `resource.attributes.service.name`.
  const names = new Set([field, ...(FIELD_ALIAS_SETS.find((set) => set.includes(field)) ?? [])]);
  return filters.find(
    (filter) =>
      names.has(filter.field) &&
      (filter.operator === 'is' || filter.operator === 'is_one_of') &&
      !filter.alternates &&
      // One that other conditions can satisfy instead (a level by its text or its number) is
      // more than the dropdown shows, so it keeps its own chip.
      !filter.orWith?.length &&
      filter.values.some((value) => value !== '')
  );
};

/**
 * The filters with a pinned row's values set, in the filter's place (under the field name it
 * already has); none takes it out.
 */
export const setPinned = (
  filters: WhereFilter[],
  field: string,
  values: string[]
): WhereFilter[] => {
  const current = findPinned(filters, field);
  if (!values.length) return filters.filter((filter) => filter !== current);
  const next: WhereFilter = {
    ...(current ?? toFilter({ field, operator: 'is', values })),
    operator: values.length === 1 ? 'is' : 'is_one_of',
    values,
  };
  return current
    ? filters.map((filter) => (filter === current ? next : filter))
    : [next, ...filters];
};

/** Whether every condition of a quick filter is in the query already. */
/**
 * Whether a filter is one of a quick filter's conditions. A preset whose value can be changed from
 * its chip ("Slower than 1s") stays on at any value, so it matches on the field and the operator.
 */
const matchesPresetShape = (
  filter: WhereFilter,
  shape: FilterShape,
  preset: ResolvedFilterPreset['preset']
) =>
  preset.valueEdit
    ? sameSet(
        [filter.field, ...(filter.alternates ?? [])],
        [shape.field, ...(shape.alternates ?? [])]
      ) &&
      filter.operator === shape.operator &&
      // Only the value the chip changes may differ: a range with its other bound set is a filter of
      // its own ("1s to 5s"), not "slower than".
      [0, 1].every(
        (index) =>
          index === preset.valueEdit?.valueIndex ||
          (filter.values[index] ?? '') === (shape.values[index] ?? '')
      )
    : matchesShape(filter, shape);

/** The query's filters that are a quick filter's conditions (none, when it is not all there). */
export const presetFilters = (
  filters: WhereFilter[],
  resolved: ResolvedFilterPreset
): WhereFilter[] => {
  if (resolved.filters.length === 0) return [];
  const found = resolved.filters.map((shape) =>
    filters.find((filter) => matchesPresetShape(filter, shape, resolved.preset))
  );
  return found.every(Boolean) ? (found as WhereFilter[]) : [];
};

export const isPresetActive = (filters: WhereFilter[], resolved: ResolvedFilterPreset): boolean =>
  presetFilters(filters, resolved).length > 0;

/** The filters with a quick filter's conditions added, or taken out when they are all there. */
export const togglePreset = (
  filters: WhereFilter[],
  resolved: ResolvedFilterPreset
): WhereFilter[] =>
  isPresetActive(filters, resolved)
    ? filters.filter(
        (filter) =>
          !resolved.filters.some((shape) => matchesPresetShape(filter, shape, resolved.preset))
      )
    : [...filters, ...resolved.filters.map(toFilter)];
