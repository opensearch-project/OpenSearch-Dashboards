/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import classNames from 'classnames';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { i18n } from '@osd/i18n';
import { EuiButtonEmpty, EuiButtonIcon, EuiIcon, EuiIconTip, EuiToolTip } from '@elastic/eui';
import { ProfileScope, ResolvedFilterPreset } from './profile';
import { SearchMenuOption, SearchPopoverMenu } from './search_popover_menu';
import { SegmentedButtons } from './segmented_buttons';

const STRUCTURAL_ID = 'structural-toggle';

/** What a missing field means to the user, for a tooltip on an option that is off. */
export const missingFieldsTooltip = (missing: string[]) =>
  i18n.translate('explore.pplBuilder.needsFields', {
    defaultMessage: 'Not available: this dataset has no {fields}',
    values: { fields: missing.join(', ') },
  });

interface ScopeSwitchProps {
  label: string;
  /** Tells a second row from the first in test ids and element ids; the first has none. */
  idSuffix?: string;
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

/** One row of choices for which spans a query is about, ending with an on/off button (e.g. roots). */
export const ScopeSwitch: React.FC<ScopeSwitchProps> = ({
  label,
  idSuffix = '',
  hint,
  scopes,
  activeId,
  onChange,
  structuralToggle,
}) => {
  // OUI's button group has no tooltip on an option, so what is off, and why, is said once here.
  const unavailable = [
    ...scopes.filter((scope) => scope.missingFields?.length),
    ...(structuralToggle?.missingFields?.length
      ? [{ label: structuralToggle.label, missingFields: structuralToggle.missingFields }]
      : []),
  ];
  const unavailableText = unavailable.length
    ? i18n.translate('explore.pplBuilder.scopeUnavailable', {
        defaultMessage: 'Not available for this dataset: {items}',
        values: {
          items: unavailable
            .map((item) => `${item.label} (no ${(item.missingFields ?? []).join(', ')})`)
            .join('; '),
        },
      })
    : undefined;
  return (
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
      <SegmentedButtons
        legend={label}
        options={scopes.map((scope) => ({
          id: scope.id,
          label: scope.label,
          testId: `pplBuilderScope${idSuffix}-${scope.id}`,
          disabled: !!scope.missingFields?.length,
        }))}
        selected={[activeId]}
        onChange={onChange}
      />
      {structuralToggle && (
        <>
          <span className="plqScope__divider" aria-hidden="true" />
          <SegmentedButtons
            legend={structuralToggle.label}
            options={[
              {
                id: STRUCTURAL_ID,
                label: structuralToggle.label,
                testId: 'pplBuilderStructuralToggle',
                disabled: !!structuralToggle.missingFields?.length,
              },
            ]}
            multi
            selected={structuralToggle.active ? [STRUCTURAL_ID] : []}
            onChange={() => structuralToggle.onChange(!structuralToggle.active)}
          />
        </>
      )}
      {unavailableText && (
        <EuiIconTip
          className="plqScope__hint"
          type="alert"
          color="warning"
          size="s"
          content={unavailableText}
          aria-label={unavailableText}
          data-test-subj="pplBuilderScopeUnavailable"
        />
      )}
    </div>
  );
};

interface PinnedFilterProps {
  id: string;
  label: string;
  field: string;
  values: string[];
  fixedOptions?: Array<{ value: string; label: string }>;
  missingFields?: string[];
  /** The values to offer; rejects when they can't be loaded, and may be cancelled with `signal`. */
  getValues: (field: string, searchTerm?: string, signal?: AbortSignal) => Promise<string[]>;
  onChange: (values: string[]) => void;
}

/** A field with a row of its own: pick one or more of its values, or leave it on any. */
export const PinnedFilter: React.FC<PinnedFilterProps> = ({
  id,
  label,
  field,
  values,
  fixedOptions,
  missingFields,
  getValues,
  onChange,
}) => {
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const requestSeq = useRef(0);
  const controllerRef = useRef<AbortController | null>(null);
  const lastTerm = useRef<string | undefined>();
  const live = useRef(true);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
      controllerRef.current?.abort();
    };
  }, []);

  const load = (searchTerm?: string) => {
    if (fixedOptions) return;
    lastTerm.current = searchTerm;
    const seq = ++requestSeq.current;
    // A request a newer keystroke replaces is cancelled, not left to scan the index for nothing.
    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;
    setLoading(true);
    const settle = (apply: () => void) => {
      if (!live.current || seq !== requestSeq.current) return;
      apply();
      setLoading(false);
    };
    getValues(field, searchTerm, controller.signal).then(
      (found) =>
        settle(() => {
          // An empty string is not a choice: it would be a row with no label.
          setSuggestions(found.filter((value) => value !== ''));
          setFailed(false);
        }),
      () =>
        // Said as a failure, not as a field with no values; a typed value is still taken.
        settle(() => {
          setSuggestions([]);
          setFailed(true);
        })
    );
  };

  const toggle = (value: string) =>
    onChange(values.includes(value) ? values.filter((v) => v !== value) : [...values, value]);
  // A value picked earlier stays listed, checked, even when a search no longer returns it.
  const labelOf = (value: string) =>
    fixedOptions?.find((option) => option.value === value)?.label ?? value;
  const options: SearchMenuOption[] = (
    fixedOptions
      ? fixedOptions.map((option) => option.value)
      : [...suggestions, ...values.filter((value) => !suggestions.includes(value))]
  ).map((value) => ({
    key: value,
    label: labelOf(value),
    selected: values.includes(value),
    onSelect: () => toggle(value),
    dataTestSubj: `pplBuilderPinnedOption-${id}-${value}`,
  }));

  const disabled = !!missingFields?.length;
  const display = values.length
    ? values.map(labelOf).join(', ')
    : i18n.translate('explore.pplBuilder.pinnedAny', { defaultMessage: 'Any' });

  return (
    <div className="plqScope" data-test-subj={`pplBuilderPinned-${id}`}>
      <span className="plqRow__label">{label}</span>
      <SearchPopoverMenu
        options={options}
        checkable
        keepOpenOnSelect
        loading={loading}
        error={
          failed && !fixedOptions
            ? {
                message: i18n.translate('explore.pplBuilder.pinnedLoadFailed', {
                  defaultMessage: "Couldn't load values.",
                }),
                retryLabel: i18n.translate('explore.pplBuilder.pinnedRetry', {
                  defaultMessage: 'Retry',
                }),
                onRetry: () => load(lastTerm.current),
              }
            : undefined
        }
        rankByQuery
        onOpen={() => load()}
        onSearchChange={(searchTerm) => load(searchTerm)}
        allowCreate={
          fixedOptions
            ? undefined
            : {
                onCreate: (value) => !values.includes(value) && onChange([...values, value]),
                dataTestSubj: `pplBuilderPinnedCreate-${id}`,
              }
        }
        searchPlaceholder={i18n.translate('explore.pplBuilder.pinnedSearch', {
          defaultMessage: 'Value…',
        })}
        emptyMessage={i18n.translate('explore.pplBuilder.pinnedEmpty', {
          defaultMessage: 'Type a value',
        })}
        searchDataTestSubj={`pplBuilderPinnedSearch-${id}`}
        trigger={(openMenu, isOpen) => ({
          anchor: (
            <EuiToolTip content={disabled ? missingFieldsTooltip(missingFields ?? []) : undefined}>
              <div className="plqPinned__control">
                {disabled && (
                  <span id={`plqPinnedReason-${id}`} className="euiScreenReaderOnly">
                    {missingFieldsTooltip(missingFields ?? [])}
                  </span>
                )}
                <button
                  type="button"
                  aria-label={`${label}: ${display}`}
                  aria-haspopup="listbox"
                  aria-expanded={isOpen}
                  // Not natively disabled, so it stays focusable and its reason is read out.
                  aria-disabled={disabled}
                  aria-describedby={disabled ? `plqPinnedReason-${id}` : undefined}
                  className={classNames('plqPinned__button', {
                    'plqPinned__button--set': values.length > 0,
                    'plqPinned__button--disabled': disabled,
                  })}
                  onClick={disabled ? undefined : openMenu}
                  data-test-subj={`pplBuilderPinnedButton-${id}`}
                >
                  <span className="plqPinned__text">{display}</span>
                  <EuiIcon type="arrowDown" size="s" />
                </button>
                {values.length > 0 && (
                  <EuiButtonIcon
                    className="plqPinned__clear"
                    iconType="cross"
                    size="s"
                    color="text"
                    aria-label={i18n.translate('explore.pplBuilder.pinnedClear', {
                      defaultMessage: 'Clear {label}',
                      values: { label },
                    })}
                    onClick={() => onChange([])}
                    data-test-subj={`pplBuilderPinnedClear-${id}`}
                  />
                )}
              </div>
            </EuiToolTip>
          ),
        })}
      />
    </div>
  );
};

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
          plainLabel: true,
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

  const failedText = i18n.translate('explore.pplBuilder.fieldCheckFailed', {
    defaultMessage:
      "Couldn't check which fields hold data, so filters on alternate names match all of them",
  });

  return (
    <>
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
              aria-describedby={checkFailed ? 'plqFieldCheckFailed' : undefined}
            >
              {label}
            </EuiButtonEmpty>
          ),
        })}
      />
      {checkFailed && (
        // A warning beside the button, reachable by keyboard and touch, not only hover text on it.
        <EuiIconTip
          type="alert"
          color="warning"
          size="s"
          content={failedText}
          aria-label={failedText}
          data-test-subj="pplBuilderFieldCheckFailed"
        />
      )}
      {checkFailed && (
        <span id="plqFieldCheckFailed" className="euiScreenReaderOnly">
          {failedText}
        </span>
      )}
    </>
  );
};
