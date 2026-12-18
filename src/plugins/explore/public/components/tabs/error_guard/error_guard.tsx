/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { EuiErrorBoundary } from '@elastic/eui';
import { TabDefinition } from '../../../services/tab_registry/tab_registry_service';
import { useTabError } from '../../../application/utils/hooks/use_tab_error';
import { useCannotBuildTabQuery } from '../../../application/utils/hooks/use_cannot_build_tab_query';
import { EXPLORE_PATTERNS_TAB_ID } from '../../../../common';
import { PatternsErrorGuard } from './patterns_error_guard';
import { QueryErrorPanel } from './query_error_panel';

export interface ErrorGuardProps {
  registryTab: TabDefinition;
  children?: React.ReactNode;
}

export const ErrorGuard = ({ registryTab, children }: ErrorGuardProps): JSX.Element | null => {
  const error = useTabError(registryTab);
  const cannotBuildQuery = useCannotBuildTabQuery(registryTab);

  // No cache key means no recorded error to key off, so the patterns tab would
  // otherwise lose the empty state that lets the user pick a field.
  if (registryTab.id === EXPLORE_PATTERNS_TAB_ID && (error != null || cannotBuildQuery)) {
    return <PatternsErrorGuard registryTab={registryTab} />;
  }

  if (error == null) {
    return <EuiErrorBoundary>{children}</EuiErrorBoundary>;
  }

  return (
    <EuiErrorBoundary>
      <QueryErrorPanel error={error} />
    </EuiErrorBoundary>
  );
};
