/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { i18n } from '@osd/i18n';
import { EuiCallOut, EuiCodeBlock, EuiLink, EuiSpacer, EuiText } from '@elastic/eui';
import { QueryWarning } from '../../application/utils/state_management/slices';

interface QueryWarningsCalloutProps {
  warnings: QueryWarning[];
}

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

const hideDetailsLabel = i18n.translate('explore.queryWarnings.hideDetails', {
  defaultMessage: 'Hide details',
});

const showErrorDetailsLabel = i18n.translate('explore.queryWarnings.showErrorDetails', {
  defaultMessage: 'Show error details',
});

const hideErrorDetailsLabel = i18n.translate('explore.queryWarnings.hideErrorDetails', {
  defaultMessage: 'Hide error details',
});

const titleForType = (type: string): string =>
  type === PARTIAL_RESULT_TYPE ? partialResultTitle : defaultTitle;

/** Drops the backend's "Results are partial:" lead-in, which the title already says. */
export const summaryOf = (warning: QueryWarning): string =>
  warning.type === PARTIAL_RESULT_TYPE
    ? (warning.message ?? '').replace(/^\s*results are partial:\s*/i, '')
    : (warning.message ?? '');

/**
 * Splits the backend detail into the shard counts and the raw failure reasons. The detail reads
 * "_shards: total 4, successful 3, skipped 0, failed 1; failures: [...]"; a detail in any other
 * shape is shown as-is in place of the counts.
 */
export const splitDetail = (detail?: string): { counts?: string; errors?: string } => {
  if (!detail) return {};
  const marker = '; failures: ';
  const at = detail.indexOf(marker);
  const head = at >= 0 ? detail.slice(0, at) : detail;
  const errors = at >= 0 ? detail.slice(at + marker.length) : undefined;

  const shards = head.match(
    /^_shards: total (\d+), successful (\d+), skipped (\d+), failed (\d+)(; timed_out: true)?$/
  );
  if (!shards) return { counts: head, errors };

  const [, total, successful, skipped, failed, timedOut] = shards;
  const counts = timedOut
    ? i18n.translate('explore.queryWarnings.shardCountsTimedOut', {
        defaultMessage:
          'Shards: {total} total, {successful} successful, {skipped} skipped, {failed} failed. The search timed out.',
        values: { total, successful, skipped, failed },
      })
    : i18n.translate('explore.queryWarnings.shardCounts', {
        defaultMessage:
          'Shards: {total} total, {successful} successful, {skipped} skipped, {failed} failed.',
        values: { total, successful, skipped, failed },
      });
  return { counts, errors };
};

const WarningLine: React.FC<{ warning: QueryWarning }> = ({ warning }) => {
  const [expanded, setExpanded] = useState(false);
  const [errorsShown, setErrorsShown] = useState(false);
  const { counts, errors } = splitDetail(warning.detail);
  const hasDetails = !!(counts || errors);

  const title = (
    <>
      <strong>{titleForType(warning.type)}</strong>
      {'  '}
      <span className="exploreQueryWarnings__summary">{summaryOf(warning)}</span>
      {hasDetails ? (
        <>
          {' '}
          <EuiLink
            onClick={() => setExpanded((prev) => !prev)}
            data-test-subj="queryWarningsToggle"
            aria-expanded={expanded}
          >
            {expanded ? hideDetailsLabel : detailsLabel}
          </EuiLink>
        </>
      ) : null}
    </>
  );

  return (
    <EuiCallOut
      title={title}
      color="warning"
      iconType="partial"
      size="s"
      data-test-subj="queryWarningsCallout"
    >
      {expanded ? (
        <EuiText size="xs" data-test-subj="queryWarningsDetails">
          {counts ? <p>{counts}</p> : null}
          {errors ? (
            <>
              <EuiLink
                onClick={() => setErrorsShown((prev) => !prev)}
                data-test-subj="queryWarningsErrorToggle"
                aria-expanded={errorsShown}
              >
                {errorsShown ? hideErrorDetailsLabel : showErrorDetailsLabel}
              </EuiLink>
              {errorsShown ? (
                <>
                  <EuiSpacer size="xs" />
                  <EuiCodeBlock
                    fontSize="s"
                    paddingSize="s"
                    isCopyable
                    overflowHeight={200}
                    data-test-subj="queryWarningsErrors"
                  >
                    {errors}
                  </EuiCodeBlock>
                </>
              ) : null}
            </>
          ) : null}
        </EuiText>
      ) : null}
    </EuiCallOut>
  );
};

const keyOf = (w: QueryWarning) => `${w.type}\u0000${w.message}\u0000${w.detail ?? ''}`;

/**
 * One line above the results per distinct warning. The query succeeded and the rows are usable,
 * so the line stays short: the shard counts sit behind "Details" and the raw exception one click
 * further, rather than printing above the results.
 */
export const QueryWarningsCallout: React.FC<QueryWarningsCalloutProps> = ({ warnings }) => {
  if (!warnings || warnings.length === 0) {
    return null;
  }

  const distinct = Array.from(new Map(warnings.map((w) => [keyOf(w), w])).values());

  return (
    <>
      {distinct.map((warning) => (
        <React.Fragment key={keyOf(warning)}>
          <WarningLine warning={warning} />
          <EuiSpacer size="xs" />
        </React.Fragment>
      ))}
    </>
  );
};

/** Whether the result is incomplete, so a count shown for it shouldn't read as complete. */
export const hasPartialResult = (warnings?: QueryWarning[]): boolean =>
  !!warnings?.some((w) => w.type === PARTIAL_RESULT_TYPE);
