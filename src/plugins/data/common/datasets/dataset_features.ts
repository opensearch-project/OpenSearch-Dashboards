/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { Dataset } from './types';

/**
 * The dashboard features that OpenSearch Dashboards defines. Each one is something a dataset
 * type's panels may not be able to apply:
 *
 * - `dashboard.queryBar`: the dashboard query applies to the type's panels.
 * - `dashboard.filters`: the dashboard's filters apply to its panels.
 * - `dashboard.clickToFilter`: a click on a value in one of its panels adds a dashboard filter.
 * - `dashboard.variables`: dashboard variables apply to its panels.
 *
 * Nothing checks them yet: dashboard panels report them next.
 */
export type BuiltInDatasetFeature =
  'dashboard.queryBar' | 'dashboard.filters' | 'dashboard.clickToFilter' | 'dashboard.variables';

/**
 * A feature that a dataset type can declare support for in `DatasetTypeConfig.meta.features`.
 * Ids are dot-separated, so a declaration that names an id also covers the ids under it:
 * `dashboard` covers `dashboard.filters`. Plugins name their own features `<pluginId>.<feature>`,
 * and register them with the dataset service for their titles and default reasons.
 */
export type DatasetFeatureId = BuiltInDatasetFeature | (string & {});

/** A feature a dataset type doesn't support ({@link DatasetFeatureDeclaration.except}). */
export interface DatasetFeatureException {
  /**
   * Why the type doesn't support the feature, shown to users. Pass a translated string. Without
   * one, the feature's registered default reason is shown.
   */
  reason?: string;
}

/**
 * The features a dataset type supports (`DatasetTypeConfig.meta.features`). A type that doesn't
 * declare it supports every feature.
 *
 * A feature is unsupported when `supported` doesn't cover it, or when a key of `except` covers
 * it. For example:
 *
 * ```ts
 * features: {
 *   supported: 'all',
 *   except: {
 *     'dashboard.filters': { reason: "Panels on this source don't apply dashboard filters." },
 *     'dashboard.clickToFilter': {},
 *   },
 * }
 * ```
 */
export interface DatasetFeatureDeclaration {
  /**
   * `'all'`: every feature, including features added later. A list: only the listed features
   * (and the ones under them), so features added later stay unsupported until the type lists
   * them.
   */
  supported: 'all' | DatasetFeatureId[];
  /**
   * The features the type doesn't support, even where `supported` covers them, keyed by feature
   * id, each with an optional reason. A key also covers the features under it, and the most
   * specific key gives the reason. With a list, a key can also give the reason for a feature the
   * list leaves out.
   */
  except?: { [featureId: string]: DatasetFeatureException };
}

/** Whether a dataset supports a feature, and if not, why. */
export type DatasetFeatureSupport =
  | { supported: true }
  | {
      supported: false;
      /** Why the feature isn't supported, if the type gave a reason. */
      reason?: string;
    };

/**
 * {@link DatasetFeatureSupport} with a reason for every unsupported feature: the type's, or the
 * feature's default (`DatasetService.getFeatureSupport`).
 */
export type ResolvedDatasetFeatureSupport =
  { supported: true } | { supported: false; reason: string };

/** A feature's title and default reason (`DatasetService.registerFeature`). */
export interface DatasetFeatureConfig {
  id: DatasetFeatureId;
  /** The feature's name, for lists. */
  title: string;
  /**
   * The reason shown when a type doesn't support the feature and gives no reason. Also used for
   * the features under it that have no default reason of their own.
   */
  defaultReason?: string;
}

/** Whether `entry` names `featureId` or one of the features above it (`a.b` covers `a.b.c`). */
export const datasetFeatureCovers = (entry: string, featureId: string): boolean =>
  featureId === entry || featureId.startsWith(`${entry}.`);

/**
 * The key of `entries` that covers `featureId` most specifically, if any. A key set to `undefined`
 * or `null` doesn't count.
 */
const findDatasetFeatureKey = (
  entries: { [featureId: string]: unknown } | undefined,
  featureId: string
): string | undefined => {
  let bestKey: string | undefined;
  for (const [key, value] of Object.entries(entries ?? {})) {
    if (
      value != null &&
      datasetFeatureCovers(key, featureId) &&
      (!bestKey || key.length > bestKey.length)
    ) {
      bestKey = key;
    }
  }
  return bestKey;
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
  const exceptKey = findDatasetFeatureKey(declaration.except, featureId);
  const listed = declaration.supported === 'all' || coversAny(declaration.supported, featureId);
  if (listed && exceptKey === undefined) return { supported: true };
  const reason = exceptKey === undefined ? undefined : declaration.except?.[exceptKey]?.reason;
  return { supported: false, ...(reason ? { reason } : {}) };
};

/**
 * Whether a dataset supports a feature, and if not, why. Each source answers in turn, and the
 * first answer wins: the dataset's own capabilities (not read yet), then its type's
 * `meta.features`, then "supported". So a type that declares no features supports every feature.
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
