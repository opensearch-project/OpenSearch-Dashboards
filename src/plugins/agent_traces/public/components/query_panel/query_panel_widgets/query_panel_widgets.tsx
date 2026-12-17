/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { DatasetSelectWidget } from './dataset_select';
import { SaveQueryButton } from './save_query';
import { RecentQueriesButton } from './recent_queries_button';
import { LanguageToggle } from './language_toggle';
import { QueryPanelActions } from './query_panel_actions';
import { AgentTracesServices } from '../../../types';
import { useOpenSearchDashboards } from '../../../../../opensearch_dashboards_react/public';
// @ts-ignore - allow side-effect scss import without type declarations
import './query_panel_widgets.scss';
import { AskAIButton } from './ask_ai_button';

interface QueryPanelWidgetsProps {
  /** The Code / Builder switch, kept in this row so it doesn't take a column of the panel. */
  modeToggle?: React.ReactNode;
  /** The Ask AI link is not shown: Prompt is a choice of the mode toggle, which takes its place. */
  askAIInModeToggle?: boolean;
}

export const QueryPanelWidgets = ({ modeToggle, askAIInModeToggle }: QueryPanelWidgetsProps) => {
  const { services } = useOpenSearchDashboards<AgentTracesServices>();
  const { queryPanelActionsRegistry } = services;

  return (
    <div className="agentTracesQueryPanelWidgets">
      {/* Left Section */}
      <div className="agentTracesQueryPanelWidgets__left">
        <LanguageToggle />
        <DatasetSelectWidget />
        <div className="agentTracesQueryPanelWidgets__verticalSeparator" />
        <RecentQueriesButton />
        <div className="agentTracesQueryPanelWidgets__verticalSeparator" />
        <SaveQueryButton />
        {!queryPanelActionsRegistry.isEmpty() ? (
          <>
            <div className="agentTracesQueryPanelWidgets__verticalSeparator" />
            <QueryPanelActions registry={queryPanelActionsRegistry} />
          </>
        ) : null}
      </div>

      {/* Right Section */}
      <div className="agentTracesQueryPanelWidgets__right">
        {!askAIInModeToggle && <AskAIButton />}
        {modeToggle}
      </div>
    </div>
  );
};
