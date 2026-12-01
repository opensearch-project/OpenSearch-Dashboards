/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { Dataset } from './types';

/**
 * The dashboard and visualization features that OpenSearch Dashboards defines:
 *
 * - `dashboard.queryBar`: the dashboard query applies to the type's panels.
 * - `dashboard.filters`: the dashboard's filters apply to its panels, and its fields are offered
 *   in Add filter.
 * - `dashboard.clickToFilter`: a click on a value in one of its panels adds a filter.
 * - `dashboard.selectRange`: a selection in one of its panels sets the time range.
 * - `dashboard.variables`: dashboard variables apply to its panels.
 * - `visualization.transformations`: the Transformations of the visualization editors.
 * - `visualization.styleOptions`: the style options of the visualization editors, such as
 *   thresholds and value mappings.
 *
 * So far only `visualization.transformations` is checked, by Explore's visualization editors.
 */
export type BuiltInDatasetFeature =
  | 'dashboard.queryBar'
  | 'dashboard.filters'
  | 'dashboard.clickToFilter'
  | 'dashboard.selectRange'
  | 'dashboard.variables'
  | 'visualization.transformations'
  | 'visualization.styleOptions';

/**
 * A feature that a dataset type can declare support for in `DatasetTypeConfig.meta.features`.
 * Ids are dot-separated, so a declaration that names an id also covers the ids under it:
 * `visualization` covers `visualization.transformations`. Plugins name their own features
 * `<pluginId>.<feature>`, and register them with the dataset service for their titles and
 * default reasons.
 */
export type DatasetFeatureId = BuiltInDatasetFeature | (string & {});

/**
 * How an unsupported feature is shown. `'disabled'`: shown disabled, with the reason as a tooltip.
 * `'hidden'` is reserved, so that a type can later hide a feature without a breaking change.
 */
export type DatasetFeatureDisplay = 'disabled';

/** How one unsupported feature is shown ({@link DatasetFeatureDeclaration.unsupported}). */
export interface DatasetUnsupportedFeature {
  /** Why the feature isn't supported, shown as its tooltip. Pass a translated string. */
  reason?: string;
  /** Overrides {@link DatasetFeatureDeclaration.unsupportedDisplay} for this feature. */
  display?: DatasetFeatureDisplay;
}

/**
 * The dashboard and visualization features a dataset type supports (`DatasetTypeConfig.meta
 * .features`). A type that doesn't declare it supports every feature.
 *
 * - `supported: 'all'`: every feature, including features added later. `except` lists the ones
 *   it doesn't support.
 * - `supported: [...]`: only the listed features (and the ones under them), minus `except`.
 *   Features added later aren't supported, so list every feature the type supports, including the
 *   ones no app checks yet: an unlisted feature is disabled as soon as an app checks it.
 */
export interface DatasetFeatureDeclaration {
  /** `'all'`, or the features the type supports. */
  supported: 'all' | DatasetFeatureId[];
  /** Features the type doesn't support, even where `supported` covers them. */
  except?: DatasetFeatureId[];
  /** How the type's unsupported features are shown. Defaults to `'disabled'`. */
  unsupportedDisplay?: DatasetFeatureDisplay;
  /**
   * The reason and display of unsupported features, keyed by feature id. A key also applies to
   * the features under it; the most specific key wins.
   */
  unsupported?: { [featureId: string]: DatasetUnsupportedFeature | undefined };
}

/** Whether a dataset supports a feature, and how to show it if not. */
export type DatasetFeatureSupport =
  | { supported: true }
  | {
      supported: false;
      /** How to show the feature. */
      display: DatasetFeatureDisplay;
      /** Why the feature isn't supported, if the type gave a reason. */
      reason?: string;
    };

/**
 * {@link DatasetFeatureSupport} with a reason for every unsupported feature: the type's, or the
 * feature's default (`DatasetService.getFeatureSupport`).
 */
export type ResolvedDatasetFeatureSupport =
  { supported: true } | { supported: false; display: DatasetFeatureDisplay; reason: string };

/** A feature's title and default reason (`DatasetService.registerFeature`). */
export interface DatasetFeatureConfig {
  id: DatasetFeatureId;
  /** The feature's name, for lists. */
  title: string;
  /**
   * The tooltip of the feature when a type doesn't support it and gives no reason. Also used for
   * the features under it that have no reason of their own.
   */
  defaultReason?: string;
}

/** Whether `entry` names `featureId` or one of the features above it (`a.b` covers `a.b.c`). */
export const datasetFeatureCovers = (entry: string, featureId: string): boolean =>
  featureId === entry || featureId.startsWith(`${entry}.`);

/** The value of the most specific key of `entries` that covers `featureId`. */
const findDatasetFeatureEntry = <T>(
  entries: { [featureId: string]: T | undefined } | undefined,
  featureId: string
): T | undefined => {
  let bestKey: string | undefined;
  for (const key of Object.keys(entries ?? {})) {
    if (datasetFeatureCovers(key, featureId) && (!bestKey || key.length > bestKey.length)) {
      bestKey = key;
    }
  }
  return bestKey === undefined ? undefined : entries?.[bestKey];
};

const coversAny = (entries: unknown, featureId: string): boolean =>
  Array.isArray(entries) &&
  entries.some((entry) => typeof entry === 'string' && datasetFeatureCovers(entry, featureId));

/** The answer of one declaration, or undefined when there's no declaration. */
const getDeclaredSupport = (
  declaration: DatasetFeatureDeclaration | undefined,
  featureId: string
): DatasetFeatureSupport | undefined => {
  if (!declaration) return undefined;
  const listed = declaration.supported === 'all' || coversAny(declaration.supported, featureId);
  if (listed && !coversAny(declaration.except, featureId)) return { supported: true };
  const unsupported = findDatasetFeatureEntry(declaration.unsupported, featureId);
  return {
    supported: false,
    display: unsupported?.display ?? declaration.unsupportedDisplay ?? 'disabled',
    ...(unsupported?.reason ? { reason: unsupported.reason } : {}),
  };
};

/**
 * Whether a dataset supports a dashboard or visualization feature, and how to show the feature if
 * not. Each source answers in turn, and the first answer wins: the dataset's own capabilities
 * (not read yet), then its type's `meta.features`, then "supported". So a type that declares no
 * features supports every feature.
 *
 * Apps read support through this function, or through `DatasetService.getFeatureSupport`, which
 * also fills in the default reason, rather than the meta field, so that it can later depend on the
 * dataset without changing them.
 *
 * @param typeConfig the config of the dataset's type, if registered
 * @param featureId the feature to check
 * @param dataset the dataset (not read yet)
 */
export const getDatasetFeatureSupport = (
  typeConfig: { meta?: { features?: DatasetFeatureDeclaration } } | undefined,
  featureId: DatasetFeatureId,
  dataset?: { type?: Dataset['type'] }
): DatasetFeatureSupport =>
  getDeclaredSupport(typeConfig?.meta?.features, featureId) ?? { supported: true };
