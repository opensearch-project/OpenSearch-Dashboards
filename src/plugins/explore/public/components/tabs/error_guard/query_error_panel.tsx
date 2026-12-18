/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import './error_guard.scss';

import { i18n } from '@osd/i18n';
import { EuiFlexGroup, EuiIcon, EuiTitle } from '@elastic/eui';
import { ErrorCodeBlock } from './error_code_block';
import { QueryResultStatus } from '../../../application/utils/state_management/types';

const errorDefaultTitle = i18n.translate('explore.errorPanel.defaultTitle', {
  defaultMessage: 'An error occurred while executing the query',
});
const detailsText = i18n.translate('explore.errorPanel.details', {
  defaultMessage: 'Details',
});
const typeText = i18n.translate('explore.errorPanel.type', {
  defaultMessage: 'Type',
});

export interface QueryErrorPanelProps {
  error: NonNullable<QueryResultStatus['error']>;
}

/**
 * A failed query's panel: a stable headline, then the error's details (or its reason) and type.
 * It holds no query state, so any editor that records a query's error can show it as Explore's
 * tabs do (ErrorGuard).
 */
export const QueryErrorPanel = ({ error }: QueryErrorPanelProps) => (
  <EuiFlexGroup direction="column" alignItems="center" className="exploreErrorGuard">
    <EuiIcon type="alert" size="xl" color="red" />
    <EuiTitle size="l">
      {/* Stable, user-facing headline. The raw backend reason (which can be a
          verbose engine exception, e.g. a java.sql.SQLException) is shown in
          the Details block below rather than as the title. */}
      <h1>{errorDefaultTitle}</h1>
    </EuiTitle>
    <div className="exploreErrorGuard__errorsSection">
      <ErrorCodeBlock title={detailsText} text={error.message.details || error.message.reason} />
      {error.message.type ? <ErrorCodeBlock title={typeText} text={error.message.type} /> : null}
    </div>
  </EuiFlexGroup>
);
