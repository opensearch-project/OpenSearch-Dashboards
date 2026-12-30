/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { i18n } from '@osd/i18n';
import { EuiCallOut } from '@elastic/eui';
import './stale_selection_callout.scss';

const staleSelectionText = i18n.translate('explore.tabs.staleSelectionCallout', {
  defaultMessage: 'Results are from the previous selection. Run the query to update them.',
});

/**
 * Says the results shown are for the previous selection of a dataset type that requires an
 * explicit Run: they are kept until the user runs the query on the new selection. Shared by
 * Explore's tabs and the visualization editor.
 */
export const StaleSelectionCallout = () => (
  <EuiCallOut
    size="s"
    iconType="clock"
    className="exploreTabs__staleSelectionCallout"
    data-test-subj="exploreStaleSelectionCallout"
    title={staleSelectionText}
  />
);
