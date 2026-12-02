/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo } from 'react';
import { i18n } from '@osd/i18n';
import { EuiButtonEmpty, EuiButtonGroup, EuiIconTip, EuiSwitch } from '@elastic/eui';
import { ProfileScope, ResolvedFilterPreset } from './profile';
import { SearchMenuOption, SearchPopoverMenu } from './search_popover_menu';

// OUI mirrors an option's `id` onto its hidden radio as `data-test-subj`, so the id differs from
// the explicit test subject on the visible label to keep a test-id query to one element.
const SCOPE_ID_PREFIX = 'scope-';

/** What a missing field means to the user, for a tooltip on an option that is off. */
export const missingFieldsTooltip = (missing: string[]) =>
  i18n.translate('explore.pplBuilder.needsFields', {
    defaultMessage: 'Not available: this dataset has no {fields}',
    values: { fields: missing.join(', ') },
  });

interface ScopeSwitchProps {
  label: string;
  hint?: string;
  scopes: Array<ProfileScope & { missingFields?: string[] }>;
  activeId: string;
  onChange: (scopeId: string) => void;
  structuralToggle?: {
    label: string;
    active: boolean;
    missingFields?: string[];
    onChange: (on: boolean) => void;
  };
}

/** Picks which spans a query is about: a kind of span, and optionally only the roots. */
export const ScopeSwitch: React.FC<ScopeSwitchProps> = ({
  label,
  hint,
  scopes,
  activeId,
  onChange,
  structuralToggle,
}) => (
  <div className="plqScope" data-test-subj="pplBuilderScope">
    <span className="plqRow__label">
      {label}
      {hint && (
        <EuiIconTip
          className="plqScope__hint"
          type="iInCircle"
          size="s"
          content={hint}
          aria-label={hint}
        />
      )}
    </span>
    <EuiButtonGroup
      legend={label}
      buttonSize="compressed"
      color="primary"
      options={scopes.map((scope) => ({
        id: `${SCOPE_ID_PREFIX}${scope.id}`,
        label: scope.label,
        'data-test-subj': `pplBuilderScope-${scope.id}`,
        isDisabled: !!scope.missingFields?.length,
        toolTipContent: scope.missingFields?.length
          ? missingFieldsTooltip(scope.missingFields)
          : undefined,
      }))}
      idSelected={`${SCOPE_ID_PREFIX}${activeId}`}
      onChange={(id) => onChange(id.slice(SCOPE_ID_PREFIX.length))}
    />
    {structuralToggle && (
      <EuiSwitch
        compressed
        label={structuralToggle.label}
        checked={structuralToggle.active}
        disabled={!!structuralToggle.missingFields?.length}
        onChange={(e) => structuralToggle.onChange(e.target.checked)}
        data-test-subj="pplBuilderStructuralToggle"
      />
    )}
  </div>
);

interface QuickFilterMenuProps {
  presets: Array<ResolvedFilterPreset & { active: boolean }>;
  onToggle: (preset: ResolvedFilterPreset) => void;
  /** Why the quick filters couldn't tell which field names hold data, when the check failed. */
  checkFailed?: boolean;
}

/**
 * One-click filters that fit the data. A filter in the query shows as checked, and picking it again
 * takes it out. One the dataset can't express is shown off, naming the field it needs.
 */
export const QuickFilterMenu: React.FC<QuickFilterMenuProps> = ({
  presets,
  onToggle,
  checkFailed,
}) => {
  const label = i18n.translate('explore.pplBuilder.quickFilters', {
    defaultMessage: 'Quick filters',
  });
  const options = useMemo<SearchMenuOption[]>(
    () =>
      presets.map((resolved) => {
        const unavailable = !!resolved.missingFields?.length;
        return {
          key: resolved.preset.id,
          label: resolved.preset.label,
          description: resolved.preset.description,
          filterText: resolved.preset.label,
          selected: resolved.active,
          disabled: unavailable,
          tooltip: unavailable ? missingFieldsTooltip(resolved.missingFields ?? []) : undefined,
          onSelect: () => onToggle(resolved),
          dataTestSubj: `pplBuilderQuickFilterOption-${resolved.preset.id}`,
        };
      }),
    [presets, onToggle]
  );

  if (presets.length === 0) return null;

  return (
    <SearchPopoverMenu
      options={options}
      checkable
      keepOpenOnSelect
      searchPlaceholder={i18n.translate('explore.pplBuilder.searchQuickFilters', {
        defaultMessage: 'Search quick filters…',
      })}
      emptyMessage={i18n.translate('explore.pplBuilder.noMatchingQuickFilter', {
        defaultMessage: 'No matching quick filter',
      })}
      trigger={(toggle) => ({
        anchor: (
          <EuiButtonEmpty
            size="xs"
            iconType="bolt"
            className="plqGhostAdd"
            onClick={toggle}
            data-test-subj="pplBuilderQuickFilters"
            title={
              checkFailed
                ? i18n.translate('explore.pplBuilder.fieldCheckFailed', {
                    defaultMessage:
                      "Couldn't check which fields hold data, so filters on alternate names match all of them",
                  })
                : undefined
            }
          >
            {label}
          </EuiButtonEmpty>
        ),
      })}
    />
  );
};
