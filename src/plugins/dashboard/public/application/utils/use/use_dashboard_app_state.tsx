/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import EventEmitter from 'events';
import { useEffect, useState } from 'react';
import { cloneDeep } from 'lodash';
import { map } from 'rxjs/operators';
import { Subscription, merge } from 'rxjs';
import { IndexPattern, connectToQueryState, opensearchFilters } from '../../../../../data/public';
import { normalizeDashboardQuery } from '../../utils/migrate_legacy_query';
import { DashboardServices } from '../../../types';

import { DashboardAppStateContainer } from '../../../types';
import { migrateAppState, getAppStateDefaults } from '../../utils';
import { createDashboardGlobalAndAppState, updateStateUrl } from '../create_dashboard_app_state';
import { SavedObjectDashboard } from '../../../saved_dashboards';
import {
  createDashboardContainer,
  handleDashboardContainerInputs,
  handleDashboardContainerOutputs,
  refreshDashboardContainer,
  renderEmpty,
} from '../create_dashboard_container';
import { DashboardContainer } from '../../embeddable';
import { Dashboard } from '../../../dashboard';

/**
 * This effect is responsible for instantiating the dashboard app and global state container,
 * which is in sync with "_a" and "_g" url param
 */
export const useDashboardAppAndGlobalState = ({
  services,
  eventEmitter,
  savedDashboardInstance,
  dashboard,
}: {
  services: DashboardServices;
  eventEmitter: EventEmitter;
  savedDashboardInstance?: SavedObjectDashboard;
  dashboard?: Dashboard;
}) => {
  const [appState, setAppState] = useState<DashboardAppStateContainer | undefined>();
  const [currentContainer, setCurrentContainer] = useState<DashboardContainer | undefined>();
  const [indexPatterns, setIndexPatterns] = useState<IndexPattern[]>([]);
  // The dashboard inputs that none of its panels applies, e.g. `dashboard.filters`.
  const [inputsNoPanelApplies, setInputsNoPanelApplies] = useState<string[]>([]);

  useEffect(() => {
    if (savedDashboardInstance && dashboard) {
      let unsubscribeFromDashboardContainer: () => void;
      // The container this effect created, destroyed in the cleanup so its panels stop their
      // in-flight requests and subscriptions when the dashboard is left or switched.
      let createdContainer: DashboardContainer | undefined;
      let isCleanedUp = false;

      const {
        dashboardConfig,
        usageCollection,
        opensearchDashboardsVersion,
        osdUrlStateStorage,
        scopedHistory,
      } = services;
      const hideWriteControls = dashboardConfig.getHideWriteControls();
      const stateDefaults = migrateAppState(
        getAppStateDefaults(savedDashboardInstance, hideWriteControls),
        opensearchDashboardsVersion,
        usageCollection
      );

      const { stateContainer, stopStateSync, stopSyncingQueryServiceStateWithUrl } =
        createDashboardGlobalAndAppState({
          stateDefaults,
          osdUrlStateStorage,
          services,
          savedDashboardInstance,
        });

      const {
        filterManager,
        queryString,
        timefilter: { timefilter },
      } = services.data.query;

      const { history } = services;

      // sync initial app state from state container to managers
      filterManager.setAppFilters(cloneDeep(stateContainer.getState().filters));
      // A saved dashboard owns its complete query. Replace the shared query instead of merging it,
      // otherwise a dataset left by the previous app can become part of the dashboard query.
      queryString.setQuery(normalizeDashboardQuery(stateContainer.getState().query), false, false);

      // setup syncing of app filters between app state and query services
      const stopSyncingAppFilters = connectToQueryState(
        services.data.query,
        {
          set: ({ filters, query }) => {
            stateContainer.transitions.set('filters', filters || []);
            // An absent query must stay empty rather than regenerating a dataset-aware default that
            // Dashboard cannot execute at the dashboard level.
            stateContainer.transitions.set(
              'query',
              normalizeDashboardQuery(query || { query: '', language: 'kuery' })
            );
          },
          get: () => ({
            filters: stateContainer.getState().filters,
            query: normalizeDashboardQuery(stateContainer.getState().query),
          }),
          state$: stateContainer.state$.pipe(
            map((state) => ({
              filters: state.filters,
              query: queryString.formatQuery(state.query),
            }))
          ),
        },
        {
          filters: opensearchFilters.FilterStateStore.APP_STATE,
          query: true,
        }
      );

      const getDashboardContainer = async () => {
        const subscriptions = new Subscription();
        const dashboardContainer = await createDashboardContainer({
          services,
          savedDashboard: savedDashboardInstance,
          appState: stateContainer,
        });
        if (!dashboardContainer) {
          return;
        }
        // The dashboard was left (or switched) while the container was being created.
        if (isCleanedUp) {
          dashboardContainer.destroy();
          return;
        }
        createdContainer = dashboardContainer;

        // Ensure empty state is attached to current container being dispatched
        dashboardContainer.renderEmpty = () =>
          renderEmpty(dashboardContainer, stateContainer, services);

        // Ensure update app state in url is attached to current container being dispatched
        dashboardContainer.updateAppStateUrl = ({
          replace,
          pathname,
        }: {
          replace: boolean;
          pathname?: string;
        }) => {
          const updated = updateStateUrl({
            osdUrlStateStorage,
            state: stateContainer.getState(),
            scopedHistory,
            replace,
          });

          if (pathname) {
            history[updated ? 'replace' : 'push']({
              ...history.location,
              pathname,
            });
          }
        };

        setCurrentContainer(dashboardContainer);

        const stopSyncingDashboardContainerOutputs = handleDashboardContainerOutputs(
          services,
          dashboardContainer,
          setIndexPatterns,
          setInputsNoPanelApplies
        );

        const stopSyncingDashboardContainerInputs = handleDashboardContainerInputs(
          services,
          dashboardContainer,
          stateContainer,
          dashboard!
        );

        // If app state is changes, then set unsaved changes to true
        // the only thing app state is not tracking is the time filter, need to check the previous dashboard if they count time filter change or not
        const stopSyncingFromAppState = stateContainer.subscribe((appStateData) => {
          refreshDashboardContainer({
            dashboardContainer,
            dashboardServices: services,
            savedDashboard: dashboard!,
            appStateData,
          });
        });

        subscriptions.add(stopSyncingFromAppState);

        // Need to add subscription for time filter specifically because app state is not tracking time filters
        // since they are part of the global state, not app state
        // However, we still need to update the dashboard container with the correct time filters because dashboard
        // container embeddable needs them to correctly pass them down and update its child visualization embeddables
        const stopSyncingFromTimeFilters = merge(
          timefilter.getRefreshIntervalUpdate$(),
          timefilter.getTimeUpdate$()
        ).subscribe(() => {
          refreshDashboardContainer({
            dashboardServices: services,
            dashboardContainer,
            savedDashboard: dashboard!,
            appStateData: stateContainer.getState(),
          });
        });

        subscriptions.add(stopSyncingFromTimeFilters);

        const stopSyncingFromGlobalFilters = filterManager.getUpdates$().subscribe(() => {
          refreshDashboardContainer({
            dashboardServices: services,
            dashboardContainer,
            savedDashboard: dashboard!,
            appStateData: stateContainer.getState(),
          });
        });

        subscriptions.add(stopSyncingFromGlobalFilters);

        unsubscribeFromDashboardContainer = () => {
          stopSyncingDashboardContainerInputs();
          stopSyncingDashboardContainerOutputs();
          subscriptions.unsubscribe();
        };
      };

      getDashboardContainer();
      setAppState(stateContainer);

      return () => {
        stopStateSync();
        stopSyncingAppFilters();
        stopSyncingQueryServiceStateWithUrl();
        unsubscribeFromDashboardContainer?.();
        isCleanedUp = true;
        createdContainer?.destroy();
        setCurrentContainer(undefined);
      };
    }
  }, [dashboard, eventEmitter, savedDashboardInstance, services]);

  return { appState, currentContainer, indexPatterns, inputsNoPanelApplies };
};
