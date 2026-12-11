/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { useTabResults } from '../../application/utils/hooks/use_tab_results';
import { QueryWarningsCallout } from '../data_table/query_warnings_callout';

/** The partial-result line for the active tab's results (tabs that have no table of their own). */
export const TabQueryWarnings = () => {
  const { results } = useTabResults();
  return <QueryWarningsCallout warnings={results?.warnings ?? []} />;
};
