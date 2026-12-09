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
import { useSyncQueryStateWithUrl } from '../../../../data/public';
import { useOpenSearchDashboards } from '../../../../opensearch_dashboards_react/public';
import { TopNavMenuItemRenderType } from '../../../../navigation/public';
import { PLUGIN_ID } from '../../../common';
import { AgentTracesServices } from '../../types';
import { useDatasetContext } from '../../application/context';
import { ExecutionContextSearch } from '../../../../expressions/common';
import {
  selectTabState,
  selectUIState,
  selectQueryStatus,
  selectIsQueryRunning,
  selectShouldShowCancelButton,
} from '../../application/utils/state_management/selectors';
import { useFlavorId } from '../../helpers/use_flavor_id';
import { getTopNavLinks } from './top_nav_links';
import { getOpenButtonRun } from './top_nav_links/top_nav_open/top_nav_open';
import { getSaveButtonRun } from './top_nav_links/top_nav_save/top_nav_save';
import { SavedAgentTraces } from '../../saved_agent_traces';
import {
  setDateRange,
  setFoldBuilderAfterRun,
  setHasUserInitiatedQuery,
  setOverallQueryStatus,
} from '../../application/utils/state_management/slices/query_editor/query_editor_slice';
import { clearResults } from '../../application/utils/state_management/slices';
import { useClearEditors, useEditorRef } from '../../application/hooks';
import { onEditorRunActionCreator } from '../../application/utils/state_management/actions/query_editor/on_editor_run/on_editor_run';
import { abortAllActiveQueries } from '../../application/utils/state_management/actions/query_actions';
import { QueryExecutionButton } from './query_execution_button';
import { runPPLAnalyzeWithSource } from '../../../../explore/public';
import { Query, TimeRange } from '../../../../data/common';
import { QueryExecutionStatus } from '../../application/utils/state_management/types';

export interface TopNavProps {
  savedAgentTraces?: SavedAgentTraces;
  setHeaderActionMenu?: AppMountParameters['setHeaderActionMenu'];
}

export const TopNav = ({ setHeaderActionMenu = () => {}, savedAgentTraces }: TopNavProps) => {
  const { services } = useOpenSearchDashboards<AgentTracesServices>();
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

  const uiState = useNewStateSelector(selectUIState);
  const tabState = useNewStateSelector(selectTabState);
  const queryStatus = useNewStateSelector(selectQueryStatus);
  const isQueryRunning = useNewStateSelector(selectIsQueryRunning);
  const shouldShowCancelButton = useNewStateSelector(selectShouldShowCancelButton);

  const tabDefinition = services.tabRegistry?.getTab?.(uiState.activeTabId);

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
        activeTabId: uiState.activeTabId,
      },
      clearEditors,
      savedAgentTraces
    );
  }, [
    savedAgentTraces,
    dataset,
    searchContext,
    tabState,
    services,
    startSyncingQueryStateWithUrl,
    flavorId,
    tabDefinition,
    clearEditors,
    uiState.activeTabId,
  ]);

  useEffect(() => {
    setScreenTitle(
      savedAgentTraces?.title ? `Agent Traces: ${savedAgentTraces.title}` : 'Agent Traces'
    );
  }, [savedAgentTraces?.title]);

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

      // In Builder mode the code editor is unmounted: the draft is in the query string manager.
      const editorText =
        editorRef.current?.getValue() ?? String(queryString.getQuery().query || '');
      // Everything that comes through here is a run the person asked for (Run, Refresh, Update,
      // Cmd/Ctrl+Enter, or a range picked from the date picker, which the search bar submits the
      // same way), so the builder folds when it finishes.
      // @ts-expect-error TS2345 TODO(ts-error): fixme
      dispatch(onEditorRunActionCreator(services, editorText, { foldBuilder: true }));

      // An open Inspect query pane describes what just ran, as it does on the Explore pages.
      runPPLAnalyzeWithSource({
        query: { ...queryString.getQuery(), query: editorText },
        http: services.http,
        timefilter: services.data.query.timefilter.timefilter,
        onlyIfOpen: true,
      });
    },
    [dispatch, services, editorRef, queryString]
  );

  const handleQueryCancel = useCallback(() => {
    abortAllActiveQueries();
    dispatch(setHasUserInitiatedQuery(false));
    dispatch(setFoldBuilderAfterRun(false));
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
  // `_openSaved=true` hash marker (popover actions only get navigateToApp, not
  // `overlays`). useOpenOnUrlMarker reads the marker on mount + window
  // `hashchange` and opens the flyout once per marker arrival (edge-triggered),
  // then strips it.
  //
  // We intentionally do NOT key on the react-router location: the app
  // re-serializes the hash via silent `history.replace` on ordinary actions
  // (e.g. running a query), which would otherwise reopen the flyout if a stale
  // marker reappeared. Same-app re-clicks still work because core dispatches a
  // synthetic window `hashchange` for same-app popover navigations.
  useOpenOnUrlMarker('_openSaved', handleOpenShortcut);

  const handleSaveShortcut = useCallback(() => {
    if (savedAgentTraces) {
      const saveButtonRun = getSaveButtonRun(
        services,
        startSyncingQueryStateWithUrl,
        searchContext,
        {
          dataset,
          tabState,
          flavorId,
          tabDefinition,
          activeTabId: uiState.activeTabId,
        },
        savedAgentTraces
      );
      saveButtonRun({} as HTMLElement);
    }
  }, [
    services,
    startSyncingQueryStateWithUrl,
    searchContext,
    dataset,
    tabState,
    flavorId,
    tabDefinition,
    uiState.activeTabId,
    savedAgentTraces,
  ]);

  keyboardShortcut?.useKeyboardShortcut({
    id: 'saved_search',
    pluginId: 'agentTraces',
    name: i18n.translate('agentTraces.topNav.savedSearchShortcut', {
      defaultMessage: 'Saved search',
    }),
    category: i18n.translate('agentTraces.topNav.searchCategory', {
      defaultMessage: 'Search',
    }),
    keys: 'shift+o',
    execute: handleOpenShortcut,
  });

  keyboardShortcut?.useKeyboardShortcut({
    id: 'save_search',
    pluginId: 'agentTraces',
    name: i18n.translate('agentTraces.topNav.saveSearchShortcut', {
      defaultMessage: 'Save discover search',
    }),
    category: i18n.translate('agentTraces.topNav.editingCategory', {
      defaultMessage: 'Data actions',
    }),
    keys: 'cmd+s',
    execute: handleSaveShortcut,
  });

  keyboardShortcut?.useKeyboardShortcut({
    id: 'refresh_query',
    pluginId: 'agentTraces',
    name: i18n.translate('agentTraces.topNav.refreshResultsShortcut', {
      defaultMessage: 'Refresh results',
    }),
    category: i18n.translate('agentTraces.topNav.searchCategory', {
      defaultMessage: 'Search',
    }),
    keys: 'r',
    execute: () => handleQuerySubmit(),
  });

  const handleCustomButtonClick = useCallback(() => {
    handleQuerySubmit();
  }, [handleQuerySubmit]);

  const customSubmitButton = useMemo(() => {
    return (
      <QueryExecutionButton
        onClick={handleCustomButtonClick}
        showCancelButton={shouldShowCancelButton}
        onCancel={handleQueryCancel}
        isQueryRunning={isQueryRunning}
      />
    );
  }, [handleCustomButtonClick, shouldShowCancelButton, handleQueryCancel, isQueryRunning]);

  // When chrome is hidden (e.g. `?embed=true`) the header portal isn't
  // rendered, so render the search bar + date picker inline instead.
  const isEmbedded = !useObservable(services.chrome.getIsVisible$(), true);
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
      showCancelButton={shouldShowCancelButton}
      onQueryCancel={handleQueryCancel}
      isQueryRunning={isQueryRunning}
    />
  );
};
