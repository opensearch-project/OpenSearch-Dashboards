/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

export * from './types';
export {
  isValidTimeField,
  pickTimeField,
  DEFAULT_TIME_FIELD_CANDIDATES,
  TRACE_TIME_FIELD_CANDIDATES,
} from './time_field_utils';
export {
  OTEL_V1_SPAN_INDEX_PATTERN,
  OTEL_V2_SPAN_INDEX_PATTERN,
  OTEL_SPAN_INDEX_PATTERNS,
  DEFAULT_TRACE_SPAN_INDEX_PATTERN,
  spanPatternMatchesMultipleTemplates,
  isMissingIndicesError,
} from './otel_span_patterns';
export { datasetTypeRequiresExplicitRun } from './requires_explicit_run';
export { getDatasetFeatureSupport, datasetFeatureCovers } from './dataset_features';
export type {
  BuiltInDatasetFeature,
  DatasetFeatureConfig,
  DatasetFeatureDeclaration,
  DatasetFeatureDisplay,
  DatasetFeatureId,
  DatasetFeatureSupport,
  DatasetUnsupportedFeature,
  ResolvedDatasetFeatureSupport,
} from './dataset_features';
export {
  splitPPLTopLevelCommands,
  getPPLFirstCommand,
  pplFirstCommandHasSource,
  pplQueryNamesItsOwnData,
  stripPPLLeadingPipeBeforeFirstCommand,
  quotePPLSourceIdentifiers,
  prependPPLDatasetSource,
  isPPLMultiDatasetQuery,
  getPPLTimeFilterTargets,
  insertPPLWhereCommand,
} from './ppl_query_structure';
export type { PPLFirstCommand, PPLDatasetSourceOptions } from './ppl_query_structure';
export {
  extractPPLSourceIndex,
  isPPLMultisearchQuery,
  pplSourceDiffersFromDataset,
  stripLeadingPipeBeforeFirstCommand,
  PPLSourceTimeFieldChecker,
  getPPLSourceTimeFieldChecker,
} from './ppl_source_utils';
export type {
  PPLSourceCheckDataset,
  PPLSourceCheckOptions,
  PPLSourceFieldsResolver,
  PPLSourceFieldsProvider,
} from './ppl_source_utils';
