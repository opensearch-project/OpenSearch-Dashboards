/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { i18n } from '@osd/i18n';
import { useObservable } from 'react-use';
import { AppMountParameters } from 'opensearch-dashboards/public';
import { useSelector as useNewStateSelector, useDispatch } from 'react-redux';
import { useOpenOnUrlMarker } from '../../../../opensearch_dashboards_utils/public';
import { useSyncQueryStateWithUrl, cancelPPLAnalyze } from '../../../../data/public';
import { useOpenSearchDashboards } from '../../../../opensearch_dashboards_react/public';
import { TopNavMenuItemRenderType } from '../../../../navigation/public';
import { PLUGIN_ID } from '../../../common';
import { ExploreServices } from '../../types';
import { useDatasetContext } from '../../application/context';
import { ExecutionContextSearch } from '../../../../expressions/common';
import {
  selectTabState,
  selectActiveTabId,
  selectQueryStatus,
} from '../../application/utils/state_management/selectors';
import { useFlavorId } from '../../helpers/use_flavor_id';
import { getTopNavLinks } from './top_nav_links';
import { getOpenButtonRun } from './top_nav_links/top_nav_open/top_nav_open';
import { getSaveButtonRun } from './top_nav_links/top_nav_save/top_nav_save';
import { SavedExplore } from '../../saved_explore';
import {
  setDateRange,
  setFoldBuilderAfterRun,
  setHasUserInitiatedQuery,
  setOverallQueryStatus,
} from '../../application/utils/state_management/slices/query_editor/query_editor_slice';
import { clearResults } from '../../application/utils/state_management/slices';
import { useClearEditors, useEditorRef } from '../../application/hooks';
import { runEditorQuery } from '../../application/utils/run_editor_query';
import { abortAllActiveQueries } from '../../application/utils/state_management/actions/query_actions';
import { abortAllStreamingQueries } from '../../application/utils/streaming/streaming_abort_registry';
import { QueryExecutionButton } from './query_execution_button';
import { Query, TimeRange } from '../../../../data/common';
import { QueryExecutionStatus } from '../../application/utils/state_management/types';

export interface TopNavProps {
  savedExplore?: SavedExplore;
  setHeaderActionMenu?: AppMountParameters['setHeaderActionMenu'];
}

export const TopNav = ({ setHeaderActionMenu = () => {}, savedExplore }: TopNavProps) => {
  const { services } = useOpenSearchDashboards<ExploreServices>();
  const clearEditors = useClearEditors();
  const editorRef = useEditorRef();
  const { keyboardShortcut } = services;

  const flavorId = useFlavorId();
  const {
    data: {
      query: { filterManager, queryString, timefilter },
    },
    navigation: {
      ui: { TopNavMenu },
    },
    data,
  } = services;

  const activeTabId = useNewStateSelector(selectActiveTabId);
  const tabState = useNewStateSelector(selectTabState);
  const queryStatus = useNewStateSelector(selectQueryStatus);

  const tabDefinition = services.tabRegistry?.getTab?.(activeTabId);

  const [searchContext, setSearchContext] = useState<ExecutionContextSearch>({
    query: queryString.getQuery(),
    filters: filterManager.getFilters(),
    timeRange: timefilter.timefilter.getTime(),
  });

  const { dataset } = useDatasetContext();
  const [screenTitle, setScreenTitle] = useState<string>('');

  useEffect(() => {
    const subscription = data.query.state$.subscribe(({ state }) => {
      setSearchContext({
        query: state.query,
        timeRange: state.time,
        filters: state.filters,
      });
    });

    return () => {
      subscription.unsubscribe();
    };
  }, [data.query.state$]);

  // Use the shared osdUrlStateStorage instance from services to avoid
  // multiple instances competing to update the same URL, which causes
  // lost updates (e.g., _q and _a being overwritten when _g is synced).
  const { startSyncingQueryStateWithUrl } = useSyncQueryStateWithUrl(
    data.query,
    services.osdUrlStateStorage!
  );

  const dispatch = useDispatch();

  // The editor's text for Save to compare with the query that last ran (undefined when unmounted).
  const getEditorText = useCallback(() => editorRef.current?.getValue(), [editorRef]);

  const topNavLinks = useMemo(() => {
    return getTopNavLinks(
      services,
      startSyncingQueryStateWithUrl,
      searchContext,
      {
        dataset,
        tabState,
        flavorId,
        tabDefinition,
        activeTabId,
        getEditorText,
      },
      clearEditors,
      savedExplore
    );
  }, [
    getEditorText,
    savedExplore,
    dataset,
    searchContext,
    tabState,
    services,
    startSyncingQueryStateWithUrl,
    flavorId,
    tabDefinition,
    clearEditors,
    activeTabId,
  ]);

  useEffect(() => {
    // capitalize first letter
    const flavorPrefix = flavorId ? `${flavorId[0].toUpperCase()}${flavorId.slice(1)}` : '';

    setScreenTitle(flavorPrefix + (savedExplore?.title ? `: ${savedExplore?.title}` : ''));
  }, [flavorId, savedExplore?.title]);

  const showDatePicker = useMemo(() => {
    return dataset?.isTimeBased() ?? false;
  }, [dataset]);

  // Custom onChange handler to track date range changes in Redux (mirrors SearchBar behavior)
  const handleQueryChange = useCallback(
    (queryAndDateRange: { dateRange: any; query?: Query }) => {
      if (queryAndDateRange.dateRange) {
        dispatch(setDateRange(queryAndDateRange.dateRange));
      }
    },
    [dispatch]
  );

  const handleQuerySubmit = useCallback(
    (payload?: { dateRange?: TimeRange; query?: Query }) => {
      if (payload?.dateRange) {
        dispatch(setDateRange(payload.dateRange));
      }

      // Runs the editor's text and refreshes the analyze panel if it is open.
      // Everything that comes through here is a run the person asked for (Run, Refresh, Update,
      // Cmd/Ctrl+Enter, or a range picked from the date picker, which the search bar submits the
      // same way), so the builder folds when it finishes. The page's own queries (auto-refresh,
      // a dataset change) do not come through here.
      runEditorQuery(dispatch, services, editorRef, { foldBuilder: true });
    },
    [dispatch, services, editorRef]
  );

  const handleQueryCancel = useCallback(() => {
    abortAllActiveQueries();
    // Streaming runs are held in their own registry, not activeQueryAbortControllers.
    const stoppedStreaming = abortAllStreamingQueries();
    cancelPPLAnalyze();
    dispatch(setHasUserInitiatedQuery(false));
    dispatch(setFoldBuilderAfterRun(false));

    // A stopped streaming query keeps the rows it already rendered, and each run publishes its own
    // terminal status with how far it got, so clearing results or resetting the status here would
    // discard both.
    if (stoppedStreaming) return;

    // Clear all cached results to ensure refresh works properly after cancel
    dispatch(clearResults());
    // Reset overall query status to UNINITIALIZED to stop spinner immediately
    dispatch(
      setOverallQueryStatus({
        status: QueryExecutionStatus.UNINITIALIZED,
        startTime: undefined,
        elapsedMs: undefined,
        error: undefined,
      })
    );
  }, [dispatch]);

  const handleOpenShortcut = useCallback(() => {
    const openButtonRun = getOpenButtonRun(services);
    openButtonRun({} as HTMLElement);
  }, [services]);

  // The side-nav "Browse saved searches" popover action navigates here with a
  // `_openSaved=true` hash marker (it can't open the flyout itself — popover
  // actions only get navigateToApp, not `overlays`). useOpenOnUrlMarker reads
  // the marker on mount + window `hashchange` and opens the flyout once per
  // marker arrival (edge-triggered), then strips it.
  //
  // We intentionally do NOT key on the react-router location here. The app
  // re-serializes the hash via silent `history.replace` on ordinary actions
  // (e.g. running a query), which would otherwise re-trigger the check and
  // reopen the flyout if a stale marker momentarily reappeared. Same-app
  // re-clicks of the popover action are still handled: core dispatches a
  // synthetic window `hashchange` for same-app popover navigations.
  useOpenOnUrlMarker('_openSaved', handleOpenShortcut);

  const handleSaveShortcut = useCallback(() => {
    if (savedExplore) {
      const saveButtonRun = getSaveButtonRun(
        services,
        startSyncingQueryStateWithUrl,
        searchContext,
        {
          dataset,
          tabState,
          flavorId,
          tabDefinition,
          activeTabId,
          getEditorText,
        },
        savedExplore
      );
      saveButtonRun({} as HTMLElement);
    }
  }, [
    getEditorText,
    services,
    startSyncingQueryStateWithUrl,
    searchContext,
    dataset,
    tabState,
    flavorId,
    tabDefinition,
    activeTabId,
    savedExplore,
  ]);

  keyboardShortcut?.useKeyboardShortcut({
    id: 'saved_search',
    pluginId: 'explore',
    name: i18n.translate('explore.topNav.savedSearchShortcut', {
      defaultMessage: 'Saved search',
    }),
    category: i18n.translate('explore.topNav.searchCategory', {
      defaultMessage: 'Search',
    }),
    keys: 'shift+o',
    execute: handleOpenShortcut,
  });

  keyboardShortcut?.useKeyboardShortcut({
    id: 'save_search',
    pluginId: 'explore',
    name: i18n.translate('explore.topNav.saveSearchShortcut', {
      defaultMessage: 'Save discover search',
    }),
    category: i18n.translate('explore.topNav.editingCategory', {
      defaultMessage: 'Data actions',
    }),
    keys: 'cmd+s',
    execute: handleSaveShortcut,
  });

  keyboardShortcut?.useKeyboardShortcut({
    id: 'refresh_query',
    pluginId: 'explore',
    name: i18n.translate('explore.topNav.refreshResultsShortcut', {
      defaultMessage: 'Refresh results',
    }),
    category: i18n.translate('explore.topNav.searchCategory', {
      defaultMessage: 'Search',
    }),
    keys: 'r',
    execute: () => handleQuerySubmit(),
  });

  const handleCustomButtonClick = useCallback(() => {
    handleQuerySubmit();
  }, [handleQuerySubmit]);

  const customSubmitButton = useMemo(() => {
    return <QueryExecutionButton onClick={handleCustomButtonClick} onCancel={handleQueryCancel} />;
  }, [handleCustomButtonClick, handleQueryCancel]);

  // When chrome is hidden (e.g. `?embed=true`) the header portal isn't
  // rendered, so render the search bar + date picker inline instead.
  const isEmbedded = !useObservable(services.chrome.getIsVisible$(), true);

  // A new (unsaved) search sets its own crumb, the flavor's name ("Logs"), so the trail reads
  // "Workspace / Logs" rather than the chrome's fallback app title ("Overview"). A saved search's
  // crumbs are set when it loads (`usePageInitialization`).
  const newSearchCrumb = flavorId ? `${flavorId[0].toUpperCase()}${flavorId.slice(1)}` : '';
  useEffect(() => {
    if (savedExplore?.id || !newSearchCrumb) return;
    services.chrome.setBreadcrumbs([{ text: newSearchCrumb }]);
  }, [savedExplore?.id, newSearchCrumb, services.chrome]);

  const datePickerMode = isEmbedded
    ? TopNavMenuItemRenderType.IN_PLACE
    : showDatePicker && TopNavMenuItemRenderType.IN_PORTAL;

  return (
    <TopNavMenu
      appName={PLUGIN_ID}
      config={isEmbedded ? [] : topNavLinks}
      data={data}
      showSearchBar={TopNavMenuItemRenderType.IN_PLACE}
      showDatePicker={datePickerMode}
      showSaveQuery={false}
      useDefaultBehaviors={false}
      disableTimeRangeTool={true}
      setMenuMountPoint={isEmbedded ? undefined : setHeaderActionMenu}
      indexPatterns={dataset ? [dataset] : undefined}
      savedQueryId={undefined}
      onSavedQueryIdChange={() => {}}
      onQuerySubmit={handleQuerySubmit}
      onQueryChange={handleQueryChange}
      customSubmitButton={customSubmitButton}
      groupActions={true}
      groupedActionsBeforeDatePicker={true}
      screenTitle={screenTitle}
      queryStatus={queryStatus}
      showQueryBar={true}
      showQueryInput={false}
      showFilterBar={false}
    />
  );
};
