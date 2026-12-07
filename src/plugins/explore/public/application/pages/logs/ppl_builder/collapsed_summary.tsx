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
  onExpand: () => void;
}

/**
 * The builder after a run: what narrows the results and what they show, in two lines. Anywhere in
 * it opens the builder again, so there is no button to find.
 */
export const CollapsedSummary: React.FC<CollapsedSummaryProps> = ({ summary, onExpand }) => {
  const edit = i18n.translate('explore.pplBuilder.summary.edit', { defaultMessage: 'Edit query' });
  return (
    <div
      className="plqSummary"
      role="button"
      tabIndex={0}
      aria-expanded={false}
      aria-label={`${edit}: ${summary.where}. ${summary.show}`}
      onClick={onExpand}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          onExpand();
        }
      }}
      data-test-subj="pplBuilderCollapsed"
    >
      <div className="plqSummary__row">
        <span className="plqSummary__label">
          {i18n.translate('explore.pplBuilder.summary.where', { defaultMessage: 'Where' })}
        </span>
        <span
          className="plqSummary__text"
          title={summary.where}
          data-test-subj="pplBuilderSummaryWhere"
        >
          {summary.where}
        </span>
      </div>
      <div className="plqSummary__row">
        <span className="plqSummary__label">
          {i18n.translate('explore.pplBuilder.summary.show', { defaultMessage: 'Show' })}
        </span>
        <span
          className="plqSummary__text"
          title={summary.show}
          data-test-subj="pplBuilderSummaryShow"
        >
          {summary.show}
        </span>
        <EuiIcon type="pencil" size="s" className="plqSummary__edit" aria-hidden="true" />
      </div>
    </div>
  );
};
