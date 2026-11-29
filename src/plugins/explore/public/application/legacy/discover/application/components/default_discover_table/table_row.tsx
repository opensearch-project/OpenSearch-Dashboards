/*
 * SPDX-License-Identifier: Apache-2.0
 *
 * The OpenSearch Contributors require contributions made to
 * this file be licensed under the Apache-2.0 license or a
 * compatible open source license.
 *
 * Any modifications Copyright OpenSearch Contributors. See
 * GitHub history for details.
 */

import { EuiSmallButtonIcon } from '@elastic/eui';
import { i18n } from '@osd/i18n';
import dompurify from 'dompurify';
import React, { useCallback } from 'react';
import { IndexPattern } from '../../../opensearch_dashboards_services';
import { DocViewFilterFn, OpenSearchSearchHit } from '../../doc_views/doc_views_types';
import { fetchSourceTypeDataCell } from '../data_grid/data_grid_table_cell_value';
import { TableCell } from './table_cell';
import { isSourceColumn } from '../../../../../../helpers/is_source_column';

export interface TableRowProps {
  row: OpenSearchSearchHit;
  columns: string[];
  indexPattern: IndexPattern;
  onRemoveColumn?: (column: string) => void;
  onAddColumn?: (column: string) => void;
  onFilter?: DocViewFilterFn;
  onClose?: () => void;
  isShortDots: boolean;
  isExpanded?: boolean;
  onToggleExpand?: (row: OpenSearchSearchHit) => void;
}

const TableRowUI = ({
  row,
  columns,
  indexPattern,
  onFilter,
  isShortDots,
  isExpanded = false,
  onToggleExpand,
}: TableRowProps) => {
  const flattened = indexPattern.flattenHit(row);
  const handleExpanding = useCallback(() => {
    onToggleExpand?.(row);
  }, [onToggleExpand, row]);

  const tableRow = (
    <tr key={row._id} className={row.isAnchor ? 'osdDocTable__row--highlight' : ''}>
      <td data-test-subj="docTableExpandToggleColumn" className="osdDocTableCell__toggleDetails">
        <EuiSmallButtonIcon
          color="text"
          onClick={handleExpanding}
          iconType={isExpanded ? 'arrowDown' : 'arrowRight'}
          aria-label={i18n.translate(
            'explore.discover.defaultTable.docTableExpandToggleColumnLabel',
            {
              defaultMessage: `Toggle row details`,
            }
          )}
          data-test-subj="docTableExpandToggleColumn"
        />
      </td>
      {columns.map((colName) => {
        const fieldInfo = indexPattern.fields.getByName(colName);
        const fieldMapping = flattened[colName];

        if (typeof row === 'undefined') {
          return (
            <td
              key={colName}
              data-test-subj="docTableField"
              className="osdDocTableCell eui-textBreakAll eui-textBreakWord"
            >
              <span>-</span>
            </td>
          );
        }

        if (isSourceColumn(colName, fieldInfo)) {
          return (
            <td
              key={colName}
              className="osdDocTableCell eui-textBreakAll eui-textBreakWord osdDocTableCell__source"
              data-test-subj="docTableField"
            >
              <div className="truncate-by-height">
                {fetchSourceTypeDataCell(indexPattern, row, colName, false, isShortDots)}
              </div>
            </td>
          );
        }

        const formattedValue = indexPattern.formatField(row, colName);

        if (typeof formattedValue === 'undefined') {
          return (
            <td
              key={colName}
              data-test-subj="docTableField"
              className="osdDocTableCell eui-textBreakAll eui-textBreakWord"
            >
              <span>-</span>
            </td>
          );
        }

        const sanitizedCellValue = dompurify.sanitize(formattedValue);

        if (!fieldInfo?.filterable) {
          return (
            <td
              key={colName}
              data-test-subj="docTableField"
              className={`osdDocTableCell ${
                indexPattern.timeFieldName === colName
                  ? 'eui-textNoWrap'
                  : 'eui-textBreakAll eui-textBreakWord'
              }`}
            >
              <div className="truncate-by-height">
                {/* eslint-disable-next-line react/no-danger */}
                <span dangerouslySetInnerHTML={{ __html: sanitizedCellValue }} />
              </div>
            </td>
          );
        }

        return (
          <TableCell
            key={colName}
            columnId={colName}
            onFilter={onFilter}
            isTimeField={indexPattern.timeFieldName === colName}
            fieldMapping={fieldMapping}
            sanitizedCellValue={sanitizedCellValue}
          />
        );
      })}
    </tr>
  );

  return tableRow;
};

export const TableRow = React.memo(TableRowUI);
