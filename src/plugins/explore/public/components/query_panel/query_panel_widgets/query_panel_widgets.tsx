/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { EuiButtonEmpty, EuiText } from '@elastic/eui';
import { FormattedMessage } from '@osd/i18n/react';
import { useSelector } from 'react-redux';
import { DatasetSelectWidget } from './dataset_select';
import { SaveQueryButton } from './save_query';
import { RecentQueriesButton } from './recent_queries_button';
import { LanguageToggle } from './language_toggle';
import { QueryPanelActions } from './query_panel_actions';
import { ExploreServices } from '../../../types';
import { useOpenSearchDashboards } from '../../../../../opensearch_dashboards_react/public';
// @ts-ignore - allow side-effect scss import without type declarations
import './query_panel_widgets.scss';
import { AskAIButton } from './ask_ai_button';
import { useFlavorId } from '../../../helpers/use_flavor_id';
import { ExploreFlavor } from '../../../../common';
import {
  selectQueryLanguage,
  selectIsPromptEditorMode,
} from '../../../application/utils/state_management/selectors';
export { useAnalyzePanelState } from './use_analyze_panel_state';

interface QueryPanelWidgetsProps {
  analyzeIsOpen?: boolean;
  onToggleAnalyze?: () => void;
  hasAnalyzeResult?: boolean;
  hideAskAI?: boolean;
  /** The Ask AI link is not shown: Prompt is a choice of the mode toggle, which takes its place. */
  askAIInModeToggle?: boolean;
  builderOnly?: boolean;
  /** The Code / Builder switch, kept in this row so it doesn't take a column of the panel. */
  modeToggle?: React.ReactNode;
}

export const QueryPanelWidgets = ({
  analyzeIsOpen,
  onToggleAnalyze,
  hasAnalyzeResult,
  hideAskAI,
  askAIInModeToggle,
  builderOnly,
  modeToggle,
}: QueryPanelWidgetsProps) => {
  const { services } = useOpenSearchDashboards<ExploreServices>();
  const { queryPanelActionsRegistry } = services;
  const flavorId = useFlavorId();
  const isMetrics = flavorId === ExploreFlavor.Metrics;
  const queryLanguage = useSelector(selectQueryLanguage);
  const isPromptMode = useSelector(selectIsPromptEditorMode);
  // Only show Analyze for PPL queries in query mode — not SQL, not prompt mode
  const isPPLQueryMode = queryLanguage === 'PPL' && !isPromptMode;

  return (
    <div className="exploreQueryPanelWidgets">
      {/* Left Section */}
      <div className="exploreQueryPanelWidgets__left">
        <LanguageToggle hideAI={hideAskAI} builderOnly={builderOnly} />
        {!isMetrics && <DatasetSelectWidget />}
        <div className="exploreQueryPanelWidgets__verticalSeparator" />
        <RecentQueriesButton />
        <div className="exploreQueryPanelWidgets__verticalSeparator" />
        <SaveQueryButton />
        {!queryPanelActionsRegistry.isEmpty() ? (
          <>
            <div className="exploreQueryPanelWidgets__verticalSeparator" />
            <QueryPanelActions registry={queryPanelActionsRegistry} />
          </>
        ) : null}
      </div>

      {/* Right Section */}
      <div className="exploreQueryPanelWidgets__right">
        {isPPLQueryMode && onToggleAnalyze && (
          <>
            <EuiButtonEmpty
              size="xs"
              onClick={onToggleAnalyze}
              isSelected={analyzeIsOpen}
              data-test-subj="exploreAnalyzeButton"
              iconType="inspect"
            >
              <EuiText size="xs">
                <FormattedMessage
                  id="explore.queryPanel.inspectQueryButton"
                  defaultMessage="Inspect Query"
                />
              </EuiText>
            </EuiButtonEmpty>
            <div className="exploreQueryPanelWidgets__verticalSeparator" />
          </>
        )}
        {!hideAskAI && !askAIInModeToggle && <AskAIButton />}
        {modeToggle}
      </div>
    </div>
  );
};
