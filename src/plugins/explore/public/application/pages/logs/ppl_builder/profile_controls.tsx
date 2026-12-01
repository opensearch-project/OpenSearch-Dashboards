/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo } from 'react';
import { i18n } from '@osd/i18n';
import { EuiButtonEmpty, EuiButtonGroup } from '@elastic/eui';
import { ProfileScope, ResolvedFilterPreset } from './builder_profile';
import { SearchMenuOption, SearchPopoverMenu } from './search_popover_menu';

// OUI mirrors an option's `id` onto its hidden radio as `data-test-subj`, so the id differs from
// the explicit test subject on the visible label to keep a test-id query to one element.
const SCOPE_ID_PREFIX = 'scope-';

interface ScopeSwitchProps {
  label: string;
  scopes: ProfileScope[];
  activeId: string;
  onChange: (scopeId: string) => void;
}

/** Picks which spans a query is about (all, only root, only a kind of work, ...). */
export const ScopeSwitch: React.FC<ScopeSwitchProps> = ({ label, scopes, activeId, onChange }) => (
  <div className="plqScope" data-test-subj="pplBuilderScope">
    <span className="plqRow__label">{label}</span>
    <EuiButtonGroup
      legend={label}
      buttonSize="compressed"
      options={scopes.map((scope) => ({
        id: `${SCOPE_ID_PREFIX}${scope.id}`,
        label: scope.label,
        'data-test-subj': `pplBuilderScope-${scope.id}`,
      }))}
      idSelected={`${SCOPE_ID_PREFIX}${activeId}`}
      onChange={(id) => onChange(id.slice(SCOPE_ID_PREFIX.length))}
    />
  </div>
);

interface QuickFilterMenuProps {
  presets: ResolvedFilterPreset[];
  onAdd: (preset: ResolvedFilterPreset) => void;
}

/** One-click filters that fit the data: adds an ordinary Where filter the user can then edit. */
export const QuickFilterMenu: React.FC<QuickFilterMenuProps> = ({ presets, onAdd }) => {
  const label = i18n.translate('explore.pplBuilder.quickFilters', {
    defaultMessage: 'Quick filters',
  });
  const options = useMemo<SearchMenuOption[]>(
    () =>
      presets.map((resolved) => ({
        key: resolved.preset.id,
        label: resolved.preset.label,
        description: resolved.preset.description,
        filterText: resolved.preset.label,
        onSelect: () => onAdd(resolved),
        dataTestSubj: `pplBuilderQuickFilterOption-${resolved.preset.id}`,
      })),
    [presets, onAdd]
  );

  if (presets.length === 0) return null;

  return (
    <SearchPopoverMenu
      options={options}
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
          >
            {label}
          </EuiButtonEmpty>
        ),
      })}
    />
  );
};
