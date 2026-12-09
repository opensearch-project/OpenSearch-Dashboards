/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import '../explore_page.scss';

import React, { useState } from 'react';
import { EuiErrorBoundary, EuiPage, EuiPageBody } from '@elastic/eui';
import { AppMountParameters, HeaderVariant } from 'opensearch-dashboards/public';
import { useDispatch, useSelector } from 'react-redux';
import { i18n } from '@osd/i18n';
import { useOpenSearchDashboards } from '../../../../../opensearch_dashboards_react/public';
import { ExploreServices } from '../../../types';
import { QueryPanel } from '../../../components/query_panel';
import { useInitialQueryExecution } from '../../utils/hooks/use_initial_query_execution';
import { useUrlStateSync } from '../../utils/hooks/use_url_state_sync';
import { useTimefilterSubscription } from '../../utils/hooks/use_timefilter_subscription';
import { useHeaderVariants } from '../../utils/hooks/use_header_variants';
import { BottomContainer } from '../../../components/container/bottom_container';
import { ResizableQueryContainer } from '../../../components/container/resizable_query_container';
import { TopNav } from '../../../components/top_nav/top_nav';
import { useInitPage } from '../../../application/utils/hooks/use_page_initialization';
import { EXPLORE_PATTERNS_TAB_ID, EXPLORE_VISUALIZATION_TAB_ID } from '../../../../common';
import { setActiveTab } from '../../utils/state_management/slices';
import { selectDataset } from '../../utils/state_management/selectors';
import { RootState } from '../../utils/state_management/store';
import { AnalyzeResultPane, useAnalyzeQuery } from '../../../components/analyze';
import { LogsQueryPanel } from '../logs/logs_query_panel';
import { TRACES_PROFILE } from '../logs/ppl_builder/profile';
import { TraceFlyout } from './trace_flyout/trace_flyout';
import { TraceFlyoutProvider } from './trace_flyout/trace_flyout_context';
/**
 * Main application component for the Explore plugin
 * @experimental
 */
export const TracesPage: React.FC<Partial<Pick<AppMountParameters, 'setHeaderActionMenu'>>> = ({
  setHeaderActionMenu,
}) => {
  const { services } = useOpenSearchDashboards<ExploreServices>();
  const { savedExplore } = useInitPage();
  const { keyboardShortcut } = services;
  const dispatch = useDispatch();

  keyboardShortcut?.useKeyboardShortcut({
    id: 'switchToPatternsTabTraces',
    pluginId: 'explore',
    name: i18n.translate('explore.tracesPage.switchToPatternsTabShortcut', {
      defaultMessage: 'Switch to patterns tab',
    }),
    category: i18n.translate('explore.tracesPage.navigationCategory', {
      defaultMessage: 'Navigation',
    }),
    keys: 'shift+p',
    execute: () => dispatch(setActiveTab(EXPLORE_PATTERNS_TAB_ID)),
  });

  keyboardShortcut?.useKeyboardShortcut({
    id: 'switchToVisualizationTabTraces',
    pluginId: 'explore',
    name: i18n.translate('explore.tracesPage.switchToVisualizationTabShortcut', {
      defaultMessage: 'Switch to visualization tab',
    }),
    category: i18n.translate('explore.tracesPage.navigationCategory', {
      defaultMessage: 'Navigation',
    }),
    keys: 'shift+v',
    execute: () => dispatch(setActiveTab(EXPLORE_VISUALIZATION_TAB_ID)),
  });

  useInitialQueryExecution(services);
  useUrlStateSync(services);
  useTimefilterSubscription(services);
  useHeaderVariants(services, HeaderVariant.APPLICATION);

  const queryBuilderEnabled = Boolean(services.capabilities?.explore?.tracesQueryBuilderEnabled);
  // Keyed on dataset id below to remount the builder panel on dataset switch, discarding stale draft state.
  const dataset = useSelector(selectDataset);
  // The builder reports its live mode up so the container can size the panel to it.
  const [isBuilderCodeMode, setIsBuilderCodeMode] = useState(true);
  const [isBuilderCollapsed, setIsBuilderCollapsed] = useState(false);

  // Inspect query (PPL analyze), behind `explore.pplAnalyze.enabled`.
  const queryState = useSelector((state: RootState) => state.query);
  const analyze = useAnalyzeQuery({
    enabled: services.pplAnalyzeEnabled,
    query: queryState,
    http: services.http,
    timefilter: services.data.query.timefilter.timefilter,
  });

  return (
    <EuiErrorBoundary>
      <TraceFlyoutProvider>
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
                      builderProfile={TRACES_PROFILE}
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
        <TraceFlyout />
      </TraceFlyoutProvider>
    </EuiErrorBoundary>
  );
};
