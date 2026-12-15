/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { Aggregation, WhereFilter } from './types';

/**
 * A builder profile curates the visual builder for one kind of data. The builder keeps its state,
 * query translation and Code <-> Builder round trip; a profile only changes what it offers up
 * front: a scope switch, one-click filters, metrics and group-by fields that fit the data.
 * Presets compile to ordinary filters and aggregations, so any query still opens in Code.
 *
 * A profile is data: Explore owns the builder and the Traces profile, and a plugin whose data it
 * knows better (Agent Traces) brings its own.
 */

export type FilterShape = Pick<
  WhereFilter,
  'field' | 'operator' | 'values' | 'alternates' | 'orWith'
>;

export interface ProfileScope {
  id: string;
  label: string;
  /** Filters this scope stands for. Empty for the unscoped "all" choice. */
  filters: FilterShape[];
  /** Offered disabled, saying what's missing, when the dataset lacks one of these fields. */
  requiresFields?: string[];
}

/**
 * One condition of a quick filter. `field` may list the names a signal goes by (OpenTelemetry
 * renamed `http.status_code` to `http.response.status_code`, and a dataset can carry both).
 */
export interface PresetCondition {
  field: string | string[];
  operator: WhereFilter['operator'];
  values: string[];
  /**
   * Match any of the names the dataset has (all of them, for a condition that excludes), as one
   * filter on alternate names. Otherwise the first the dataset has is used.
   */
  anyName?: boolean;
  /** Left out, rather than hiding the whole preset, when the dataset lacks every field named. */
  optional?: boolean;
  /** Other conditions that also satisfy it, on other fields; any that the dataset lacks is left out. */
  orWith?: Array<{ field: string | string[]; operator: WhereFilter['operator']; values: string[] }>;
}

export interface ProfileFilterPreset {
  id: string;
  label: string;
  description?: string;
  conditions: PresetCondition[];
  /** The scope this preset narrows to as well (e.g. external calls are client spans). */
  scopeId?: string;
  /**
   * A value of the first condition the person can change from the preset's chip ("Slower than 1s":
   * 250ms, 500ms, 1s ...). The preset stays on whatever value is chosen.
   */
  valueEdit?: {
    /** The chip's name with the value in it, e.g. "Slower than 1s". */
    chipLabel: (value: string) => string;
    /** The flyout's section label, e.g. "Slower than". */
    title: string;
    /** Which value of the condition it sets: 0 for a lower bound, 1 for an upper one. */
    valueIndex: number;
    options: Array<{ value: string; label: string }>;
  };
}

/** A quick filter resolved against a dataset: what it adds, or why it can't be offered. */
export interface ResolvedFilterPreset {
  preset: ProfileFilterPreset;
  filters: FilterShape[];
  /** The fields a dataset would need for this preset, when it can't offer it. */
  missingFields?: string[];
}

export interface ProfilePinnedFilter {
  id: string;
  label: string;
  field: string;
  /** A fixed list to pick from, as value and label, instead of values found in the data. */
  options?: Array<{ value: string; label: string }>;
}

export interface ProfileMeasure {
  id: string;
  label: string;
  description?: string;
  agg: Partial<Aggregation>;
  requiresFields?: string[];
}

export interface BuilderProfile {
  id: string;
  searchPlaceholder: string;
  scopeLabel: string;
  /** What the first row of scopes means, for a tooltip. */
  scopeHint?: string;
  scopes: ProfileScope[];
  /** A second, independent row of scopes under the first, e.g. the span kind under the operation. */
  secondaryScopes?: { label: string; scopes: ProfileScope[] };
  /** A structural condition kept apart from the kinds, e.g. root spans, so it combines with them. */
  structuralToggle?: {
    label: string;
    /** The two choices, for a control that is on or off: "Included" and "Only". */
    includedLabel: string;
    onlyLabel: string;
    /** What the collapsed builder says when it is on, e.g. "Root spans only". */
    summary: string;
    filter: FilterShape;
    requiresFields?: string[];
  };
  /** Fields worth a row of their own, with their values to pick from, e.g. the service. */
  pinnedFilters?: ProfilePinnedFilter[];
  /** The words for a collapsed builder: what the query covers with nothing narrowing it, and what it shows. */
  summary?: { everything: string; items: string };
  /** What a filter in this builder is matched against, for a tooltip. */
  matchHint?: string;
  /** A line of help at the end of the Filters row, e.g. what the source can and can't suggest. */
  filtersHint?: string;
  filterPresets: ProfileFilterPreset[];
  measures: ProfileMeasure[];
  /** Offered first in the Group by picker, when the dataset has them. */
  groupBySuggestions: string[];
  /** Offered first in field pickers, when the dataset has them. */
  fieldPriority: string[];
  /** Plain names for fields, shown in place of their paths. */
  fieldLabels: Record<string, string>;
  /** Fields holding a duration in nanoseconds: filters on them take `500ms` or `2s`. */
  durationFields?: string[];
}
