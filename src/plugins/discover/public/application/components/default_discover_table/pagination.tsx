/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  EuiFlexGroup,
  EuiFlexItem,
  EuiPagination,
  EuiTextColor,
  EuiSelect,
  EuiText,
} from '@elastic/eui';
import React from 'react';
import { FormattedMessage } from '@osd/i18n/react';
import './_pagination.scss';

interface Props {
  pageCount: number;
  activePage: number;
  goToPage: (page: number) => void;
  startItem: number;
  endItem: number;
  totalItems?: number;
  sampleSize: number;
  rowsPerPage?: number;
  onChangeRowsPerPage?: (rowsPerPage: number) => void;
}

const ROWS_PER_PAGE_OPTIONS = [
  { value: '50', text: '50' },
  { value: '100', text: '100' },
  { value: '250', text: '250' },
  { value: '500', text: '500' },
];

export const Pagination = ({
  pageCount,
  activePage,
  goToPage,
  startItem,
  endItem,
  totalItems = 0,
  sampleSize,
  rowsPerPage = 100,
  onChangeRowsPerPage,
}: Props) => {
  const handleRowsPerPageChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const newRowsPerPage = parseInt(e.target.value, 10);
    if (onChangeRowsPerPage) {
      onChangeRowsPerPage(newRowsPerPage);
    }
  };

  return (
    <EuiFlexGroup
      className="osdDocTable_pagination"
      alignItems="center"
      justifyContent="spaceBetween"
      data-test-subj="osdDocTablePagination"
      gutterSize="m"
      style={{ paddingLeft: '6px', paddingRight: '8px' }}
    >
      <EuiFlexItem grow={false}>
        <EuiFlexGroup alignItems="center" gutterSize="s">
          <EuiFlexItem grow={false}>
            <EuiText size="s" color="subdued">
              <FormattedMessage
                id="discover.docTable.rowsPerPageLabel"
                defaultMessage="Rows per page:"
              />
            </EuiText>
          </EuiFlexItem>
          <EuiFlexItem grow={false}>
            <EuiSelect
              compressed
              options={ROWS_PER_PAGE_OPTIONS}
              value={rowsPerPage.toString()}
              onChange={handleRowsPerPageChange}
              aria-label="Rows per page"
              style={{ minWidth: '70px' }}
            />
          </EuiFlexItem>
        </EuiFlexGroup>
      </EuiFlexItem>

      <EuiFlexItem grow={false}>
        <EuiFlexGroup alignItems="center" gutterSize="m">
          {endItem >= sampleSize && (
            <EuiFlexItem grow={false}>
              <EuiTextColor color="subdued">
                <FormattedMessage
                  id="discover.docTable.limitedSearchResultLabel"
                  defaultMessage="Limited to {sampleSize} results. Refine your search."
                  values={{ sampleSize }}
                />
              </EuiTextColor>
            </EuiFlexItem>
          )}
          <EuiFlexItem grow={false}>
            <FormattedMessage
              id="discover.docTable.pagerControl.pagesCountLabel"
              defaultMessage="{startItem}&ndash;{endItem} of {totalItems}"
              values={{ startItem, endItem, totalItems }}
            />
          </EuiFlexItem>
          <EuiFlexItem grow={false}>
            <EuiPagination
              pageCount={pageCount}
              activePage={activePage}
              onPageClick={(currentPage: number) => goToPage(currentPage)}
            />
          </EuiFlexItem>
        </EuiFlexGroup>
      </EuiFlexItem>
    </EuiFlexGroup>
  );
};
