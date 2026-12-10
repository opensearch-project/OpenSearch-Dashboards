/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { i18n } from '@osd/i18n';
import { EuiIcon } from '@elastic/eui';
import { QuerySummary } from './describe_query';

interface CollapsedSummaryProps {
  summary: QuerySummary;
  /** What the query covers with nothing narrowing it, for a query with no conditions. */
  everything: string;
  onExpand: () => void;
}

/**
 * The builder after a run, as one line: the conditions as chips (quick filters with their bolt),
 * then an arrow to what is shown (an aggregation "by" its groups). Anywhere in it opens the builder
 * again, so there is no button to find. The line wraps rather than cut a condition off.
 */
export const CollapsedSummary: React.FC<CollapsedSummaryProps> = ({
  summary,
  everything,
  onExpand,
}) => {
  const edit = i18n.translate('explore.pplBuilder.summary.edit', { defaultMessage: 'Edit query' });
  const hasShow = summary.metrics.length > 0;
  return (
    <div
      className="plqSummary"
      role="button"
      tabIndex={0}
      aria-expanded={false}
      aria-label={`${edit}: ${summary.where}. ${summary.show}`}
      title={summary.show ? `${summary.where} → ${summary.show}` : summary.where}
      onClick={onExpand}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          onExpand();
        }
      }}
      data-test-subj="pplBuilderCollapsed"
    >
      <span className="plqSummary__line">
        <span className="plqSummary__chips" data-test-subj="pplBuilderSummaryWhere">
          {summary.chips.length === 0 ? (
            <span className="plqSummary__chip">{everything}</span>
          ) : (
            summary.chips.map((chip, index) => (
              <span
                key={`${chip.kind}-${index}`}
                className={`plqSummary__chip plqSummary__chip--${chip.kind}`}
              >
                {chip.kind === 'quick' && (
                  <EuiIcon type="bolt" size="s" className="plqSummary__bolt" aria-hidden="true" />
                )}
                {chip.field !== undefined ? (
                  <>
                    <span className="plqSummary__field">{chip.field}</span>
                    <strong>{chip.value}</strong>
                  </>
                ) : (
                  chip.text
                )}
              </span>
            ))
          )}
        </span>
        {hasShow && (
          <span className="plqSummary__chips" data-test-subj="pplBuilderSummaryShow">
            <EuiIcon type="sortRight" size="s" className="plqSummary__arrow" aria-hidden="true" />
            {summary.metrics.map((metric, index) => (
              <span key={`metric-${index}`} className="plqSummary__chip plqSummary__chip--metric">
                {metric}
              </span>
            ))}
            {summary.groups.length > 0 && (
              <>
                <span className="plqSummary__by">
                  {i18n.translate('explore.pplBuilder.summary.byWord', { defaultMessage: 'by' })}
                </span>
                {summary.groups.map((group, index) => (
                  <span key={`group-${index}`} className="plqSummary__chip">
                    {group}
                  </span>
                ))}
              </>
            )}
            {summary.sorted && <span className="plqSummary__sorted">{summary.sorted}</span>}
          </span>
        )}
      </span>
      <EuiIcon type="pencil" size="s" className="plqSummary__edit" aria-hidden="true" />
    </div>
  );
};
