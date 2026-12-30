/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 *
 * Kibana-style field value popover: Copy value button, full JSON for complex values, theme-aware.
 */

import React, { useState, useCallback } from 'react';
import {
  EuiPopover,
  EuiCopy,
  EuiButtonIcon,
  EuiCodeBlock,
  EuiSpacer,
  EuiButton,
  EuiFlexGroup,
  EuiFlexItem,
  EuiText,
} from '@elastic/eui';
import { i18n } from '@osd/i18n';
import DOMPurify from 'dompurify';

import './field_value_popover.scss';

const MAX_INLINE_LENGTH = 200;

function getCopyText(valueRaw: unknown): string {
  if (valueRaw === null || valueRaw === undefined) {
    return '';
  }
  if (typeof valueRaw === 'object') {
    try {
      return JSON.stringify(valueRaw, null, 2);
    } catch {
      return String(valueRaw);
    }
  }
  return String(valueRaw);
}

function isComplexValue(valueRaw: unknown): boolean {
  return (
    valueRaw !== null &&
    valueRaw !== undefined &&
    typeof valueRaw === 'object' &&
    (Array.isArray(valueRaw) ||
      (typeof valueRaw === 'object' && Object.keys(valueRaw as object).length > 0))
  );
}

export interface FieldValuePopoverProps {
  field: string;
  value: string | React.ReactNode;
  valueRaw: unknown;
  valueClassName?: string;
  'data-test-subj'?: string;
}

export function FieldValuePopover({
  field,
  value,
  valueRaw,
  valueClassName = '',
  'data-test-subj': dataTestSubj = 'tableDocViewRow-value',
}: FieldValuePopoverProps) {
  const [isOpen, setIsOpen] = useState(false);
  const closePopover = useCallback(() => setIsOpen(false), []);
  const copyText = getCopyText(valueRaw);
  const showFullInPopover =
    isComplexValue(valueRaw) ||
    (typeof copyText === 'string' && copyText.length > MAX_INLINE_LENGTH);

  const copyLabel = i18n.translate('explore.docViews.table.copyValue', {
    defaultMessage: 'Copy value',
  });

  const valueDisplay = (
    <div
      className={`dscFieldValuePopover__valueDisplay ${valueClassName}`.trim()}
      data-test-subj={dataTestSubj}
    >
      {typeof value === 'string' ? (
        // eslint-disable-next-line react/no-danger
        <span dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(value) }} />
      ) : (
        value
      )}
    </div>
  );

  const popoverTrigger = showFullInPopover ? (
    <div
      role="button"
      tabIndex={0}
      className="dscFieldValuePopover__trigger osdDocViewer__valueWithCopy"
      onClick={() => setIsOpen((o) => !o)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          setIsOpen((o) => !o);
        }
      }}
      aria-label={copyLabel}
      data-test-subj={`${dataTestSubj}-trigger`}
    >
      {valueDisplay}
      <EuiButtonIcon
        iconType="expand"
        size="xs"
        aria-label={i18n.translate('explore.docViews.table.showFullValue', {
          defaultMessage: 'Show full value',
        })}
        data-test-subj={`${dataTestSubj}-expand`}
        className="dscFieldValuePopover__expandIcon"
      />
    </div>
  ) : (
    <div className="dscFieldValuePopover__inline osdDocViewer__valueWithCopy">
      {valueDisplay}
      <EuiCopy textToCopy={copyText}>
        {(copy) => (
          <EuiButtonIcon
            iconType="copy"
            size="xs"
            onClick={copy}
            aria-label={copyLabel}
            data-test-subj={`${dataTestSubj}-copy`}
            className="dscFieldValuePopover__copyIcon"
          />
        )}
      </EuiCopy>
    </div>
  );

  if (!showFullInPopover) {
    return popoverTrigger;
  }

  return (
    <EuiPopover
      button={popoverTrigger}
      isOpen={isOpen}
      closePopover={closePopover}
      anchorPosition="downLeft"
      panelPaddingSize="m"
      data-test-subj={`${dataTestSubj}-popover`}
      className="dscFieldValuePopover"
      panelClassName="dscFieldValuePopover__panel"
    >
      <div className="dscFieldValuePopover__content">
        <EuiFlexGroup alignItems="center" justifyContent="spaceBetween" gutterSize="s">
          <EuiFlexItem grow={false}>
            <EuiText size="xs" color="subdued" className="dscFieldValuePopover__fieldName">
              {field}
            </EuiText>
          </EuiFlexItem>
          <EuiFlexItem grow={false}>
            <EuiCopy textToCopy={copyText}>
              {(copy) => (
                <EuiButton
                  size="s"
                  fill
                  iconType="copyClipboard"
                  onClick={copy}
                  data-test-subj={`${dataTestSubj}-popoverCopy`}
                >
                  {copyLabel}
                </EuiButton>
              )}
            </EuiCopy>
          </EuiFlexItem>
        </EuiFlexGroup>
        <EuiSpacer size="s" />
        <EuiCodeBlock
          language={isComplexValue(valueRaw) ? 'json' : 'plaintext'}
          paddingSize="s"
          fontSize="s"
          isCopyable={false}
          overflowHeight={360}
          className="dscFieldValuePopover__codeBlock"
        >
          {copyText || '—'}
        </EuiCodeBlock>
      </div>
    </EuiPopover>
  );
}
