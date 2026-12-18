/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo } from 'react';
import classNames from 'classnames';
import { i18n } from '@osd/i18n';
import { EuiButtonIcon, EuiIcon } from '@elastic/eui';
import { SearchPopoverMenu, SearchMenuOption } from './search_popover_menu';
import { useFieldLabel } from './field_labels';

interface OverTimeEntry {
  hint: string;
  tooltip: string;
  onSelect: () => void;
}

interface FieldMenuBaseProps {
  options: string[];
  placeholder?: string;
  triggerClassName?: string;
  renderTrigger?: (onToggle: () => void) => React.ReactNode;
  caretAriaLabel?: string;
  overTime?: OverTimeEntry;
  autoOpen?: boolean;
  dataTestSubj?: string;
}

interface SingleFieldMenuProps extends FieldMenuBaseProps {
  multi?: false;
  value: string;
  onChange: (field: string) => void;
}

interface MultiFieldMenuProps extends FieldMenuBaseProps {
  multi: true;
  value: string[];
  onChange: (fields: string[]) => void;
}

type FieldMenuProps = SingleFieldMenuProps | MultiFieldMenuProps;

export const FieldMenu: React.FC<FieldMenuProps> = (props) => {
  const {
    options,
    placeholder,
    triggerClassName,
    renderTrigger,
    caretAriaLabel,
    overTime,
    autoOpen,
    dataTestSubj,
  } = props;

  const fieldLabel = useFieldLabel();
  const selectedSet = useMemo(
    () => new Set(props.multi ? props.value : props.value ? [props.value] : []),
    [props.multi, props.value]
  );

  const choose = (field: string) => {
    if (props.multi) {
      const next = selectedSet.has(field)
        ? props.value.filter((f) => f !== field)
        : [...props.value, field];
      props.onChange(next);
    } else {
      props.onChange(field);
    }
  };

  const menuOptions = useMemo<SearchMenuOption[]>(() => {
    const rows: SearchMenuOption[] = [];
    if (overTime) {
      rows.push({
        key: '__overTime',
        filterText: `over time ${overTime.hint}`,
        group: i18n.translate('explore.pplBuilder.overTimeGroup', { defaultMessage: 'Over time' }),
        leadingIcon: 'clock',
        label: i18n.translate('explore.pplBuilder.overTime', { defaultMessage: 'over time' }),
        hint: overTime.hint,
        tooltip: overTime.tooltip,
        onSelect: overTime.onSelect,
        dataTestSubj: 'pplBuilderGroupByOverTime',
      });
    }
    const fieldsGroup = overTime
      ? i18n.translate('explore.pplBuilder.fieldsGroup', { defaultMessage: 'Fields' })
      : undefined;
    for (const field of options) {
      rows.push({
        key: field,
        label: fieldLabel(field),
        // A plain name keeps the field's path next to it, and search matches either.
        description: fieldLabel(field) !== field ? field : undefined,
        filterText: fieldLabel(field) !== field ? `${fieldLabel(field)} ${field}` : undefined,
        group: fieldsGroup,
        selected: selectedSet.has(field),
        onSelect: () => choose(field),
        dataTestSubj: `pplBuilderFieldOption-${field}`,
      });
    }
    return rows;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [options, overTime, selectedSet, fieldLabel]);

  const selectedLabel = props.multi
    ? props.value.map(fieldLabel).join(', ')
    : props.value
      ? fieldLabel(props.value)
      : props.value;

  return (
    <SearchPopoverMenu
      options={menuOptions}
      title={i18n.translate('explore.pplBuilder.fieldTitle', { defaultMessage: 'Field' })}
      checkable
      multiSelect={Boolean(props.multi)}
      rankByQuery
      keepOpenOnSelect={props.multi}
      autoOpen={autoOpen}
      allowCreate={{
        onCreate: choose,
        dataTestSubj: 'pplBuilderFieldOptionCreate',
      }}
      searchPlaceholder={i18n.translate('explore.pplBuilder.searchFields', {
        defaultMessage: 'Search fields…',
      })}
      emptyMessage={i18n.translate('explore.pplBuilder.noMatchingField', {
        defaultMessage: 'No matching field',
      })}
      searchDataTestSubj={dataTestSubj ? `${dataTestSubj}-search` : undefined}
      trigger={(toggle, isOpen) => {
        if (renderTrigger) {
          return {
            wrapperClassName: 'plqPills',
            leading: renderTrigger(toggle),
            anchor: (
              <EuiButtonIcon
                className="plqPills__caret"
                iconType="arrowDown"
                color="text"
                size="s"
                aria-label={caretAriaLabel}
                aria-haspopup="listbox"
                aria-expanded={isOpen}
                onClick={toggle}
              />
            ),
          };
        }
        return {
          anchor: (
            <button
              type="button"
              className={triggerClassName}
              onClick={toggle}
              aria-haspopup="listbox"
              aria-expanded={isOpen}
              aria-label={caretAriaLabel ?? placeholder}
              data-test-subj={dataTestSubj}
            >
              <span
                className={classNames('plqAggTrigger__label', {
                  'plqAggTrigger__label--placeholder': !selectedLabel,
                })}
              >
                {selectedLabel || placeholder}
              </span>
              <EuiIcon type="arrowDown" size="s" className="plqAggTrigger__caret" />
            </button>
          ),
        };
      }}
    />
  );
};
