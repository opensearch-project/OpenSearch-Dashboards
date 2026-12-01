/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { i18n } from '@osd/i18n';
import './tabs.scss';
import { useCallback, useMemo } from 'react';
import { EuiCallOut, EuiFlexGroup, EuiFlexItem, EuiTab, EuiTabs } from '@elastic/eui';
import { useDispatch, useSelector } from 'react-redux';
import { setActiveTab } from '../../application/utils/state_management/slices';
import { clearQueryStatusMapByKey } from '../../application/utils/state_management/slices';
import {
  defaultPrepareQueryString,
  executeTabQuery,
  shouldSkipQueryExecution,
} from '../../application/utils/state_management/actions/query_actions';
import { selectActiveTab } from '../../application/utils/state_management/selectors';
import { useOpenSearchDashboards } from '../../../../opensearch_dashboards_react/public';
import { ExploreServices } from '../../types';
import { RootState } from '../../application/utils/state_management/store';
import { useFlavorId } from '../../helpers/use_flavor_id';
import { ErrorGuard } from './error_guard/error_guard';
import {
  EXPLORE_LOGS_TAB_ID,
  EXPLORE_PATTERNS_TAB_ID,
  EXPLORE_FIELD_STATS_TAB_ID,
  EXPLORE_METRICS_EXPLORE_TAB_ID,
  EXPLORE_STATISTICS_TAB_ID,
  ExploreFlavor,
} from '../../../common';
import { DEFAULT_DATA } from '../../../../data/common';
import { datasetRequiresExplicitRun } from '../../application/utils/requires_explicit_run';
import { useEditorRef } from '../../application/hooks';
import { onEditorRunActionCreator } from '../../application/utils/state_management/actions/query_editor/on_editor_run/on_editor_run';
import { DiscoverUninitialized } from '../../application/legacy/discover/application/components/uninitialized/uninitialized';
import { DiscoverNoResults } from '../../application/legacy/discover/application/components/no_results/no_results';
import { LoadingSpinner } from '../../application/legacy/discover/application/components/loading_spinner/loading_spinner';
import { QueryExecutionStatus } from '../../application/utils/state_management/types';
import { useIsNonTimeSeries } from '../../helpers/use_displayed_columns';
import { useDatasetContext } from '../../application/context';
import { useMetricsPageMode } from '../../application/pages/metrics/metrics_page_mode_context';
import {
  TransformationService,
  registerAllTransformations,
  UrlTransformationState,
} from '../../components/data_transformations';

export const EXPLORE_ACTION_BAR_SLOT_ID = 'explore-action-bar-slot';

export const ExploreTabs = () => {
  const dispatch = useDispatch();
  const { services } = useOpenSearchDashboards<ExploreServices>();
  const flavorId = useFlavorId();
  const registryTabs = services.tabRegistry.getAllTabs();
  const results = useSelector((state: RootState) => state.results);
  const query = useSelector((state: RootState) => state.query);
  const activeTabId = useSelector(selectActiveTab);
  const { dataset } = useDatasetContext();
  const metricsPageMode = useMetricsPageMode();
  const editorRef = useEditorRef();
  // Non-time-series mode: the dataset has no time field, or the query's source lacks the
  // dataset's time field (e.g. a lookup). Drives the tab-set mode swap below.
  const isNonTimeSeries = useIsNonTimeSeries();
  // Results kept from the previous selection (see the dataset change middleware).
  const isSelectionStale = useSelector((state: RootState) => !!state.queryEditor.isSelectionStale);
  const status = useSelector((state: RootState) => {
    return state.queryEditor.overallQueryStatus.status || QueryExecutionStatus.UNINITIALIZED;
  });
  const queryStatusMap = useSelector((state: RootState) => state.queryEditor.queryStatusMap);

  const onTabClick = useCallback(
    (tabId: string) => {
      dispatch(setActiveTab(tabId));

      if (shouldSkipQueryExecution(query)) return;

      const activeTab = services.tabRegistry.getTab(tabId);
      const prepareQuery = activeTab?.prepareQuery || defaultPrepareQueryString;
      const newTabCacheKey = prepareQuery(query);
      // An empty key means the tab cannot build a query yet.
      if (!newTabCacheKey) return;

      const needsExecution =
        !results[newTabCacheKey] &&
        queryStatusMap[newTabCacheKey]?.status !== QueryExecutionStatus.LOADING;

      if (needsExecution) {
        dispatch(clearQueryStatusMapByKey(newTabCacheKey));
        dispatch(
          // @ts-expect-error TS2345 TODO(ts-error): fixme
          executeTabQuery({
            services,
            cacheKey: newTabCacheKey,
            queryString: newTabCacheKey,
          })
        );
      }
    },
    [query, results, queryStatusMap, dispatch, services]
  );

  const filteredTabs = useMemo(() => {
    if (flavorId == null) return [];
    const tabs = registryTabs.filter((registryTab) => {
      const registeredFlavor = registryTab.flavor.includes(flavorId);
      const isPatternsTab = registryTab.id === EXPLORE_PATTERNS_TAB_ID;
      const isFieldStatsTab = registryTab.id === EXPLORE_FIELD_STATS_TAB_ID;
      const isMetricsExploreTab = registryTab.id === EXPLORE_METRICS_EXPLORE_TAB_ID;
      const isDefaultDataset =
        query?.dataset &&
        (query.dataset.type === DEFAULT_DATA.SET_TYPES.INDEX_PATTERN ||
          query.dataset.type === DEFAULT_DATA.SET_TYPES.INDEX);
      if (isMetricsExploreTab && metricsPageMode === 'query') {
        return false;
      }

      // A tab renders only for the languages it declares. Tabs declaring none
      // are language-agnostic, matching the language toggle's own
      // `supportedLanguages?.length` guard.
      const supportsActiveLanguage =
        !query?.language ||
        !registryTab.supportedLanguages?.length ||
        registryTab.supportedLanguages.includes(query.language);
      if (!supportsActiveLanguage) {
        return false;
      }

      if (isPatternsTab || isFieldStatsTab) {
        return registeredFlavor && isDefaultDataset;
      }
      return registeredFlavor;
    });

    if (!isNonTimeSeries) return tabs;

    // Non-time-series mode: when the results have no usable time field (a dataset without one, or
    // a source such as a lookup lacking the dataset's time field), drop the tabs built around a
    // timestamp: Logs (time column, histogram, time-sorted documents) and Patterns. Visualization
    // and the rest render from the result schema, so they stay. The Statistics surface (a
    // schema-driven table) takes over as the results table and is relabeled "Query Results" only
    // in this mode.
    const nonTimeSeriesTabs = tabs
      .filter((tab) => tab.id !== EXPLORE_LOGS_TAB_ID && tab.id !== EXPLORE_PATTERNS_TAB_ID)
      .map((tab) =>
        tab.id === EXPLORE_STATISTICS_TAB_ID
          ? {
              ...tab,
              label: i18n.translate('explore.queryResultsTab.label', {
                defaultMessage: 'Query Results',
              }),
            }
          : tab
      );
    // Never leave the tab bar empty: fall back to the normal list.
    return nonTimeSeriesTabs.length > 0 ? nonTimeSeriesTabs : tabs;
  }, [flavorId, registryTabs, query, metricsPageMode, isNonTimeSeries]);

  const activeRegistryTab = useMemo(() => {
    return filteredTabs.find((tab) => tab.id === activeTabId) || filteredTabs[0];
  }, [filteredTabs, activeTabId]);

  if (flavorId == null || !activeRegistryTab) {
    return null;
  }

  const isActiveTabQueryLoading = () => {
    let cacheKey: string;
    try {
      cacheKey = (activeRegistryTab.prepareQuery || defaultPrepareQueryString)(query);
    } catch {
      return false;
    }
    const tabStatus = cacheKey ? queryStatusMap[cacheKey] : undefined;
    if (tabStatus?.status !== QueryExecutionStatus.LOADING) return false;
    if (!results[cacheKey]) return true;
    // A streamed aggregation publishes snapshots before its first row; until one arrives the tab
    // would render its empty state. The Logs tab draws its own state for a stream with no rows.
    const { streaming } = tabStatus;
    return (
      activeRegistryTab.id !== EXPLORE_LOGS_TAB_ID &&
      Boolean(streaming?.isPolling) &&
      !streaming?.rowsFetched
    );
  };

  const renderTabPanel = () => {
    const isMetricsExploreTab = activeRegistryTab.id === EXPLORE_METRICS_EXPLORE_TAB_ID;

    if (status === QueryExecutionStatus.UNINITIALIZED && !isMetricsExploreTab) {
      // Only the Logs page gets the explicit-run copy; Metrics keeps today's copy.
      const requiresExplicitRun =
        flavorId === ExploreFlavor.Logs &&
        datasetRequiresExplicitRun(services?.data?.query?.queryString, query?.dataset);
      return (
        <DiscoverUninitialized
          requiresExplicitRun={requiresExplicitRun}
          onRefresh={() => {
            if (services && requiresExplicitRun) {
              // As TopNav's Update: run what is typed in the editor, where an explicit-run
              // dataset's query is only staged.
              const editorText =
                editorRef.current?.getValue() ??
                String(services.data.query.queryString.getQuery().query || '');
              // @ts-expect-error TS2345 TODO(ts-error): fixme
              dispatch(onEditorRunActionCreator(services, editorText));
            } else if (services) {
              dispatch(
                // @ts-expect-error TS2345 TODO(ts-error): fixme
                executeTabQuery({
                  services,
                  cacheKey: defaultPrepareQueryString(query),
                  queryString: defaultPrepareQueryString(query),
                })
              );
            }
          }}
        />
      );
    }

    // Each tab runs its own query, which can still be loading after the overall status has
    // settled. Until it returns, the tab has nothing to show, so it would render as empty.
    if (!isMetricsExploreTab && isActiveTabQueryLoading()) {
      return <LoadingSpinner />;
    }

    if (status === QueryExecutionStatus.NO_RESULTS && !isMetricsExploreTab) {
      return (
        <DiscoverNoResults
          queryString={services?.data?.query?.queryString}
          query={services?.data?.query?.queryString?.getQuery()}
          savedQuery={services?.data?.query?.savedQueries}
          timeFieldName={dataset?.timeFieldName}
        />
      );
    }

    return (
      <>
        {isSelectionStale && (
          <EuiCallOut
            size="s"
            iconType="clock"
            className="exploreTabs__staleSelectionCallout"
            data-test-subj="exploreStaleSelectionCallout"
            title={i18n.translate('explore.tabs.staleSelectionCallout', {
              defaultMessage:
                'Results are from the previous selection. Run the query to update them.',
            })}
          />
        )}
        <ErrorGuard registryTab={activeRegistryTab}>
          <activeRegistryTab.component />
        </ErrorGuard>
      </>
    );
  };

  return (
    <div className="exploreTabs" data-test-subj="exploreTabs">
      <EuiFlexGroup
        className="exploreTabs__header"
        alignItems="center"
        gutterSize="none"
        responsive={false}
      >
        <EuiFlexItem grow={false}>
          <EuiTabs size="s" className="exploreTabs__tabs">
            {filteredTabs.map((tab) => (
              <EuiTab
                key={tab.id}
                isSelected={tab.id === activeRegistryTab.id}
                onClick={() => onTabClick(tab.id)}
                id={tab.id}
                data-test-subj={`exploreTab-${tab.id}`}
              >
                {tab.label}
              </EuiTab>
            ))}
          </EuiTabs>
        </EuiFlexItem>
      </EuiFlexGroup>
      {/* The results summary and table actions get their own row beneath the tab strip so they
          read as controls for the table below rather than as part of the tab navigation. */}
      <div id={EXPLORE_ACTION_BAR_SLOT_ID} className="exploreTabs__actionBar" />
      <div role="tabpanel" className="exploreTabs__tabPanel">
        {renderTabPanel()}
      </div>
    </div>
  );
};
