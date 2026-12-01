/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import './query_warnings_callout.scss';

import React, { useEffect, useState } from 'react';
import { i18n } from '@osd/i18n';
import {
  EuiBadge,
  EuiButtonIcon,
  EuiCodeBlock,
  EuiFlexGroup,
  EuiFlexItem,
  EuiHorizontalRule,
  EuiIcon,
  EuiLink,
  EuiPanel,
  EuiPopover,
  EuiTitle,
  EuiSpacer,
  EuiText,
  EuiToolTip,
} from '@elastic/eui';
import { QueryWarning } from '../../application/utils/state_management/slices';

/** Machine-readable warning type set by the backend (see Warning.TYPE_PARTIAL_RESULT). */
export const PARTIAL_RESULT_TYPE = 'PARTIAL_RESULT';

const partialResultTitle = i18n.translate('explore.queryWarnings.partialResultTitle', {
  defaultMessage: 'Partial results',
});

const defaultTitle = i18n.translate('explore.queryWarnings.defaultTitle', {
  defaultMessage: 'Warning',
});

const detailsLabel = i18n.translate('explore.queryWarnings.details', {
  defaultMessage: 'Details',
});

const dismissLabel = i18n.translate('explore.queryWarnings.dismiss', {
  defaultMessage: 'Dismiss',
});

const countsMayBeLow = i18n.translate('explore.queryWarnings.countsMayBeLow', {
  defaultMessage: 'Counts may be lower than the actual values.',
});

const shardsLabel = i18n.translate('explore.queryWarnings.shards', {
  defaultMessage: 'Shards',
});

const showErrorDetailsLabel = i18n.translate('explore.queryWarnings.showErrorDetails', {
  defaultMessage: 'Show error details',
});

const hideErrorDetailsLabel = i18n.translate('explore.queryWarnings.hideErrorDetails', {
  defaultMessage: 'Hide error details',
});

const partialBadgeLabel = i18n.translate('explore.queryWarnings.partialBadge', {
  defaultMessage: 'Partial',
});

const titleForType = (type: string): string =>
  type === PARTIAL_RESULT_TYPE ? partialResultTitle : defaultTitle;

/** Drops the backend's "Results are partial:" lead-in, which the title already says. */
export const summaryOf = (warning: QueryWarning): string =>
  warning.type === PARTIAL_RESULT_TYPE
    ? (warning.message ?? '').replace(/^\s*results are partial:\s*/i, '')
    : (warning.message ?? '');

/**
 * Reads the shard counts out of the backend detail, which starts
 * "_shards: total 4, successful 3, skipped 0, failed 1" and may continue with
 * "; timed_out: true" and "; failures: [...]". Returns undefined for any other shape.
 */
export const shardCountsOf = (detail?: string): string | undefined => {
  const shards = detail?.match(
    /^_shards: total (\d+), successful (\d+), skipped (\d+), failed (\d+)(; timed_out: true)?/
  );
  if (!shards) return undefined;
  const [, total, successful, skipped, failed, timedOut] = shards;
  const parts = [
    i18n.translate('explore.queryWarnings.shardsTotal', {
      defaultMessage: '{count} total',
      values: { count: total },
    }),
    i18n.translate('explore.queryWarnings.shardsSuccessful', {
      defaultMessage: '{count} successful',
      values: { count: successful },
    }),
  ];
  if (skipped !== '0') {
    parts.push(
      i18n.translate('explore.queryWarnings.shardsSkipped', {
        defaultMessage: '{count} skipped',
        values: { count: skipped },
      })
    );
  }
  parts.push(
    i18n.translate('explore.queryWarnings.shardsFailed', {
      defaultMessage: '{count} failed',
      values: { count: failed },
    })
  );
  if (timedOut) {
    parts.push(
      i18n.translate('explore.queryWarnings.shardsTimedOut', { defaultMessage: 'timed out' })
    );
  }
  return parts.join(', ');
};

/** The raw detail is worth a click when it says more than the shard counts already shown. */
const hasErrorDetails = (detail?: string): boolean =>
  !!detail && (!shardCountsOf(detail) || detail.includes('; failures: '));

const keyOf = (w: QueryWarning) => `${w.type}\u0000${w.message}\u0000${w.detail ?? ''}`;

export const distinctWarnings = (warnings?: QueryWarning[]): QueryWarning[] =>
  Array.from(new Map((warnings ?? []).map((w) => [keyOf(w), w])).values());

/** Whether the result is incomplete, so a count shown for it shouldn't read as complete. */
export const hasPartialResult = (warnings?: QueryWarning[]): boolean =>
  !!warnings?.some((w) => w.type === PARTIAL_RESULT_TYPE);

const WarningDetails: React.FC<{ warning: QueryWarning }> = ({ warning }) => {
  const [errorsShown, setErrorsShown] = useState(false);
  const counts = shardCountsOf(warning.detail);

  return (
    <>
      <EuiText size="s">
        <p>
          {summaryOf(warning)}
          {warning.type === PARTIAL_RESULT_TYPE ? ` ${countsMayBeLow}` : ''}
        </p>
      </EuiText>
      {counts ? (
        <>
          <EuiSpacer size="s" />
          <EuiFlexGroup
            gutterSize="none"
            responsive={false}
            className="exploreQueryWarnings__shards"
            data-test-subj="queryWarningsShards"
          >
            <EuiFlexItem grow={false} className="exploreQueryWarnings__shardsLabel">
              <EuiText size="s" color="subdued">
                {shardsLabel}
              </EuiText>
            </EuiFlexItem>
            <EuiFlexItem>
              <EuiText size="s">{counts}</EuiText>
            </EuiFlexItem>
          </EuiFlexGroup>
        </>
      ) : null}
      {hasErrorDetails(warning.detail) ? (
        <>
          <EuiHorizontalRule margin="s" />
          <EuiText size="s">
            <EuiLink
              className="exploreQueryWarnings__errorToggle"
              onClick={() => setErrorsShown((prev) => !prev)}
              data-test-subj="queryWarningsErrorToggle"
              aria-expanded={errorsShown}
            >
              {errorsShown ? hideErrorDetailsLabel : showErrorDetailsLabel}
            </EuiLink>
          </EuiText>
          {errorsShown ? (
            <>
              <EuiSpacer size="xs" />
              <EuiCodeBlock
                fontSize="s"
                paddingSize="s"
                isCopyable
                overflowHeight={200}
                whiteSpace="pre-wrap"
                data-test-subj="queryWarningsErrors"
              >
                {warning.detail}
              </EuiCodeBlock>
            </>
          ) : null}
        </>
      ) : null}
    </>
  );
};

/** Popover body: the cause, the shard counts and, one click further, the raw detail. */
export const QueryWarningsDetails: React.FC<{ warnings: QueryWarning[] }> = ({ warnings }) => {
  const distinct = distinctWarnings(warnings);
  return (
    <div className="exploreQueryWarnings__details" data-test-subj="queryWarningsDetails">
      <EuiTitle size="xxs">
        <h4>{titleForType(distinct[0]?.type ?? PARTIAL_RESULT_TYPE)}</h4>
      </EuiTitle>
      <EuiSpacer size="xs" />
      {distinct.map((warning, i) => (
        <React.Fragment key={keyOf(warning)}>
          {i > 0 ? <EuiHorizontalRule margin="s" /> : null}
          <WarningDetails warning={warning} />
        </React.Fragment>
      ))}
    </div>
  );
};

/** Wraps a trigger so clicking it opens the warning details. */
const DetailsPopover: React.FC<{
  warnings: QueryWarning[];
  button: (toggle: () => void, isOpen: boolean) => React.ReactElement;
  testSubj: string;
}> = ({ warnings, button, testSubj }) => {
  const [isOpen, setIsOpen] = useState(false);
  return (
    <EuiPopover
      button={button(() => setIsOpen((prev) => !prev), isOpen)}
      isOpen={isOpen}
      closePopover={() => setIsOpen(false)}
      anchorPosition="downCenter"
      panelPaddingSize="m"
      data-test-subj={testSubj}
    >
      <QueryWarningsDetails warnings={warnings} />
    </EuiPopover>
  );
};

interface QueryWarningsCalloutProps {
  warnings: QueryWarning[];
}

/**
 * One 32px line above the results. The query succeeded and the rows are usable, so the line
 * carries only the cause; shard counts and the raw exception sit behind "Details". Dismissing it
 * leaves the "Partial" badge on the stats line, and a new result brings the line back.
 */
export const QueryWarningsCallout: React.FC<QueryWarningsCalloutProps> = ({ warnings }) => {
  const [dismissed, setDismissed] = useState(false);
  useEffect(() => setDismissed(false), [warnings]);

  const distinct = distinctWarnings(warnings);
  if (distinct.length === 0 || dismissed) {
    return null;
  }

  return (
    <>
      <EuiPanel
        color="warning"
        paddingSize="none"
        grow={false}
        hasShadow={false}
        hasBorder={false}
        borderRadius="none"
        className="exploreQueryWarnings__line"
        role="status"
        data-test-subj="queryWarningsCallout"
      >
        <EuiFlexGroup gutterSize="s" alignItems="center" responsive={false}>
          <EuiFlexItem grow={false}>
            <EuiIcon type="alert" color="warning" />
          </EuiFlexItem>
          <EuiFlexItem className="exploreQueryWarnings__text">
            <EuiText size="s">
              {distinct.map((warning, i) => (
                <React.Fragment key={keyOf(warning)}>
                  {i > 0 ? ' ' : null}
                  <strong>{titleForType(warning.type)}</strong> {summaryOf(warning)}
                </React.Fragment>
              ))}{' '}
              <DetailsPopover
                warnings={distinct}
                testSubj="queryWarningsDetailsPopover"
                button={(toggle, isOpen) => (
                  <EuiLink
                    onClick={toggle}
                    aria-expanded={isOpen}
                    data-test-subj="queryWarningsToggle"
                  >
                    {detailsLabel} <EuiIcon type={isOpen ? 'arrowUp' : 'arrowDown'} size="s" />
                  </EuiLink>
                )}
              />
            </EuiText>
          </EuiFlexItem>
          <EuiFlexItem grow={false}>
            <EuiButtonIcon
              iconType="cross"
              color="text"
              size="xs"
              aria-label={dismissLabel}
              onClick={() => setDismissed(true)}
              data-test-subj="queryWarningsDismiss"
            />
          </EuiFlexItem>
        </EuiFlexGroup>
      </EuiPanel>
      <EuiSpacer size="xs" />
    </>
  );
};

/** "Partial" badge for a stats line; it opens the same details as the line above the results. */
export const PartialResultBadge: React.FC<{ warnings?: QueryWarning[] }> = ({ warnings }) => {
  if (!hasPartialResult(warnings)) return null;
  const distinct = distinctWarnings(warnings);
  return (
    <DetailsPopover
      warnings={distinct}
      testSubj="explorePartialResultBadgePopover"
      button={(toggle) => (
        <EuiBadge
          color="hollow"
          iconType="alert"
          className="dscResultCount__partial exploreQueryWarnings__badge"
          onClick={toggle}
          onClickAriaLabel={i18n.translate('explore.queryWarnings.partialBadgeAriaLabel', {
            defaultMessage: 'Show partial result details',
          })}
          data-test-subj="explorePartialResultBadge"
        >
          {partialBadgeLabel}
        </EuiBadge>
      )}
    />
  );
};

/** Icon for a title bar (e.g. a chart header); the warning shows on hover. */
export const PartialResultIcon: React.FC<{ warnings?: QueryWarning[] }> = ({ warnings }) => {
  const distinct = distinctWarnings(warnings).filter((w) => w.type === PARTIAL_RESULT_TYPE);
  if (distinct.length === 0) return null;
  return (
    <EuiToolTip
      position="top"
      title={partialResultTitle}
      content={distinct.map(summaryOf).join(' ')}
      data-test-subj="explorePartialResultIconTooltip"
    >
      <EuiIcon
        type="alert"
        color="warning"
        tabIndex={0}
        aria-label={partialResultTitle}
        data-test-subj="explorePartialResultIcon"
      />
    </EuiToolTip>
  );
};
