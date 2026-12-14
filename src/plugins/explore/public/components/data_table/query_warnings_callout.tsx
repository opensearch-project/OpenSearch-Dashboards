/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import './query_warnings_callout.scss';

import React, { useState } from 'react';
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

const showErrorDetailsLabel = i18n.translate('explore.queryWarnings.showErrorDetails', {
  defaultMessage: 'Show error details',
});

const hideErrorDetailsLabel = i18n.translate('explore.queryWarnings.hideErrorDetails', {
  defaultMessage: 'Hide error details',
});

const showRawDetailLabel = i18n.translate('explore.queryWarnings.showRawDetail', {
  defaultMessage: 'Show raw detail',
});

const hideRawDetailLabel = i18n.translate('explore.queryWarnings.hideRawDetail', {
  defaultMessage: 'Hide raw detail',
});

const detailsLabel = i18n.translate('explore.queryWarnings.details', {
  defaultMessage: 'Details',
});

const dismissLabel = i18n.translate('explore.queryWarnings.dismiss', {
  defaultMessage: 'Dismiss',
});

const valuesMayBeIncomplete = i18n.translate('explore.queryWarnings.valuesMayBeIncomplete', {
  defaultMessage: 'Counts and aggregate values may be incomplete.',
});

const shardsLabel = i18n.translate('explore.queryWarnings.shards', {
  defaultMessage: 'Shards',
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

const SHARD_COUNTS =
  /^_shards: total (\d+), successful (\d+), skipped (\d+), failed (\d+)(; timed_out: true)?/;

/**
 * Reads the shard counts out of the backend detail, which starts
 * "_shards: total 4, successful 3, skipped 0, failed 1" and may continue with
 * "; timed_out: true", "; failures: [...]" or "; _clusters: ...". Returns undefined for any other
 * shape.
 */
export const shardCountsOf = (detail?: string): string | undefined => {
  const shards = detail?.match(SHARD_COUNTS);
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

/**
 * Identity of a warning. The shard counts in the detail are left out: queries of one view
 * (rows, count, charts) report the same shortfall with different "skipped" counts, and those
 * differences should not list it twice. Anything after the counts (failures, clusters) still counts.
 */
const keyOf = (w: QueryWarning) =>
  `${w.type}\u0000${w.message}\u0000${(w.detail ?? '').replace(SHARD_COUNTS, '')}`;

/** One entry per distinct warning; the first one seen wins, so the counts shown stay stable. */
export const distinctWarnings = (warnings?: QueryWarning[]): QueryWarning[] => {
  const seen = new Map<string, QueryWarning>();
  (warnings ?? []).forEach((w) => {
    if (!seen.has(keyOf(w))) seen.set(keyOf(w), w);
  });
  return Array.from(seen.values());
};

/**
 * Whether the raw detail says more than the shard counts row: failure reasons, skipped clusters,
 * or a shape the counts can't be read from. Without that it is only the counts again, so the link
 * is not labelled as an error.
 */
export const hasMoreDetail = (detail?: string): boolean => {
  if (!detail) return false;
  const shards = detail.match(SHARD_COUNTS);
  return !shards || detail.slice(shards[0].length).trim() !== '';
};

/** Warnings grouped by type, in first-seen order, so each type's title shows once. */
const byType = (warnings: QueryWarning[]): Array<[string, QueryWarning[]]> => {
  const groups = new Map<string, QueryWarning[]>();
  warnings.forEach((w) => groups.set(w.type, [...(groups.get(w.type) ?? []), w]));
  return Array.from(groups.entries());
};

/** Whether the result is incomplete, so a count shown for it shouldn't read as complete. */
export const hasPartialResult = (warnings?: QueryWarning[]): boolean =>
  !!warnings?.some((w) => w.type === PARTIAL_RESULT_TYPE);

const WarningDetails: React.FC<{ warning: QueryWarning }> = ({ warning }) => {
  const counts = shardCountsOf(warning.detail);
  const [showErrors, setShowErrors] = useState(false);

  return (
    <>
      <EuiText size="s">
        <p>
          {summaryOf(warning)}
          {warning.type === PARTIAL_RESULT_TYPE ? ` ${valuesMayBeIncomplete}` : ''}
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
      {warning.detail ? (
        <>
          <EuiHorizontalRule margin="s" className="exploreQueryWarnings__rule" />
          <EuiLink
            onClick={() => setShowErrors(!showErrors)}
            aria-expanded={showErrors}
            data-test-subj="queryWarningsErrorsToggle"
          >
            {hasMoreDetail(warning.detail)
              ? showErrors
                ? hideErrorDetailsLabel
                : showErrorDetailsLabel
              : showErrors
                ? hideRawDetailLabel
                : showRawDetailLabel}
          </EuiLink>
          {showErrors ? (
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

/** Popover body: the cause, the shard counts and, when it says more, the raw detail. */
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

interface QueryWarningsCalloutProps {
  warnings: QueryWarning[];
  /**
   * Which view owns the run behind these warnings. Closing the line hides it only for callouts
   * with the same scope, and it comes back when that view calls `resetDismissedQueryWarnings`
   * with the scope as it fetches. The tabs of the main page share the default scope; flyouts and
   * panels that run their own queries pass their own.
   */
  dismissScope?: string;
}

/** The scope of the main page's results (its tabs mount one callout each); `executeQueries` resets it. */
export const RESULTS_DISMISS_SCOPE = 'results';

/** Warnings the user closed, by scope and content. */
const dismissedByScope = new Map<string, Set<string>>();

const dismissedIn = (scope: string): Set<string> => {
  let keys = dismissedByScope.get(scope);
  if (!keys) {
    keys = new Set<string>();
    dismissedByScope.set(scope, keys);
  }
  return keys;
};

/** Brings back the dismissed warning lines of a scope; call when its view starts a new run. */
export const resetDismissedQueryWarnings = (scope: string = RESULTS_DISMISS_SCOPE) =>
  dismissedIn(scope).clear();

/**
 * One 32px line above the results. The query succeeded and the rows are usable, so the line
 * carries only the cause; shard counts and the raw exception sit behind "Details". Dismissing it
 * leaves the "Partial" badge on the stats line.
 */
export const QueryWarningsCallout: React.FC<QueryWarningsCalloutProps> = ({
  warnings,
  dismissScope = RESULTS_DISMISS_SCOPE,
}) => {
  const distinct = distinctWarnings(warnings);
  const hasWarnings = distinct.length > 0;
  // State is tied to the warnings' content, not the array: a streamed result delivers the same
  // warnings in a new array on every poll, which must not reopen a dismissed line or close an open
  // Details. New content simply doesn't match the stored key, so it starts fresh in the same render.
  const contentKey = distinct.map(keyOf).join('\u0001');
  // Dismissal outlives the component: each tab mounts its own callout, and switching tabs
  // must not bring back a line the user closed. A new run of the scope's view does.
  const [, setDismissals] = useState(0);
  const [openKey, setOpenKey] = useState<string | null>(null);
  const dismissed = dismissedIn(dismissScope).has(contentKey);
  const detailsOpen = openKey === contentKey;

  if (!hasWarnings || dismissed) {
    return null;
  }

  return (
    <>
      <div
        className="exploreQueryWarnings__line"
        role="status"
        data-test-subj="queryWarningsCallout"
      >
        <EuiFlexGroup
          gutterSize="s"
          alignItems="center"
          responsive={false}
          className="exploreQueryWarnings__row"
        >
          <EuiFlexItem grow={false}>
            <EuiIcon type="alert" className="exploreQueryWarnings__icon" />
          </EuiFlexItem>
          <EuiFlexItem className="exploreQueryWarnings__text">
            <EuiText size="s">
              {byType(distinct).map(([type, group]) => (
                <React.Fragment key={type}>
                  <strong className="exploreQueryWarnings__title">{titleForType(type)}</strong>
                  {group.map((warning) => (
                    <span key={keyOf(warning)} className="exploreQueryWarnings__summary">
                      {summaryOf(warning)}
                    </span>
                  ))}
                </React.Fragment>
              ))}
              <DetailsPopover
                warnings={distinct}
                testSubj="queryWarningsDetailsPopover"
                isOpen={detailsOpen}
                setIsOpen={(open) => setOpenKey(open ? contentKey : null)}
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
              onClick={() => {
                dismissedIn(dismissScope).add(contentKey);
                setDismissals((count) => count + 1);
              }}
              data-test-subj="queryWarningsDismiss"
            />
          </EuiFlexItem>
        </EuiFlexGroup>
      </div>
      <EuiSpacer size="xs" />
    </>
  );
};

/** "Partial" badge for a stats line; it opens the warning details under itself. */
export const PartialResultBadge: React.FC<{ warnings?: QueryWarning[]; className?: string }> = ({
  warnings,
  className,
}) => {
  if (!hasPartialResult(warnings)) return null;
  return (
    <DetailsPopover
      warnings={distinctWarnings(warnings)}
      testSubj="explorePartialResultBadgePopover"
      button={(toggle) => (
        <EuiBadge
          color="hollow"
          iconType="alert"
          className={['exploreQueryWarnings__badge', className].filter(Boolean).join(' ')}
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
        className="exploreQueryWarnings__icon"
        tabIndex={0}
        aria-label={partialResultTitle}
        data-test-subj="explorePartialResultIcon"
      />
    </EuiToolTip>
  );
};
