/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import '../agent_traces_page.scss';

import React, { useState } from 'react';
import { useSelector } from 'react-redux';
import { EuiErrorBoundary, EuiPage, EuiPageBody } from '@elastic/eui';
import { AppMountParameters, HeaderVariant } from 'opensearch-dashboards/public';
import { useOpenSearchDashboards } from '../../../../../opensearch_dashboards_react/public';
import { AgentTracesServices } from '../../../types';
import { QueryPanel, QueryBuilderPanel } from '../../../components/query_panel';
import { useInitialQueryExecution } from '../../utils/hooks/use_initial_query_execution';
import { useUrlStateSync } from '../../utils/hooks/use_url_state_sync';
import { useTimefilterSubscription } from '../../utils/hooks/use_timefilter_subscription';
import { useHeaderVariants } from '../../utils/hooks/use_header_variants';
import { BottomContainer } from '../../../components/container/bottom_container';
import { ResizableQueryContainer } from '../../../components/container/resizable_query_container';
import { TopNav } from '../../../components/top_nav/top_nav';
import { selectDataset } from '../../utils/state_management/selectors';
import { RootState } from '../../utils/state_management/store';
import { AnalyzeResultPane, useAnalyzeQuery } from '../../../../../explore/public';
import { useInitPage } from '../../../application/utils/hooks/use_page_initialization';

export const TracesPage: React.FC<Partial<Pick<AppMountParameters, 'setHeaderActionMenu'>>> = ({
  setHeaderActionMenu,
}) => {
  const { services } = useOpenSearchDashboards<AgentTracesServices>();
  const { savedAgentTraces } = useInitPage();

  useInitialQueryExecution(services);
  useUrlStateSync(services);
  useTimefilterSubscription(services);
  useHeaderVariants(services, HeaderVariant.APPLICATION);

  const queryBuilderEnabled = Boolean(services.capabilities?.agentTraces?.queryBuilderEnabled);
  // Keyed on dataset id below to remount the builder panel on dataset switch, discarding stale draft state.
  const dataset = useSelector(selectDataset);
  // The builder reports whether it is on screen, so the container can size the panel to it.
  const [isBuilderActive, setIsBuilderActive] = useState(false);
  const [isBuilderCollapsed, setIsBuilderCollapsed] = useState(false);

  // Inspect query (PPL analyze), behind `explore.pplAnalyze.enabled`.
  const queryState = useSelector((state: RootState) => state.query);
  const analyze = useAnalyzeQuery({
    enabled: Boolean(services.capabilities?.agentTraces?.pplAnalyzeEnabled),
    query: queryState,
    http: services.http,
    timefilter: services.data.query.timefilter.timefilter,
  });

  return (
    <EuiErrorBoundary>
      <div className="agentTraces-mainPage">
        <EuiPage className="agentTraces-layout" paddingSize="none" grow={false}>
          <EuiPageBody className="agentTraces-layout__page-body">
            <TopNav setHeaderActionMenu={setHeaderActionMenu} savedAgentTraces={savedAgentTraces} />

            <ResizableQueryContainer
              queryPanel={
                queryBuilderEnabled ? (
                  <QueryBuilderPanel
                    key={dataset?.id}
                    analyze={analyze}
                    onBuilderActiveChange={setIsBuilderActive}
                    onBuilderCollapsedChange={setIsBuilderCollapsed}
                  />
                ) : (
                  <QueryPanel analyze={analyze} />
                )
              }
              builderActive={queryBuilderEnabled && isBuilderActive}
              builderCollapsed={isBuilderCollapsed}
            >
              {analyze.isShown ? <AnalyzeResultPane {...analyze} /> : <BottomContainer />}
            </ResizableQueryContainer>
          </EuiPageBody>
        </EuiPage>
      </div>
    </EuiErrorBoundary>
  );
};
