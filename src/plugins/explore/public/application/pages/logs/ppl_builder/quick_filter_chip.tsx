/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { EuiBadge, EuiIcon, EuiToolTip } from '@elastic/eui';
import { i18n } from '@osd/i18n';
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
  const removeLabel = i18n.translate('explore.pplBuilder.removeQuickFilter', {
    defaultMessage: 'Remove {name}',
    values: { name: label },
  });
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
  // The chip is an OUI badge: its label (when there is a value to change) and its remove icon are
  // two buttons of it, with the focus and hover styling OUI gives them.
  const badge = (extra: Partial<React.ComponentProps<typeof EuiBadge>> = {}) => (
    <EuiBadge
      color="hollow"
      className="plqWhereChip plqWhereChip--quick"
      iconType="cross"
      iconSide="right"
      iconOnClick={onRemove}
      iconOnClickAriaLabel={removeLabel}
      closeButtonProps={{ 'data-test-subj': `pplBuilderQuickChipRemove-${id}` }}
      data-test-subj={`pplBuilderQuickChipLabel-${id}`}
      {...extra}
    >
      {body}
    </EuiBadge>
  );

  const chip = valueEdit ? (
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
            {badge({
              onClick: open,
              onClickAriaLabel: i18n.translate('explore.pplBuilder.quickChipEdit', {
                defaultMessage: 'Change {name}',
                values: { name: label },
              }),
              'aria-haspopup': 'listbox',
              'aria-expanded': isOpen,
            } as Partial<React.ComponentProps<typeof EuiBadge>>)}
          </EuiToolTip>
        ),
      })}
    />
  ) : (
    <EuiToolTip content={tooltip} position="top">
      {badge()}
    </EuiToolTip>
  );

  return (
    <span className="plqWhereChip__quickWrap" data-test-subj={`pplBuilderQuickChip-${id}`}>
      {chip}
    </span>
  );
};
