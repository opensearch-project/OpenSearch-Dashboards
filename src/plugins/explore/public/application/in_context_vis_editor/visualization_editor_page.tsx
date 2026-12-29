/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useState } from 'react';
import {
  EuiPage,
  EuiErrorBoundary,
  EuiResizableContainer,
  EuiPageBody,
  useIsWithinBreakpoints,
} from '@elastic/eui';
import { HeaderVariant, MountPoint } from 'opensearch-dashboards/public';
import { useOpenSearchDashboards } from '../../../../opensearch_dashboards_react/public';
import { ExploreServices } from '../../types';

import { useInitialSaveExplore } from './hooks/use_initial_save_explore';
import { ResizableQueryPanelAndVisualization } from './component/visualization_editor_bottom_left_container';
import { TopNav } from './component/top_nav';
import { useHeaderVariants } from '../utils/hooks/use_header_variants';
import './visualization_editor.scss';

import { RightStyleOptionsPanel } from './component/visualization_editor_right_container';
import { useQueryBuilderState } from './hooks/use_query_builder_state';
import { useVisualizationBuilder } from './hooks/use_visualization_builder';
import { syncQueryStateWithUrl } from '../../../../data/public';
import { VISUALIZATION_EDITOR_APP_ID } from '../../../common';
import { getBreadcrumbs } from './utils';
import { useInitialContainerContext } from './hooks/use_initial_container_context';
import { useVariables } from './hooks/use_variables';
import { DashboardSelectionModal } from './component/dashboard_selection_modal';

export const VisualizationEditorPage = ({
  setHeaderActionMenu,
}: {
  setHeaderActionMenu: (menuMount: MountPoint | undefined) => void;
}) => {
  const { services } = useOpenSearchDashboards<ExploreServices>();
  const {
    core: { application },
    scopedHistory,
    chrome,
    osdUrlStateStorage,
    data,
    embeddable,
    dashboard,
  } = services;
  const isMobile = useIsWithinBreakpoints(['xs', 's', 'm']);
  const { queryBuilder } = useQueryBuilderState();
  const { visualizationBuilderForEditor } = useVisualizationBuilder();

  const {
    context: { containerInfo, originatingApp },
    containerVariables,
    referencingDashboards,
    needsDashboardSelection,
    selectDashboard,
    skipDashboardSelection,
  } = useInitialContainerContext();

  const { variableService } = useVariables(containerVariables);
  const { VariablesBar } = dashboard;

  const [initialized, setInitialized] = useState(false);

  const { savedExplore, savedQueryState, savedVisConfig, error, isLoading } =
    useInitialSaveExplore();

  useEffect(() => {
    const init = async () => {
      if (!savedExplore) return;

      // Wait for dashboard selection if needed
      if (needsDashboardSelection) return;

      if (error) {
        // return to default path
        scopedHistory?.push('/#');
      }
      if (savedExplore?.id) {
        chrome.docTitle.change(savedExplore.title);

        chrome.recentlyAccessed.add(
          `/app/${VISUALIZATION_EDITOR_APP_ID}/#/edit/${savedExplore.id}`,
          savedExplore.title,
          savedExplore.id,
          { type: 'explore' }
        );
      }

      chrome.setBreadcrumbs([
        ...getBreadcrumbs(application.navigateToApp, embeddable, originatingApp, containerInfo),
        { text: savedExplore?.title },
      ]);

      if (savedVisConfig) {
        visualizationBuilderForEditor.setVisConfig({
          type: savedVisConfig.chartType,
          title: savedVisConfig.title,
          description: savedVisConfig.description,
          styles: savedVisConfig.params,
          axesMapping: savedVisConfig.axesMapping,
          splitField: savedVisConfig.splitField,
          splitLayout: savedVisConfig.splitLayout,
          showSplitLabel: savedVisConfig.showSplitLabel,
          dataTransformations: savedVisConfig.dataTransformations,
        });
      }

      visualizationBuilderForEditor.init();
      await queryBuilder.init({ savedQueryState });

      if (
        (savedExplore.id || queryBuilder.queryState$.getValue().query !== '') &&
        // A dataset type that requires an explicit Run runs nothing on its own, not even on page
        // load: its query waits for Run or Refresh.
        !queryBuilder.requiresExplicitRun()
      ) {
        // For an existing saved explore, execute the query on page load.
        // For a new saved explore, execute the query only when it is not empty.
        // This avoids fixing the visualization persisted as a table for an empty query.
        queryBuilder.executeQuery();
      }
      setInitialized(true);
    };
    init();
  }, [
    embeddable,
    containerInfo,
    originatingApp,
    application?.navigateToApp,
    scopedHistory,
    error,
    chrome,
    isLoading,
    savedExplore,
    queryBuilder,
    savedVisConfig,
    savedQueryState,
    osdUrlStateStorage,
    visualizationBuilderForEditor,
    needsDashboardSelection,
  ]);

  useEffect(() => {
    // syncs `_g` timeRange of url with query services
    if (!osdUrlStateStorage) return;
    const { stop } = syncQueryStateWithUrl(data.query, osdUrlStateStorage);

    return () => {
      stop();
    };
  }, [osdUrlStateStorage, data.query]);

  useEffect(() => {
    return () => {
      queryBuilder.reset();
      visualizationBuilderForEditor.reset();
    };
  }, [queryBuilder, visualizationBuilderForEditor]);

  // Update variable names in queryBuilder when variables change
  useEffect(() => {
    if (!variableService) {
      queryBuilder.setVariableNames([]);
      return;
    }
    const subscription = variableService.getVariables$().subscribe((variables) => {
      const variableNames = variables.map((v) => v.name);
      queryBuilder.setVariableNames(variableNames);
    });
    return () => subscription.unsubscribe();
  }, [variableService, queryBuilder]);

  useHeaderVariants(services, HeaderVariant.APPLICATION);

  // Show only the dashboard selection modal if needed
  if (needsDashboardSelection) {
    return (
      <EuiErrorBoundary>
        <DashboardSelectionModal
          dashboards={referencingDashboards}
          onSelect={selectDashboard}
          onCancel={skipDashboardSelection}
        />
      </EuiErrorBoundary>
    );
  }

  if (isLoading || !initialized) {
    return null;
  }

  return (
    <EuiErrorBoundary>
      <div className="mainPage">
        <EuiPage className="explore-layout" paddingSize="none" grow={false}>
          <EuiPageBody className="explore-layout__page-body">
            <TopNav setHeaderActionMenu={setHeaderActionMenu} savedExplore={savedExplore} />

            <EuiResizableContainer
              direction={isMobile ? 'vertical' : 'horizontal'}
              className="explore-layout__bottom-panel"
            >
              {(EuiResizablePanel, EuiResizableButton) => {
                return (
                  <>
                    <EuiResizablePanel
                      id="left_container"
                      initialSize={80}
                      minSize="75%"
                      paddingSize="none"
                      className="resizable-panel-left"
                    >
                      {variableService && VariablesBar && (
                        <VariablesBar variableService={variableService} />
                      )}
                      <ResizableQueryPanelAndVisualization />
                    </EuiResizablePanel>
                    <EuiResizableButton />
                    <EuiResizablePanel
                      id="right__container"
                      className="resizable-panel-right"
                      initialSize={20}
                      minSize="15%"
                      paddingSize="none"
                    >
                      <RightStyleOptionsPanel />
                    </EuiResizablePanel>
                  </>
                );
              }}
            </EuiResizableContainer>
          </EuiPageBody>
        </EuiPage>
      </div>
    </EuiErrorBoundary>
  );
};
