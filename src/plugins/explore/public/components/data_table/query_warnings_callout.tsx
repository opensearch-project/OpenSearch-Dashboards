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
  // A shard with no available copy is neither successful nor failed; skipped shards are already
  // counted as successful, so they are not subtracted again.
  const missing = Number(total) - Number(successful) - Number(failed);
  if (missing > 0) {
    parts.push(
      i18n.translate('explore.queryWarnings.shardsMissing', {
        defaultMessage: '{count} missing',
        values: { count: missing },
      })
    );
  }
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
          <EuiHorizontalRule margin="s" className="exploreQueryWarnings__rule" />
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
              <EuiSpacer size="s" />
              <EuiCodeBlock
                fontSize="s"
                paddingSize="s"
                whiteSpace="pre-wrap"
                className="exploreQueryWarnings__errors"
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

/** Wraps a trigger so clicking it opens the warning details; open state may be controlled. */
const DetailsPopover: React.FC<{
  warnings: QueryWarning[];
  button: (toggle: () => void, isOpen: boolean) => React.ReactElement;
  testSubj: string;
  isOpen?: boolean;
  setIsOpen?: (open: boolean) => void;
}> = ({ warnings, button, testSubj, isOpen: controlledOpen, setIsOpen: setControlledOpen }) => {
  const [ownOpen, setOwnOpen] = useState(false);
  const isOpen = controlledOpen ?? ownOpen;
  const setIsOpen = setControlledOpen ?? setOwnOpen;
  return (
    <EuiPopover
      button={button(() => setIsOpen(!isOpen), isOpen)}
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

/**
 * The "Partial" badge and the line above the results render in different parts of the tab, so the
 * badge asks the mounted line to expand its Details through this registry.
 */
const detailsRequestListeners = new Set<() => void>();

/** Asks a mounted warning line to show its details; false when no line is mounted. */
const requestWarningDetails = (): boolean => {
  detailsRequestListeners.forEach((listener) => listener());
  return detailsRequestListeners.size > 0;
};

interface QueryWarningsCalloutProps {
  warnings: QueryWarning[];
}

/**
 * One 32px line above the results. The query succeeded and the rows are usable, so the line
 * carries only the cause; shard counts and the raw exception sit behind "Details". Dismissing it
 * leaves the "Partial" badge on the stats line, which brings the line back with Details open.
 */
export const QueryWarningsCallout: React.FC<QueryWarningsCalloutProps> = ({ warnings }) => {
  const [dismissed, setDismissed] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);

  const distinct = distinctWarnings(warnings);
  const hasWarnings = distinct.length > 0;
  // Keyed on content, not the array: a streamed result delivers the same warnings in a new array
  // on every poll, which must not reopen a dismissed line or close an open Details.
  const contentKey = distinct.map(keyOf).join('\u0001');
  useEffect(() => {
    setDismissed(false);
    setDetailsOpen(false);
  }, [contentKey]);

  useEffect(() => {
    if (!hasWarnings) return;
    const listener = () => {
      setDismissed(false);
      // Deferred so the popover's outside-click handling for the badge click runs first.
      setTimeout(() => setDetailsOpen(true), 0);
    };
    detailsRequestListeners.add(listener);
    return () => {
      detailsRequestListeners.delete(listener);
    };
  }, [hasWarnings]);

  if (!hasWarnings || dismissed) {
    return null;
  }

  return (
    <>
      <EuiPanel
        color="transparent"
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
            <EuiIcon type="alert" className="exploreQueryWarnings__icon" />
          </EuiFlexItem>
          <EuiFlexItem className="exploreQueryWarnings__text">
            <EuiText size="s">
              {distinct.map((warning, i) => (
                <React.Fragment key={keyOf(warning)}>
                  {i > 0 ? ' ' : null}
                  <strong className="exploreQueryWarnings__title">
                    {titleForType(warning.type)}
                  </strong>
                  <span className="exploreQueryWarnings__summary">{summaryOf(warning)}</span>
                </React.Fragment>
              ))}
              <DetailsPopover
                warnings={distinct}
                testSubj="queryWarningsDetailsPopover"
                isOpen={detailsOpen}
                setIsOpen={setDetailsOpen}
                button={(toggle, isOpen) => (
                  <EuiLink
                    onClick={toggle}
                    aria-expanded={isOpen}
                    className="exploreQueryWarnings__detailsLink"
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

/**
 * "Partial" badge for a stats line. Clicking it expands the Details of the line above the results;
 * where no line is mounted, it opens the same details under the badge.
 */
export const PartialResultBadge: React.FC<{ warnings?: QueryWarning[] }> = ({ warnings }) => {
  const [ownOpen, setOwnOpen] = useState(false);
  if (!hasPartialResult(warnings)) return null;
  const distinct = distinctWarnings(warnings);
  return (
    <DetailsPopover
      warnings={distinct}
      testSubj="explorePartialResultBadgePopover"
      isOpen={ownOpen}
      setIsOpen={setOwnOpen}
      button={() => (
        <EuiBadge
          color="hollow"
          iconType="alert"
          className="dscResultCount__partial exploreQueryWarnings__badge"
          onClick={() => {
            if (!requestWarningDetails()) setOwnOpen(!ownOpen);
          }}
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
        className="exploreQueryWarnings__icon"
        tabIndex={0}
        aria-label={partialResultTitle}
        data-test-subj="explorePartialResultIcon"
      />
    </EuiToolTip>
  );
};
