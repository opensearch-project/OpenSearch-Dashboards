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

import './_table_cell.scss';

import React, { useState, useCallback } from 'react';
import {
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
import { DocViewFilterFn } from '../../doc_views/doc_views_types';

export interface TableCellProps {
  columnId: string;
  isTimeField?: boolean;
  onFilter?: DocViewFilterFn;
  filterable?: boolean;
  fieldMapping?: any;
  sanitizedCellValue: string;
}

const TableCellUI = ({
  columnId,
  isTimeField,
  onFilter,
  fieldMapping,
  sanitizedCellValue,
}: TableCellProps) => {
  const [isPopoverOpen, setIsPopoverOpen] = useState(false);
  const closePopover = useCallback(() => setIsPopoverOpen(false), []);
  const togglePopover = useCallback(() => setIsPopoverOpen((o: boolean) => !o), []);

  // Get raw text value for copying (strip HTML)
  const rawValue =
    typeof fieldMapping === 'object'
      ? JSON.stringify(fieldMapping, null, 2)
      : String(fieldMapping ?? '');

  const copyLabel = i18n.translate('discover.copyValue', {
    defaultMessage: 'Copy value',
  });

  const expandButton = (
    <EuiButtonIcon
      size="xs"
      onClick={togglePopover}
      iconType="expand"
      aria-label={i18n.translate('discover.expandValue', {
        defaultMessage: 'Expand value',
      })}
      data-test-subj="expandValue"
      className="osdDocTableCell__expandButton"
    />
  );

  const content = (
    <>
      <span
        className="osdDocTableCell__dataField"
        data-test-subj="osdDocTableCellDataField"
        // eslint-disable-next-line react/no-danger
        dangerouslySetInnerHTML={{ __html: sanitizedCellValue }}
      />
      <span className="osdDocTableCell__filter" data-test-subj="osdDocTableCellFilter">
        <EuiCopy textToCopy={rawValue}>
          {(copy) => (
            <EuiToolTip content={copyLabel}>
              <EuiButtonIcon
                size="xs"
                onClick={copy}
                iconType="copy"
                aria-label={copyLabel}
                data-test-subj="copyValue"
                className="osdDocTableCell__filterButton"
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
          <div style={{ maxWidth: '500px', maxHeight: '400px' }}>
            <EuiFlexGroup alignItems="center" justifyContent="spaceBetween" gutterSize="s">
              <EuiFlexItem grow={false}>
                <EuiText size="xs" color="subdued">
                  <strong>{columnId}</strong>
                </EuiText>
              </EuiFlexItem>
              <EuiFlexItem grow={false}>
                <EuiCopy textToCopy={rawValue}>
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
              language={typeof fieldMapping === 'object' ? 'json' : 'plaintext'}
              paddingSize="s"
              fontSize="s"
              isCopyable={false}
              overflowHeight={300}
            >
              {rawValue || '—'}
            </EuiCodeBlock>
          </div>
        </EuiPopover>
        <EuiToolTip
          content={i18n.translate('discover.filterForValue', {
            defaultMessage: 'Filter for value',
          })}
        >
          <EuiButtonIcon
            size="xs"
            onClick={() => onFilter?.(columnId, fieldMapping, '+')}
            iconType="magnifyWithPlus"
            aria-label={i18n.translate('discover.filterForValue', {
              defaultMessage: 'Filter for value',
            })}
            data-test-subj="filterForValue"
            className="osdDocTableCell__filterButton"
          />
        </EuiToolTip>
        <EuiToolTip
          content={i18n.translate('discover.filterOutValue', {
            defaultMessage: 'Filter out value',
          })}
        >
          <EuiButtonIcon
            size="xs"
            onClick={() => onFilter?.(columnId, fieldMapping, '-')}
            iconType="magnifyWithMinus"
            aria-label={i18n.translate('discover.filterOutValue', {
              defaultMessage: 'Filter out value',
            })}
            data-test-subj="filterOutValue"
            className="osdDocTableCell__filterButton"
          />
        </EuiToolTip>
      </span>
    </>
  );

  return isTimeField ? (
    <td data-test-subj="docTableField" className="osdDocTableCell eui-textNoWrap">
      {content}
    </td>
  ) : (
    <td
      data-test-subj="docTableField"
      className="osdDocTableCell eui-textBreakAll eui-textBreakWord"
    >
      <div className="truncate-by-height">{content}</div>
    </td>
  );
};

export const TableCell = React.memo(TableCellUI);
