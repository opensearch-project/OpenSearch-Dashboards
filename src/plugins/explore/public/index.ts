/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { PluginInitializerContext } from 'opensearch-dashboards/public';
import './index.scss';

import { ExplorePlugin } from './plugin';

export { SavedExplore, SavedExploreLoader, createSavedExploreLoader } from './saved_explore';

// PPL query utilities for use by other plugins
export { addPPLSourceClause } from './application/utils/languages/ppl/get_query_string_with_source';
export { runPPLAnalyzeWithSource } from './application/utils/languages/ppl/run_ppl_analyze_with_source/run_ppl_analyze_with_source';
export type { QueryWithQueryAsString } from './application/utils/languages/types';

export function plugin(initializerContext: PluginInitializerContext) {
  return new ExplorePlugin(initializerContext);
}

export { ExplorePluginSetup, ExplorePluginStart, ExploreServices } from './types';

// Extension points for external data sources
export type {
  SourceTypeDatasetSelectorProps,
  SourceTypeDefinition,
  SourceTypeDependencies,
  SourceTypeEmptyStateLocation,
  SourceTypeEmptyStateProps,
  SourceTypeHistogramColumns,
  SourceTypeHistogramConfig,
  SourceTypeLanguageGuide,
  SourceTypeLanguageSettings,
  SourceTypeLogsDrilldown,
  SourceTypeLogsDrilldownEmptyStateProps,
  SourceTypeLogsDrilldownItem,
  SourceTypeLogsDrilldownItemUnavailable,
  SourceTypeLogsDrilldownItemPage,
  SourceTypeLogsDrilldownQueryArgs,
  SourceTypeLogsDrilldownScope,
  SourceTypeLogsDrilldownScopeSelectorProps,
  SourceTypeMetricsResourceClient,
  SourceTypeMetricsTimeRange,
  SourceTypeQueryEditorProps,
  SourceTypeQueryStatus,
  SourceTypeRegistrySetup,
  SourceTypeSampleQuery,
  SourceTypeVisualBuilder,
  VisualBuilderAggregation,
  VisualBuilderAggregationFunction,
  VisualBuilderField,
  VisualBuilderFieldTypeResolver,
  VisualBuilderFilter,
  VisualBuilderFilterOperator,
  VisualBuilderFunctionCall,
  VisualBuilderFunctionCategory,
  VisualBuilderGroupBy,
  VisualBuilderParseResult,
  VisualBuilderSort,
  VisualBuilderState,
  VisualBuilderTimeBucket,
} from './services/source_type_registry';
export {
  ExploreFlavor,
  EXPLORE_LOGS_TAB_ID,
  EXPLORE_STATISTICS_TAB_ID,
  EXPLORE_VISUALIZATION_TAB_ID,
  EXPLORE_METRICS_EXPLORE_TAB_ID,
  EXPLORE_METRICS_TABLE_TAB_ID,
} from '../common';

// Export trace auto-detection utilities for use by other plugins
export {
  detectTraceData,
  detectTraceDataAcrossDataSources,
  collectTraceDataSourceIds,
  DetectionResult,
} from './utils/auto_detect_trace_data';
export {
  getIndexPatternSignalTypes,
  IndexPatternSignalType,
} from './utils/get_index_pattern_signal_types';
export { createAutoDetectedDatasets, CreateDatasetsResult } from './utils/create_auto_datasets';

// Visualization system for use by other plugins
export { VisualizationBuilder } from './components/visualizations/visualization_builder';
export { toListTimePattern } from './components/data_table/list_time_format';
export {
  QueryWarningsCallout,
  PartialResultBadge,
  PartialResultIcon,
  hasPartialResult,
  resetDismissedQueryWarnings,
} from './components/data_table/query_warnings_callout';
export type { QueryWarning } from './application/utils/state_management/slices';
export { warningsOfResponse } from './application/pages/traces/trace_details/server/ppl_request_helpers';
export type { AxisColumnMappings } from './components/visualizations/types';

// Trace-to-logs correlation (correlations saved objects) and its log views, for Agent Traces
export { CorrelationService } from './application/pages/traces/trace_details/public/logs/correlation_service';
export { TraceLogsTab } from './application/pages/traces/trace_details/public/logs/trace_logs_tab';
export { SpanLogsTab } from './application/pages/traces/trace_details/public/logs/span_logs_tab';
export { filterLogsBySpanId } from './application/pages/traces/trace_details/public/logs/url_builder';
export {
  fetchTraceLogsByTraceId,
  transformLogsResponseToHits,
} from './application/pages/traces/trace_details/server/ppl_request_logs';
export type { LogHit } from './application/pages/traces/trace_details/server/ppl_request_logs';

export {
  AnalyzeResultPane,
  QueryStatusFooter,
  getLanguageTitle,
  useAnalyzeQuery,
} from './components/analyze';
export type { AnalyzeQuery } from './components/analyze';
export { QueryRunStopButton } from './components/top_nav/query_execution_button/query_run_stop_button';
export { useBuilderPanelFit } from './components/container/resizable_query_container/use_builder_panel_fit';

// The visual query builder (Code / Builder toggle), and the profile pieces a plugin curates it with
export {
  PPLBuilder,
  ModeButtonGroup,
  useBuilderMode,
  useBuilderCollapse,
  usePromptModeToggle,
  HTTP_STATUS,
  ROOT_SPANS_TOGGLE,
  TRACES_PROFILE,
  errorRateMeasure,
  latencyMeasure,
  spanKindScopes,
  spanKindValues,
} from './application/pages/logs/ppl_builder';
export type {
  BuilderModeEditor,
  BuilderProfile,
  PPLBuilderState,
  ProfileFilterPreset,
  ProfileMeasure,
  ProfileScope,
  UseBuilderModeOptions,
} from './application/pages/logs/ppl_builder';
export { pplVisualBuilder } from './application/pages/logs/ppl_builder/visual_builder_language';
