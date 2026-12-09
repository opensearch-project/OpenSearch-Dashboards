/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { EuiIcon, EuiToolTip } from '@elastic/eui';
import { i18n } from '@osd/i18n';
import { RemoveButton } from '../../../components/query_builder';
import { SearchPopoverMenu } from './search_popover_menu';

export interface QuickFilterChipProps {
  /** Which chip it is, for test ids. */
  id: string;
  /** The query's filters this chip stands for, which get no chips of their own. */
  filterIds: string[];
  /** The preset's name, with its value in it when it has one ("Slower than 1s"). */
  label: string;
  /** What the preset means, for the tooltip. */
  description?: string;
  /** The query it writes, for the tooltip. */
  queryText: string;
  /** A value that can be changed from the chip: the flyout's title, its choices and the current one. */
  valueEdit?: {
    title: string;
    options: Array<{ value: string; label: string }>;
    selected?: string;
    onSelect: (value: string) => void;
  };
  onRemove: () => void;
}

/**
 * A quick filter in the Where line: one chip for what the preset does, with its bolt and name, so
 * it reads apart from a filter you added. Hover says what it means and the query it writes; when
 * it has a value (a duration, a token count) the label opens a flyout to change it.
 */
export const QuickFilterChip: React.FC<QuickFilterChipProps> = ({
  id,
  label,
  description,
  queryText,
  valueEdit,
  onRemove,
}) => {
  const body = (
    <>
      <EuiIcon type="bolt" size="s" className="plqWhereChip__bolt" aria-hidden="true" />
      <span className="plqWhereChip__quickLabel">{label}</span>
    </>
  );
  const tooltip = (
    <div className="plqQuickTooltip">
      {description && <div>{description}</div>}
      {queryText && <code className="plqQuickTooltip__query">{queryText}</code>}
    </div>
  );

  return (
    <span className="plqWhereChip plqWhereChip--quick" data-test-subj={`pplBuilderQuickChip-${id}`}>
      {valueEdit ? (
        <SearchPopoverMenu
          searchable={false}
          checkable
          multiSelect={false}
          options={valueEdit.options.map((option) => ({
            key: option.value,
            label: option.label,
            selected: option.value === valueEdit.selected,
            onSelect: () => valueEdit.onSelect(option.value),
            dataTestSubj: `pplBuilderQuickChipOption-${id}-${option.value}`,
          }))}
          searchPlaceholder=""
          emptyMessage=""
          title={valueEdit.title}
          trigger={(open, isOpen) => ({
            anchor: (
              // The tooltip stays out of the way of the open flyout.
              <EuiToolTip content={isOpen ? undefined : tooltip} position="top">
                <button
                  type="button"
                  className="plqWhereChip__quickButton"
                  aria-haspopup="listbox"
                  aria-expanded={isOpen}
                  aria-label={i18n.translate('explore.pplBuilder.quickChipEdit', {
                    defaultMessage: 'Change {name}',
                    values: { name: label },
                  })}
                  onClick={open}
                  data-test-subj={`pplBuilderQuickChipLabel-${id}`}
                >
                  {body}
                </button>
              </EuiToolTip>
            ),
          })}
        />
      ) : (
        <EuiToolTip content={tooltip} position="top">
          <span
            className="plqWhereChip__quickButton plqWhereChip__quickButton--static"
            tabIndex={0}
            data-test-subj={`pplBuilderQuickChipLabel-${id}`}
          >
            {body}
          </span>
        </EuiToolTip>
      )}
      <RemoveButton
        variant="chip"
        ariaLabel={i18n.translate('explore.pplBuilder.removeQuickFilter', {
          defaultMessage: 'Remove {name}',
          values: { name: label },
        })}
        onClick={onRemove}
        dataTestSubj={`pplBuilderQuickChipRemove-${id}`}
      />
    </span>
  );
};
