/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState } from 'react';
import moment from 'moment';
import { EuiButtonEmpty, EuiHealth } from '@elastic/eui';
import { i18n } from '@osd/i18n';
import './query_status_footer.scss';

export interface QueryStatusFooterProps {
  /** The query language, said first: it is readable when the builder is folded. */
  language: string;
  running: boolean;
  /** The query was changed since it last ran. */
  edited: boolean;
  /** When the query last ran, in ms. */
  ranAt?: number;
  /** Inspect query is offered (the PPL analyze flag is on). */
  canInspect: boolean;
  inspectOpen: boolean;
  onInspect: () => void;
}

const STATE_COLOR = { running: 'primary', edited: 'warning', upToDate: 'success' } as const;

const useNow = (active: boolean) => {
  const [, setTick] = useState(0);
  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => setTick((tick) => tick + 1), 15000);
    return () => clearInterval(timer);
  }, [active]);
};

/**
 * The line under the query: its language and state ("Up to date · ran 12 s ago", "Edited · not
 * run", "Running…"), and Inspect query at the right. It stays in place whether the builder is open
 * or folded, and in Code mode.
 */
export const QueryStatusFooter = ({
  language,
  running,
  edited,
  ranAt,
  canInspect,
  inspectOpen,
  onInspect,
}: QueryStatusFooterProps) => {
  const showAge = !running && !edited && ranAt !== undefined;
  useNow(showAge);

  let state: 'running' | 'edited' | 'upToDate' = 'upToDate';
  let text: string;
  if (running) {
    state = 'running';
    text = i18n.translate('explore.queryStatus.running', { defaultMessage: 'Running…' });
  } else if (edited) {
    state = 'edited';
    text = i18n.translate('explore.queryStatus.edited', { defaultMessage: 'Edited · not run' });
  } else if (ranAt !== undefined) {
    text = i18n.translate('explore.queryStatus.upToDateRan', {
      defaultMessage: 'Up to date · ran {ago}',
      values: { ago: moment(ranAt).fromNow() },
    });
  } else {
    text = i18n.translate('explore.queryStatus.upToDate', { defaultMessage: 'Up to date' });
  }

  return (
    <div className="exploreQueryStatus" data-test-subj="exploreQueryStatus">
      <div className="exploreQueryStatus__state" role="status">
        <span className="exploreQueryStatus__language">{language}</span>
        <EuiHealth color={STATE_COLOR[state]} textSize="xs">
          <span data-test-subj="exploreQueryStatusText">{text}</span>
        </EuiHealth>
      </div>
      {canInspect && (
        <EuiButtonEmpty
          size="xs"
          className="exploreQueryStatus__inspect"
          aria-pressed={inspectOpen}
          onClick={onInspect}
          data-test-subj="exploreAnalyzeButton"
        >
          {i18n.translate('explore.queryStatus.inspectQuery', { defaultMessage: 'Inspect query' })}
        </EuiButtonEmpty>
      )}
    </div>
  );
};
