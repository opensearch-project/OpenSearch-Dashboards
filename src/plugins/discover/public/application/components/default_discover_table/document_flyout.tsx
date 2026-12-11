/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 *
 * Kibana-style document flyout: header with nav, actions, Table/JSON tabs, theme-aware.
 */

import React from 'react';
import {
  EuiFlyout,
  EuiFlyoutBody,
  EuiFlyoutHeader,
  EuiTitle,
  EuiFlexGroup,
  EuiFlexItem,
  EuiButtonEmpty,
  EuiButtonIcon,
  EuiText,
  EuiSpacer,
} from '@elastic/eui';
import { i18n } from '@osd/i18n';
import { IndexPattern } from '../../../opensearch_dashboards_services';
import { getDocViewsLinksRegistry } from '../../../opensearch_dashboards_services';
import { DocViewFilterFn, OpenSearchSearchHit } from '../../doc_views/doc_views_types';
import { DocViewLinkRenderProps } from '../../doc_views_links/doc_views_links_types';
import { DocViewer } from '../doc_viewer/doc_viewer';

import './document_flyout.scss';

export interface DocumentFlyoutProps {
  hit: OpenSearchSearchHit;
  indexPattern: IndexPattern;
  columns: string[];
  onClose: () => void;
  onFilter?: DocViewFilterFn;
  onAddColumn?: (column: string) => void;
  onRemoveColumn?: (column: string) => void;
  /** 1-based current document index in the current view */
  hitIndex?: number;
  /** Total number of documents in current view (for "1 of N") */
  totalInView?: number;
  onNavigatePrev?: () => void;
  onNavigateNext?: () => void;
}

export function DocumentFlyout({
  hit,
  indexPattern,
  columns,
  onClose,
  onFilter,
  onAddColumn,
  onRemoveColumn,
  hitIndex = 1,
  totalInView = 1,
  onNavigatePrev,
  onNavigateNext,
}: DocumentFlyoutProps) {
  const renderProps: DocViewLinkRenderProps = { hit, indexPattern, columns };
  const docLinks = getDocViewsLinksRegistry()
    .getDocViewsLinksSorted()
    .filter((item) => !(item.generateCb && item.generateCb(renderProps)?.hide))
    .map((item) => {
      const result = item.generateCb ? item.generateCb(renderProps) : { url: item.href };
      return { label: item.label, url: result?.url ?? item.href ?? '#' };
    });

  return (
    <EuiFlyout
      onClose={onClose}
      size="m"
      aria-labelledby="discoverDocumentFlyoutTitle"
      data-test-subj="discoverDocumentFlyout"
      ownFocus
      className="dscDocumentFlyout"
    >
      <EuiFlyoutHeader hasBorder className="dscDocumentFlyout__header">
        <EuiFlexGroup alignItems="center" justifyContent="spaceBetween" gutterSize="s">
          <EuiFlexItem grow={false}>
            <EuiTitle size="s" className="dscDocumentFlyout__title">
              <h2 id="discoverDocumentFlyoutTitle">
                {i18n.translate('discover.documentFlyout.title', {
                  defaultMessage: 'Document',
                })}
              </h2>
            </EuiTitle>
          </EuiFlexItem>
          <EuiFlexItem grow={true}>
            <EuiFlexGroup alignItems="center" gutterSize="m">
              {totalInView > 1 && (
                <>
                  <EuiFlexItem grow={false}>
                    <EuiButtonIcon
                      iconType="arrowLeft"
                      aria-label={i18n.translate('discover.documentFlyout.previousDocument', {
                        defaultMessage: 'Previous document',
                      })}
                      onClick={onNavigatePrev}
                      disabled={!onNavigatePrev || hitIndex <= 1}
                      data-test-subj="docFlyoutNavigationPrev"
                    />
                  </EuiFlexItem>
                  <EuiFlexItem grow={false}>
                    <EuiText size="m" className="dscDocumentFlyout__navText">
                      {hitIndex}{' '}
                      {i18n.translate('discover.documentFlyout.of', { defaultMessage: 'of' })}{' '}
                      {totalInView}
                    </EuiText>
                  </EuiFlexItem>
                  <EuiFlexItem grow={false}>
                    <EuiButtonIcon
                      iconType="arrowRight"
                      aria-label={i18n.translate('discover.documentFlyout.nextDocument', {
                        defaultMessage: 'Next document',
                      })}
                      onClick={onNavigateNext}
                      disabled={!onNavigateNext || hitIndex >= totalInView}
                      data-test-subj="docFlyoutNavigationNext"
                    />
                  </EuiFlexItem>
                </>
              )}
            </EuiFlexGroup>
          </EuiFlexItem>
        </EuiFlexGroup>

        {docLinks.length > 0 && (
          <>
            <EuiSpacer size="s" />
            <div className="dscDocumentFlyout__actions">
              <EuiFlexGroup gutterSize="s" alignItems="center" wrap>
                <EuiText size="s" color="subdued" className="dscDocumentFlyout__actionsLabel">
                  {i18n.translate('discover.documentFlyout.actions', { defaultMessage: 'ACTIONS' })}
                </EuiText>
                {docLinks.map((link, idx) => (
                  <EuiFlexItem key={idx} grow={false}>
                    <EuiButtonEmpty
                      size="xs"
                      iconType={idx === 0 ? 'documents' : 'document'}
                      href={link.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      data-test-subj={`docFlyoutAction-${idx}`}
                    >
                      {link.label}
                    </EuiButtonEmpty>
                  </EuiFlexItem>
                ))}
              </EuiFlexGroup>
            </div>
          </>
        )}
      </EuiFlyoutHeader>

      <EuiFlyoutBody className="dscDocumentFlyout__body">
        <DocViewer
          hit={hit}
          columns={columns}
          indexPattern={indexPattern}
          onRemoveColumn={(columnName: string) => {
            onRemoveColumn?.(columnName);
            onClose();
          }}
          onAddColumn={(columnName: string) => {
            onAddColumn?.(columnName);
            onClose();
          }}
          filter={(mapping, value, mode) => {
            onFilter?.(mapping, value, mode);
            onClose();
          }}
        />
      </EuiFlyoutBody>
    </EuiFlyout>
  );
}
