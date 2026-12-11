/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { VisualizationContainer } from '../../../components/visualizations/visualization_container';
import { ActionBar } from '../../../components/tabs/action_bar/action_bar';
import { QueryWarningsCallout } from '../../../../../explore/public';
import { useTabResults } from '../../utils/hooks/use_tab_results';

export const VisTab = () => {
  const { results } = useTabResults();
  return (
    <div className="agentTraces-vis-tab tab-container">
      <ActionBar />
      <QueryWarningsCallout warnings={results?.warnings ?? []} />
      <VisualizationContainer />
    </div>
  );
};
