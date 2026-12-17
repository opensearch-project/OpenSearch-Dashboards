/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { i18n } from '@osd/i18n';
import { EuiIcon } from '@elastic/eui';
import { BuilderAction } from './build_ppl';
import { FieldMenu } from './field_menu';
import { SearchPopoverMenu } from './search_popover_menu';
import { Sort } from './types';
import { ControlGroup, GhostAddButton, RemoveButton } from '../../../components/query_builder';

interface SortRowProps {
  sort?: Sort;
  columns: string[];
  dispatch: React.Dispatch<BuilderAction>;
}

const DESC = 'desc';
const ASC = 'asc';

export const SortRow: React.FC<SortRowProps> = ({ sort, columns, dispatch }) => {
  if (!sort) {
    return (
      <GhostAddButton
        label={i18n.translate('explore.pplBuilder.sort', { defaultMessage: 'Sort' })}
        onClick={() =>
          dispatch({ type: 'SET_SORT', sort: { column: columns[0] ?? '', desc: true } })
        }
        dataTestSubj="pplBuilderAddSort"
      />
    );
  }

  const descLabel = i18n.translate('explore.pplBuilder.sortDesc', { defaultMessage: 'Desc' });
  const ascLabel = i18n.translate('explore.pplBuilder.sortAsc', { defaultMessage: 'Asc' });
  const setColumn = (column: string) => dispatch({ type: 'SET_SORT', sort: { ...sort, column } });

  return (
    <ControlGroup dataTestSubj="pplBuilderSortChip">
      <FieldMenu
        options={columns}
        value={sort.column}
        onChange={setColumn}
        triggerClassName="plqAggTrigger"
        placeholder={i18n.translate('explore.pplBuilder.sortColumnPlaceholder', {
          defaultMessage: 'column',
        })}
        dataTestSubj="pplBuilderSortColumn"
      />
      <SearchPopoverMenu
        searchable={false}
        checkable
        multiSelect={false}
        options={[
          { id: DESC, label: descLabel },
          { id: ASC, label: ascLabel },
        ].map((option) => ({
          key: option.id,
          label: option.label,
          selected: (option.id === DESC) === sort.desc,
          onSelect: () =>
            dispatch({ type: 'SET_SORT', sort: { ...sort, desc: option.id === DESC } }),
          dataTestSubj: `pplBuilderSortDirection-${option.id}`,
        }))}
        searchPlaceholder=""
        emptyMessage=""
        trigger={(toggle, isOpen) => ({
          anchor: (
            <button
              type="button"
              className="plqAggTrigger"
              onClick={toggle}
              aria-haspopup="listbox"
              aria-expanded={isOpen}
              aria-label={i18n.translate('explore.pplBuilder.sortDirection', {
                defaultMessage: 'Sort direction: {direction}',
                values: { direction: sort.desc ? descLabel : ascLabel },
              })}
              data-test-subj="pplBuilderSortDirection"
            >
              <span className="plqAggTrigger__label">{sort.desc ? descLabel : ascLabel}</span>
              <EuiIcon type="arrowDown" size="s" className="plqAggTrigger__caret" />
            </button>
          ),
        })}
      />
      <RemoveButton
        ariaLabel={i18n.translate('explore.pplBuilder.removeSort', {
          defaultMessage: 'Remove sort',
        })}
        onClick={() => dispatch({ type: 'REMOVE_SORT' })}
        dataTestSubj="pplBuilderRemoveSort"
      />
    </ControlGroup>
  );
};
