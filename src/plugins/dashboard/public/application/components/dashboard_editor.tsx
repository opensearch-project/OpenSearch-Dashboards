/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { EventEmitter } from 'events';
import { i18n } from '@osd/i18n';
import { DashboardTopNav } from '../components/dashboard_top_nav';
import { useChromeVisibility } from '../utils/use/use_chrome_visibility';
import { useOpenSearchDashboards } from '../../../../opensearch_dashboards_react/public';
import { useSavedDashboardInstance } from '../utils/use/use_saved_dashboard_instance';
import { DashboardServices } from '../../types';
import { useDashboardAppAndGlobalState } from '../utils/use/use_dashboard_app_state';
import { useEditorUpdates } from '../utils/use/use_editor_updates';
import { HeaderVariant } from '../../../../../core/public';
import { ViewMode } from '../../../../embeddable/public';
import { DashboardVariables } from './dashboard_variables';

export const DashboardEditor = () => {
  const { id: dashboardIdFromUrl } = useParams<{ id: string }>();
  const { services } = useOpenSearchDashboards<DashboardServices>();
  const { chrome, uiSettings, keyboardShortcut, chat } = services;
  // Master switch for the Dashboard Variables feature (dashboard.variables.enabled, default false).
  const variablesEnabled =
    services.pluginInitializerContext.config.get<{ variables?: { enabled?: boolean } }>()?.variables
      ?.enabled ?? false;
  const exploreEnabled = services.application.capabilities.explore?.show === true;
  const { setHeaderVariant } = chrome;
  const isChromeVisible = useChromeVisibility({ chrome });
  const [eventEmitter] = useState(new EventEmitter());
  const showActionsInGroup = uiSettings.get('home:useNewHomePage');

  const { savedDashboard: savedDashboardInstance, dashboard } = useSavedDashboardInstance({
    services,
    eventEmitter,
    isChromeVisible,
    dashboardIdFromUrl,
  });

  const { appState, currentContainer, indexPatterns, inputsNoPanelApplies } =
    useDashboardAppAndGlobalState({
      services,
      eventEmitter,
      savedDashboardInstance,
      dashboard,
    });

  const { isEmbeddableRendered, currentAppState } = useEditorUpdates({
    services,
    eventEmitter,
    savedDashboardInstance,
    dashboard,
    dashboardContainer: currentContainer,
    appState,
  });

  useEffect(() => {
    chat?.screenshot?.configure({
      enabled: true,
      title: i18n.translate('dashboard.editor.chat.addScreenshot', {
        defaultMessage: 'Add dashboard screenshot',
      }),
    });
    return () => {
      chat?.screenshot.configure({ enabled: false });
    };
  }, [chat]);

  useEffect(() => {
    if (showActionsInGroup) setHeaderVariant?.(HeaderVariant.APPLICATION);

    return () => {
      setHeaderVariant?.();
    };
  }, [setHeaderVariant, showActionsInGroup]);

  const handleFullScreen = useCallback(() => {
    if (appState) {
      appState.transitions.set('fullScreenMode', true);
    }
  }, [appState]);

  keyboardShortcut?.useKeyboardShortcut({
    id: 'dashboard_fullscreen',
    pluginId: 'dashboard',
    name: i18n.translate('dashboard.editor.toggleFullScreenShortcut', {
      defaultMessage: 'Toggle full-screen',
    }),
    category: i18n.translate('dashboard.editor.panelLayoutCategory', {
      defaultMessage: 'Panel / layout',
    }),
    keys: 'shift+f',
    execute: handleFullScreen,
  });

  return (
    <div>
      <div>
        {savedDashboardInstance && appState && currentAppState && currentContainer && dashboard && (
          <>
            <DashboardTopNav
              isChromeVisible={isChromeVisible}
              savedDashboardInstance={savedDashboardInstance}
              appState={appState!}
              dashboard={dashboard}
              currentAppState={currentAppState}
              isEmbeddableRendered={isEmbeddableRendered}
              indexPatterns={indexPatterns}
              inputsNoPanelApplies={inputsNoPanelApplies}
              currentContainer={currentContainer}
              dashboardIdFromUrl={dashboardIdFromUrl}
              eventEmitter={eventEmitter}
            />
            {/* Dashboard Variables are controlled by dashboard.variables.enabled and require Explore. */}
            {variablesEnabled && exploreEnabled && currentContainer.variableService && (
              <DashboardVariables
                variableService={currentContainer.variableService}
                interpolationService={currentContainer.variableInterpolationService}
                isEditMode={currentAppState?.viewMode === ViewMode.EDIT}
                getPanelQueries={() => currentContainer.getPanelQueries()}
                dashboardId={savedDashboardInstance?.id}
                onSaveDashboard={() => {
                  // Emit event to trigger dashboard save
                  eventEmitter.emit('triggerDashboardSave');
                }}
                onEnterEditMode={() => {
                  // Switch to edit mode
                  if (appState) {
                    appState.transitions.set('viewMode', ViewMode.EDIT);
                  }
                }}
              />
            )}
          </>
        )}
      </div>
    </div>
  );
};
