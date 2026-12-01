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

/*
 * Licensed to Elasticsearch B.V. under one or more contributor
 * license agreements. See the NOTICE file distributed with
 * this work for additional information regarding copyright
 * ownership. Elasticsearch B.V. licenses this file to you under
 * the Apache License, Version 2.0 (the "License"); you may
 * not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *    http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing,
 * software distributed under the License is distributed on an
 * "AS IS" BASIS, WITHOUT WARRANTIES OR CONDITIONS OF ANY
 * KIND, either express or implied.  See the License for the
 * specific language governing permissions and limitations
 * under the License.
 */

import './hits_counter.scss';

import {
  EuiBadge,
  EuiButtonEmpty,
  EuiFlexGroup,
  EuiFlexItem,
  EuiLink,
  EuiText,
  EuiToolTip,
} from '@elastic/eui';
import { FormattedMessage, I18nProvider } from '@osd/i18n/react';
import { i18n } from '@osd/i18n';
import { OpenSearchSearchHit } from '../../../../types/doc_views_types';
import { formatDuration } from './format_duration';
import { formatStreamingAnnotation } from './format_streaming_annotation';
import { StreamingQueryStatus } from '../../../../application/utils/state_management/types';

export interface HitsCounterProps {
  /**
   * the number of query hits
   */
  hits?: number;
  /**
   * total bucket count for aggregation queries (shown as denominator instead of hits)
   */
  bucketCount?: number;
  /**
   * displays the reset button
   */
  showResetButton: boolean;
  /**
   * resets the query
   */
  onResetQuery: () => void;
  /**
   * the row data of the table
   */
  rows?: OpenSearchSearchHit[];
  /**
   * query run time in milliseconds
   */
  elapsedMs?: number;
  /**
   * optional override for the rows count display (useful for filtered results)
   */
  rowsCountOverride?: number;
  /**
   * how many columns the hide-empty-fields setting is currently hiding; 0 renders nothing
   */
  hiddenColumnCount?: number;
  /**
   * turns the setting off, so the hidden columns come back
   */
  onShowHiddenColumns?: () => void;
  /**
   * progress of the streaming query behind these results; absent for a non-streaming query, whose
   * readout is then unchanged
   */
  streaming?: StreamingQueryStatus;
  /**
   * when true, the results are non-time-series: the dataset has no time field, or the query's
   * source lacks the dataset's time field (e.g. a `source=<lookup>` query over a time-based
   * dataset); renders an informational badge so the user understands why time-dependent
   * features (histogram, time column, time filter) are quiet
   */
  isNonTimeSeries?: boolean;
  /**
   * when true, the backend reported the result as partial (e.g. some shards did not respond), so
   * the counts are a lower bound; renders a "Partial" badge so the number doesn't read as complete
   */
  isPartial?: boolean;
}

export function HitsCounter({
  hits,
  bucketCount,
  showResetButton,
  onResetQuery,
  rows,
  elapsedMs,
  rowsCountOverride,
  hiddenColumnCount = 0,
  onShowHiddenColumns,
  streaming,
  isNonTimeSeries = false,
  isPartial = false,
}: HitsCounterProps) {
  const rowsCount = rowsCountOverride !== undefined ? rowsCountOverride : rows?.length || 0;
  // elapsedMs is republished on every streaming snapshot, so the duration ticks while polling.
  const duration = formatDuration(elapsedMs);
  const annotation = formatStreamingAnnotation(streaming);
  const durationSegment =
    duration || annotation ? (
      <>
        {' · '}
        {duration && <strong data-test-subj="discoverQueryElapsedMs">{duration}</strong>}
        {annotation && (
          <span data-test-subj="discoverQueryStreamingAnnotation">{` (${annotation})`}</span>
        )}
      </>
    ) : null;

  return (
    <I18nProvider>
      <EuiFlexGroup
        gutterSize="none"
        className="dscResultCount"
        data-test-subj="dscResultCount"
        responsive={false}
        justifyContent="center"
        alignItems="center"
      >
        <EuiFlexItem grow={false}>
          <EuiText size="xs" color="subdued">
            {hits && bucketCount ? (
              <FormattedMessage
                id="explore.discover.hitsAggregationResultTitle"
                defaultMessage="{rowsCount} / {bucketCount} {bucketCountRaw, plural, one {bucket} other {buckets}} · {hits} hits{duration}"
                values={{
                  rowsCount: (
                    <strong data-test-subj="discoverQueryRowsCount">
                      {rowsCount.toLocaleString()}
                    </strong>
                  ),
                  hits: <strong data-test-subj="discoverQueryHits">{hits.toLocaleString()}</strong>,
                  bucketCount: (
                    <strong data-test-subj="discoverQueryBucketCount">
                      {bucketCount.toLocaleString()}
                    </strong>
                  ),
                  bucketCountRaw: bucketCount,
                  duration: durationSegment,
                }}
              />
            ) : hits ? (
              <FormattedMessage
                id="explore.discover.hitsResultTitle"
                defaultMessage="{rowsCount} / {hits} hits{duration}"
                values={{
                  rowsCount: (
                    <strong data-test-subj="discoverQueryRowsCount">
                      {rowsCount.toLocaleString()}
                    </strong>
                  ),
                  hits: <strong data-test-subj="discoverQueryHits">{hits.toLocaleString()}</strong>,
                  duration: durationSegment,
                }}
              />
            ) : (
              <FormattedMessage
                id="explore.discover.noHitsResultTitle"
                defaultMessage="{rowsCount} hits{duration}"
                values={{
                  rowsCount: (
                    <strong data-test-subj="discoverQueryRowsCount">
                      {rowsCount.toLocaleString()}
                    </strong>
                  ),
                  duration: durationSegment,
                }}
              />
            )}
          </EuiText>
        </EuiFlexItem>
        {isPartial && (
          <EuiFlexItem grow={false}>
            <EuiToolTip
              position="top"
              content={i18n.translate('explore.discover.partialResultBadgeTooltip', {
                defaultMessage:
                  'Some of the data did not respond, so these counts may be lower than the full result.',
              })}
            >
              <EuiBadge
                color="warning"
                className="dscResultCount__partial"
                data-test-subj="explorePartialResultBadge"
              >
                <FormattedMessage
                  id="explore.discover.partialResultBadge"
                  defaultMessage="Partial"
                />
              </EuiBadge>
            </EuiToolTip>
          </EuiFlexItem>
        )}
        {isNonTimeSeries && (
          <EuiFlexItem grow={false}>
            <EuiToolTip
              position="top"
              content={i18n.translate('explore.discover.nonTimeSeriesBadgeTooltip', {
                defaultMessage:
                  'This query returns non-time-series data. Time-based features (histogram, time column, time filter) are unavailable for these results.',
              })}
            >
              <EuiBadge
                color="primary"
                iconType="iInCircle"
                className="dscResultCount__nonTimeSeries"
                data-test-subj="exploreNonTimeSeriesBadge"
              >
                <FormattedMessage
                  id="explore.discover.nonTimeSeriesBadge"
                  defaultMessage="Querying non-time-series data"
                />
              </EuiBadge>
            </EuiToolTip>
          </EuiFlexItem>
        )}
        {/* Sits in the same sentence as the counts so the table's column set is disclosed where
            the result summary already is, and offers the way back out of the filter. The gap is a
            margin rather than a leading space, since the row's gutterSize="none" collapses one. */}
        {hiddenColumnCount > 0 && (
          <EuiFlexItem grow={false}>
            <EuiText size="xs" color="subdued" className="dscResultCount__hiddenColumns">
              {'· '}
              <EuiLink
                onClick={onShowHiddenColumns}
                className="dscResultCount__hiddenColumnsLink"
                data-test-subj="exploreHiddenColumnsCount"
                aria-label={i18n.translate('explore.discover.hiddenColumnsAriaLabel', {
                  defaultMessage:
                    'Show {hiddenColumnCount, plural, one {# empty column} other {# empty columns}}',
                  values: { hiddenColumnCount },
                })}
              >
                <FormattedMessage
                  id="explore.discover.hiddenColumnsCount"
                  defaultMessage="{hiddenColumnCount, plural, one {# column hidden} other {# columns hidden}}"
                  values={{ hiddenColumnCount }}
                />
              </EuiLink>
            </EuiText>
          </EuiFlexItem>
        )}
        {showResetButton && (
          <EuiFlexItem grow={false}>
            <EuiButtonEmpty
              iconType="refresh"
              data-test-subj="resetSavedSearch"
              onClick={onResetQuery}
              size="s"
              aria-label={i18n.translate('explore.explore.discover.reloadSavedSearchButton', {
                defaultMessage: 'Reset search',
              })}
            >
              <FormattedMessage
                id="explore.explore.discover.reloadSavedSearchButton"
                defaultMessage="Reset search"
              />
            </EuiButtonEmpty>
          </EuiFlexItem>
        )}
      </EuiFlexGroup>
    </I18nProvider>
  );
}
