/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import '../explore_page.scss';

import React, { useCallback, useEffect, useState } from 'react';
import {
  EuiButtonEmpty,
  EuiErrorBoundary,
  EuiLoadingSpinner,
  EuiPage,
  EuiPageBody,
  EuiText,
} from '@elastic/eui';
import { AppMountParameters, HeaderVariant } from 'opensearch-dashboards/public';
import { useDispatch, useSelector } from 'react-redux';
import { i18n } from '@osd/i18n';
import { FormattedMessage } from '@osd/i18n/react';
import { RootState } from '../../utils/state_management/store';
import { useOpenSearchDashboards } from '../../../../../opensearch_dashboards_react/public';
import { ExploreServices } from '../../../types';
import { QueryPanel } from '../../../components/query_panel';
import { AnalyzeResultPane, useAnalyzeQuery } from '../../../components/analyze';
import { useInitialQueryExecution } from '../../utils/hooks/use_initial_query_execution';
import { useUrlStateSync } from '../../utils/hooks/use_url_state_sync';
import { useTimefilterSubscription } from '../../utils/hooks/use_timefilter_subscription';
import { useHeaderVariants } from '../../utils/hooks/use_header_variants';
import { BottomContainer } from '../../../components/container/bottom_container';
import { ResizableQueryContainer } from '../../../components/container/resizable_query_container';
import { TopNav } from '../../../components/top_nav/top_nav';
import { useInitPage } from '../../../application/utils/hooks/use_page_initialization';
import {
  EXPLORE_LOGS_TAB_ID,
  EXPLORE_PATTERNS_TAB_ID,
  EXPLORE_VISUALIZATION_TAB_ID,
} from '../../../../common';
import { setActiveTab } from '../../utils/state_management/slices';
import { selectDataset } from '../../utils/state_management/selectors';
import { LogsQueryPanel } from './logs_query_panel';
import { LOGS_PROFILE } from './ppl_builder/profile';
import { useBuilderOnlyMode } from './use_builder_only_mode';

/**
 * Main application component for the Explore plugin
 */
export const LogsPage: React.FC<Partial<Pick<AppMountParameters, 'setHeaderActionMenu'>>> = ({
  setHeaderActionMenu,
}) => {
  const { services } = useOpenSearchDashboards<ExploreServices>();
  const { savedExplore } = useInitPage();
  const { keyboardShortcut } = services;
  const dispatch = useDispatch();

  keyboardShortcut?.useKeyboardShortcut({
    id: 'switchToLogsTabLogs',
    pluginId: 'explore',
    name: i18n.translate('explore.logsPage.switchToLogsTabShortcut', {
      defaultMessage: 'Switch to logs tab',
    }),
    category: i18n.translate('explore.logsPage.navigationCategory', {
      defaultMessage: 'Navigation',
    }),
    keys: 'shift+l',
    execute: () => dispatch(setActiveTab(EXPLORE_LOGS_TAB_ID)),
  });

  keyboardShortcut?.useKeyboardShortcut({
    id: 'switchToPatternsTabLogs',
    pluginId: 'explore',
    name: i18n.translate('explore.logsPage.switchToPatternsTabShortcut', {
      defaultMessage: 'Switch to patterns tab',
    }),
    category: i18n.translate('explore.logsPage.navigationCategory', {
      defaultMessage: 'Navigation',
    }),
    keys: 'shift+p',
    execute: () => dispatch(setActiveTab(EXPLORE_PATTERNS_TAB_ID)),
  });

  keyboardShortcut?.useKeyboardShortcut({
    id: 'switchToVisualizationTabLogs',
    pluginId: 'explore',
    name: i18n.translate('explore.logsPage.switchToVisualizationTabShortcut', {
      defaultMessage: 'Switch to visualization tab',
    }),
    category: i18n.translate('explore.logsPage.navigationCategory', {
      defaultMessage: 'Navigation',
    }),
    keys: 'shift+v',
    execute: () => dispatch(setActiveTab(EXPLORE_VISUALIZATION_TAB_ID)),
  });

  useInitialQueryExecution(services);
  useUrlStateSync(services);
  useTimefilterSubscription(services);
  useHeaderVariants(services, HeaderVariant.APPLICATION);

  const queryState = useSelector((state: RootState) => state.query);

  const queryBuilderEnabled = Boolean(services.capabilities?.explore?.logsQueryBuilderEnabled);

  // Workspace-level setting: when on, the logs editor allows only the visual builder.
  const builderOnlyMode = useBuilderOnlyMode(queryBuilderEnabled);

  // Keyed on dataset id below to remount the builder panel on dataset switch, discarding stale draft state.
  const dataset = useSelector(selectDataset);

  // The builder reports its live mode up via onModeChange, so the container can size the panel to
  // it; the classic editor is always "code mode".
  const [isBuilderCodeMode, setIsBuilderCodeMode] = useState(true);
  const [isBuilderCollapsed, setIsBuilderCollapsed] = useState(false);

  // Inspect query (PPL analyze), behind `explore.pplAnalyze.enabled`.
  const analyze = useAnalyzeQuery({
    enabled: services.pplAnalyzeEnabled,
    query: queryState,
    http: services.http,
    timefilter: services.data.query.timefilter.timefilter,
  });

  return (
    <EuiErrorBoundary>
      <div className="mainPage">
        <EuiPage className="explore-layout" paddingSize="none" grow={false}>
          <EuiPageBody className="explore-layout__page-body">
            <TopNav setHeaderActionMenu={setHeaderActionMenu} savedExplore={savedExplore} />

            <ResizableQueryContainer
              queryPanel={
                queryBuilderEnabled ? (
                  <LogsQueryPanel
                    key={dataset?.id}
                    analyze={analyze}
                    onModeChange={setIsBuilderCodeMode}
                    onCollapsedChange={setIsBuilderCollapsed}
                    builderOnlyMode={builderOnlyMode}
                    builderProfile={LOGS_PROFILE}
                  />
                ) : (
                  <QueryPanel
                    analyzeIsOpen={analyze.enabled ? analyze.isOpen : undefined}
                    onToggleAnalyze={analyze.enabled ? () => analyze.toggle() : undefined}
                    hasAnalyzeResult={analyze.enabled ? analyze.hasResult : undefined}
                  />
                )
              }
              builderActive={queryBuilderEnabled && !isBuilderCodeMode}
              builderCollapsed={isBuilderCollapsed}
            >
              {analyze.isShown ? (
                <AnalyzeResultPane {...analyze} />
              ) : (
                /* Main content area with resizable panels under QueryPanel */
                <BottomContainer />
              )}
            </ResizableQueryContainer>
          </EuiPageBody>
        </EuiPage>
      </div>
    </EuiErrorBoundary>
  );
};
