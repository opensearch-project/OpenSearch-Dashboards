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

import {
  EuiSmallButtonIcon,
  EuiButtonIcon,
  EuiToolTip,
  EuiCopy,
  EuiPopover,
  EuiCodeBlock,
  EuiFlexGroup,
  EuiFlexItem,
  EuiButton,
  EuiSpacer,
  EuiText,
} from '@elastic/eui';
import { i18n } from '@osd/i18n';
import dompurify from 'dompurify';
import React, { useCallback, useState } from 'react';
import { IndexPattern } from '../../../opensearch_dashboards_services';
import { DocViewFilterFn, OpenSearchSearchHit } from '../../doc_views/doc_views_types';
import { fetchSourceTypeDataCell } from '../data_grid/data_grid_table_cell_value';
import { TableCell } from './table_cell';

// Component for _source cell with popover
interface SourceCellWithPopoverProps {
  row: OpenSearchSearchHit;
  colName: string;
  indexPattern: IndexPattern;
  isShortDots: boolean;
  rawSource: string;
  copyLabel: string;
}

const SourceCellWithPopover = ({
  row,
  colName,
  indexPattern,
  isShortDots,
  rawSource,
  copyLabel,
}: SourceCellWithPopoverProps) => {
  const [isPopoverOpen, setIsPopoverOpen] = useState(false);
  const closePopover = useCallback(() => setIsPopoverOpen(false), []);
  const togglePopover = useCallback(() => setIsPopoverOpen((o: boolean) => !o), []);

  const expandButton = (
    <EuiButtonIcon
      size="xs"
      onClick={togglePopover}
      iconType="expand"
      aria-label={i18n.translate('discover.expandDocument', {
        defaultMessage: 'Expand document',
      })}
      data-test-subj="expandDocument"
      className="osdDocTableCell__expandButton"
    />
  );

  return (
    <td
      key={colName}
      className="osdDocTableCell eui-textBreakAll eui-textBreakWord osdDocTableCell__source"
      data-test-subj="docTableField"
    >
      <div className="osdDocTableCell__sourceContent">
        <div className="truncate-by-height osdDocTableCell__sourceText">
          {fetchSourceTypeDataCell(indexPattern, row, colName, false, isShortDots)}
        </div>
        <span className="osdDocTableCell__sourceIcons">
          <EuiCopy textToCopy={rawSource}>
            {(copy) => (
              <EuiToolTip content={copyLabel}>
                <EuiButtonIcon
                  size="xs"
                  onClick={copy}
                  iconType="copy"
                  aria-label={copyLabel}
                  data-test-subj="copyDocument"
                  className="osdDocTableCell__iconButton"
                />
              </EuiToolTip>
            )}
          </EuiCopy>
          <EuiPopover
            button={expandButton}
            isOpen={isPopoverOpen}
            closePopover={closePopover}
            anchorPosition="downLeft"
            panelPaddingSize="m"
            panelClassName="osdDocTableCell__popoverPanel"
          >
            <div style={{ maxWidth: '600px', maxHeight: '500px' }}>
              <EuiFlexGroup alignItems="center" justifyContent="spaceBetween" gutterSize="s">
                <EuiFlexItem grow={false}>
                  <EuiText size="xs" color="subdued">
                    <strong>_source</strong>
                  </EuiText>
                </EuiFlexItem>
                <EuiFlexItem grow={false}>
                  <EuiCopy textToCopy={rawSource}>
                    {(copy) => (
                      <EuiButton size="s" fill iconType="copyClipboard" onClick={copy}>
                        {copyLabel}
                      </EuiButton>
                    )}
                  </EuiCopy>
                </EuiFlexItem>
              </EuiFlexGroup>
              <EuiSpacer size="s" />
              <EuiCodeBlock
                language="json"
                paddingSize="s"
                fontSize="s"
                isCopyable={false}
                overflowHeight={400}
              >
                {rawSource}
              </EuiCodeBlock>
            </div>
          </EuiPopover>
        </span>
      </div>
    </td>
  );
};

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
          className="osdDocTableCell__toggleButton"
          color="text"
          onClick={handleExpanding}
          iconType={isExpanded ? 'minimize' : 'expand'}
          aria-label={i18n.translate('discover.defaultTable.docTableExpandToggleColumnLabel', {
            defaultMessage: `Toggle row details`,
          })}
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

        if (fieldInfo?.type === '_source') {
          const rawSource = JSON.stringify(row._source, null, 2);
          const copyLabel = i18n.translate('discover.copyValue', {
            defaultMessage: 'Copy value',
          });

          return (
            <SourceCellWithPopover
              key={colName}
              row={row}
              colName={colName}
              indexPattern={indexPattern}
              isShortDots={isShortDots}
              rawSource={rawSource}
              copyLabel={copyLabel}
            />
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

        const isTimeOrDateField =
          indexPattern.timeFieldName === colName || fieldInfo?.type === 'date';

        if (fieldInfo?.filterable === false) {
          return (
            <td
              key={colName}
              data-test-subj="docTableField"
              className={`osdDocTableCell ${
                isTimeOrDateField ? 'eui-textNoWrap' : 'eui-textBreakAll eui-textBreakWord'
              }`}
            >
              {isTimeOrDateField ? (
                /* eslint-disable-next-line react/no-danger */
                <span dangerouslySetInnerHTML={{ __html: sanitizedCellValue }} />
              ) : (
                <div className="truncate-by-height">
                  {/* eslint-disable-next-line react/no-danger */}
                  <span dangerouslySetInnerHTML={{ __html: sanitizedCellValue }} />
                </div>
              )}
            </td>
          );
        }

        return (
          <TableCell
            key={colName}
            columnId={colName}
            onFilter={onFilter}
            isTimeField={isTimeOrDateField}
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
