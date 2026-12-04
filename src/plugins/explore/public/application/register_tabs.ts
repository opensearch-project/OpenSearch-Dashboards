/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { i18n } from '@osd/i18n';
import { LogsTab } from '../components/tabs/logs_tab';
import { MetricsTab } from '../components/tabs/metrics_tab';
import { MetricsExploreTab } from './pages/metrics/explore';
import { MetricsVisTab } from '../components/tabs/metrics_vis_tab';
import { FieldStatsTab } from '../components/tabs/field_stats_tab';
import { TabDefinition, TabRegistryService } from '../services/tab_registry/tab_registry_service';
import { ExploreServices } from '../types';
import {
  ExploreFlavor,
  EXPLORE_LOGS_TAB_ID,
  EXPLORE_VISUALIZATION_TAB_ID,
  EXPLORE_PATTERNS_TAB_ID,
  EXPLORE_FIELD_STATS_TAB_ID,
  EXPLORE_METRICS_EXPLORE_TAB_ID,
  EXPLORE_METRICS_TABLE_TAB_ID,
  ENABLE_EXPERIMENTAL_SETTING,
  EXPLORE_STATISTICS_TAB_ID,
} from '../../common';
import { VisTab } from '../components/tabs/vis_tab';
import { prepareQueryForLanguage } from './utils/languages';
import {
  brainPatternQuery,
  findDefaultPatternsField,
  regexPatternQuery,
  sqlPatternQuery,
} from '../components/patterns_table/utils/utils';
import { setUsingRegexPatterns } from './utils/state_management/slices/tab/tab_slice';
import { executeTabQuery } from './utils/state_management/actions/query_actions';
import { setIndividualQueryStatus } from './utils/state_management/slices/query_editor/query_editor_slice';
import { QueryExecutionStatus } from './utils/state_management/types';
import { PatternsTab } from '../components/tabs/patterns_tab';
import { BRAIN_QUERY_OLD_ENGINE_ERROR_PREFIX } from '../components/patterns_table/utils/constants';
import { StatisticsTab } from '../components/tabs/statistics_tab';
import { getSourceTypeRegistry } from '../services/source_type_registry';

/**
 * Registers built-in tabs with the tab registry
 */
export const registerBuiltInTabs = (
  tabRegistry: TabRegistryService,
  services: ExploreServices,
  registryFlavor: ExploreFlavor
) => {
  const isExperimentalEnabled = services.uiSettings.get(ENABLE_EXPERIMENTAL_SETTING, false);

  if (registryFlavor === ExploreFlavor.Metrics) {
    tabRegistry.registerTab({
      id: EXPLORE_METRICS_EXPLORE_TAB_ID,
      label: i18n.translate('explore.metricsTab.exploreLabel', {
        defaultMessage: 'Explore',
      }),
      flavor: [ExploreFlavor.Metrics],
      order: 5,
      supportedLanguages: ['PROMQL'],
      component: MetricsExploreTab,
    });

    tabRegistry.registerTab({
      id: EXPLORE_METRICS_TABLE_TAB_ID,
      label: i18n.translate('explore.metricsTab.tableLabel', {
        defaultMessage: 'Table',
      }),
      flavor: [ExploreFlavor.Metrics],
      order: 10,
      supportedLanguages: ['PROMQL'],
      component: MetricsTab,
    });
  } else {
    // Register Logs Tab
    const logsTabDefinition: TabDefinition = {
      id: EXPLORE_LOGS_TAB_ID,
      label:
        registryFlavor === ExploreFlavor.Traces
          ? i18n.translate('explore.logsTab.spansLabel', {
              defaultMessage: 'Spans',
            })
          : i18n.translate('explore.logsTab.logsLabel', {
              defaultMessage: 'Logs',
            }),
      flavor: [ExploreFlavor.Logs, ExploreFlavor.Traces],
      order: 10,
      // SQL is only supported for Logs flavor, not Traces
      supportedLanguages: registryFlavor === ExploreFlavor.Logs ? ['PPL', 'SQL'] : ['PPL'],
      component: LogsTab,
    };
    tabRegistry.registerTab(logsTabDefinition);
  }

  // Register Patterns Tab
  if (isExperimentalEnabled) {
    tabRegistry.registerTab({
      id: EXPLORE_PATTERNS_TAB_ID,
      label: i18n.translate('explore.patternsTab.label', {
        defaultMessage: 'Patterns',
      }),
      flavor: [ExploreFlavor.Logs],
      order: 15,
      supportedLanguages: ['PPL', 'SQL'],

      prepareQuery: (query) => {
        const state = services.store.getState();

        // Get the selected patterns field from the Redux state
        let patternsField = state.tab.patterns.patternsField;

        const preparedQuery = prepareQueryForLanguage(query);
        if (!patternsField) {
          try {
            patternsField = findDefaultPatternsField(services);
          } catch {
            // The field comes from the logs tab's in-memory results, so this is the
            // normal state after every reload until the logs query has run once.
            // Returning the user's own query would make `Tabs.onTabClick` run a plain
            // search under the patterns cache key and render it through the patterns
            // column mapping. Return no query instead.
            return '';
          }
        }

        // SQL only supports the simple/regex method (REPLACE-based); the PPL
        // `patterns` command and its brain method are not available in SQL.
        if (query.language === 'SQL') {
          return sqlPatternQuery(preparedQuery.query, patternsField);
        }

        if (state.tab.patterns.usingRegexPatterns)
          return regexPatternQuery(preparedQuery.query, patternsField);

        return brainPatternQuery(preparedQuery.query, patternsField);
      },

      handleQueryError: (error, cacheKey) => {
        const state = services.store.getState();

        /**
         * The BRAIN fallback below is PPL-only: it retries with `regexPatternQuery`,
         * which emits PPL pipe syntax. SQL has no brain method and never produces
         * this error, but the handler is language-agnostic -- so a SQL 400 whose
         * details happened to match the prefix would dispatch a PPL query against
         * the SQL endpoint under a cache key the tab never reads, leaving it stuck
         * on a stale status. Bail out early for SQL and let the normal error show.
         */
        if (state.query.language === 'SQL') {
          return false;
        }

        /**
         * The below conditional is checking for the error returned when attempting to use a BRAIN
         * query on an older version of the querying engine. If this error appears, an attempt is made
         * to switch over to a patterns query which works on older versions of the querying engine.
         * A redux state is set to inform the UI that this older query is being utilized
         * Finally, the query is retriggered.
         * The return value being true will prevent the standard error from dispatching, keeping the page clear
         */
        if (
          error &&
          error.status &&
          error.status === 400 &&
          error.error.details &&
          error.error.details.startsWith(BRAIN_QUERY_OLD_ENGINE_ERROR_PREFIX)
        ) {
          // can check further details of err if needed
          let patternsField = state.tab.patterns.patternsField;
          if (!patternsField) {
            patternsField = findDefaultPatternsField(services);
          }
          const query = state.query;
          const preparedQuery = prepareQueryForLanguage(query);
          services.store.dispatch(setUsingRegexPatterns(true));
          services.store.dispatch(
            executeTabQuery({
              services,
              cacheKey: regexPatternQuery(preparedQuery.query, patternsField),
              queryString: query.query,
            })
          );

          // set the old cacheKey to uninitialized to finalize loading, our new tab query has new cacheKey
          services.store.dispatch(
            setIndividualQueryStatus({
              cacheKey,
              status: {
                status: QueryExecutionStatus.UNINITIALIZED,
                startTime: undefined,
                elapsedMs: undefined,
                error: undefined,
              },
            })
          );

          return true;
        }

        return false;
      },

      component: PatternsTab,
    });
  }

  // Register Visualizations Tab
  tabRegistry.registerTab({
    id: EXPLORE_VISUALIZATION_TAB_ID,
    label: i18n.translate('explore.visualizationTab.label', {
      defaultMessage: 'Visualization',
    }),
    flavor: [ExploreFlavor.Logs, ExploreFlavor.Metrics, ExploreFlavor.Traces],
    order: 20,
    // SQL only for Logs, PROMQL for Metrics, PPL only for Traces
    supportedLanguages:
      registryFlavor === ExploreFlavor.Metrics
        ? ['PPL', 'PROMQL']
        : registryFlavor === ExploreFlavor.Logs
          ? ['PPL', 'SQL']
          : ['PPL'],

    // Prepare query based on language
    prepareQuery: (query) => {
      const preparedQuery = prepareQueryForLanguage(query);
      return preparedQuery.query;
    },

    component: registryFlavor === ExploreFlavor.Metrics ? MetricsVisTab : VisTab,
  });

  tabRegistry.registerTab({
    id: EXPLORE_STATISTICS_TAB_ID,
    label: i18n.translate('explore.statistics.label', {
      defaultMessage: 'Statistics',
    }),
    // Traces too: a stats query (e.g. from the query builder) routes here, not to the Spans tab.
    flavor: [ExploreFlavor.Logs, ExploreFlavor.Traces],
    order: 17,
    supportedLanguages: registryFlavor === ExploreFlavor.Logs ? ['PPL', 'SQL'] : ['PPL'],

    // Prepare query based on language
    prepareQuery: (query) => {
      const preparedQuery = prepareQueryForLanguage(query);
      return preparedQuery.query;
    },

    component: StatisticsTab,
  });

  // Register Field Stats Tab
  if (isExperimentalEnabled) {
    tabRegistry.registerTab({
      id: EXPLORE_FIELD_STATS_TAB_ID,
      label: i18n.translate('explore.fieldStatsTab.label', {
        defaultMessage: 'Fields',
      }),
      flavor: [ExploreFlavor.Logs],
      order: 25,
      supportedLanguages: ['PPL'],
      component: FieldStatsTab,
    });
  }
};

/**
 * Adds the languages registered source types list in `languageSettings` to the tabs they asked
 * for. A language no tab lists is filtered out of the tab bar entirely, which leaves
 * the results area blank.
 */
export const addRegisteredLanguagesToTabs = (
  tabRegistry: TabRegistryService,
  flavor: ExploreFlavor
) => {
  const sourceTypeRegistry = getSourceTypeRegistry();
  tabRegistry.getAllTabs().forEach((tab) => {
    const added = sourceTypeRegistry
      .getLanguagesForTab(tab.id, flavor)
      .filter((languageId) => !tab.supportedLanguages.includes(languageId));
    if (added.length) {
      tabRegistry.registerTab({
        ...tab,
        supportedLanguages: [...tab.supportedLanguages, ...added],
      });
    }
  });
};

/**
 * Register tabs in the application
 * This is the main entry point for tab registration
 */
export const registerTabs = (services: ExploreServices, flavor: ExploreFlavor) => {
  // Register built-in tabs
  registerBuiltInTabs(services.tabRegistry, services, flavor);
  addRegisteredLanguagesToTabs(services.tabRegistry, flavor);

  // Register plugin-provided tabs
  // This would be called by plugins that want to add tabs
  const pluginTabs = (services as any).plugins?.explore?.getTabs?.() || [];

  pluginTabs.forEach(
    (tabDefinition: import('../services/tab_registry/tab_registry_service').TabDefinition) => {
      services.tabRegistry.registerTab(tabDefinition);
    }
  );
};
