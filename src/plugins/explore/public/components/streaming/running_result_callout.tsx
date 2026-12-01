/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { i18n } from '@osd/i18n';
import { EuiCallOut } from '@elastic/eui';
import { useTabResults } from '../../application/utils/hooks/use_tab_results';

const RUNNING_RESULT_TITLE = i18n.translate('explore.streaming.runningResultTitle', {
  defaultMessage: 'Running result: these values change until the query finishes.',
});

/**
 * Marks a tab's aggregation while it streams. Unlike streamed log rows, which are final rows of the
 * result, its values are recomputed on every poll and can be far from the final ones.
 */
export const RunningResultCallout = () => {
  const { status } = useTabResults();
  const streaming = status?.streaming;
  // The flag, not polling alone: a plain query's tab reads the streamed logs rows, which are final.
  if (!streaming?.runningResult || !streaming.isPolling || !streaming.rowsFetched) return null;

  return (
    <EuiCallOut
      size="s"
      iconType="clock"
      title={RUNNING_RESULT_TITLE}
      data-test-subj="exploreRunningResultCallout"
    />
  );
};
