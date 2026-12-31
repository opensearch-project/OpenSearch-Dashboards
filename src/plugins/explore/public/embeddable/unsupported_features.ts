/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { i18n } from '@osd/i18n';
import {
  BuiltInDatasetFeature,
  DatasetFeatureId,
  Query,
  ResolvedDatasetFeatureSupport,
} from '../../../data/common';
import { EmbeddableOutput } from '../../../embeddable/public';

type UnsupportedFeatures = NonNullable<EmbeddableOutput['unsupportedFeatures']>;

const QUERY_BAR: BuiltInDatasetFeature = 'dashboard.queryBar';
const FILTERS: BuiltInDatasetFeature = 'dashboard.filters';

interface Services {
  datasetService?: {
    getFeatureSupport?: (
      dataset: Query['dataset'],
      featureId: DatasetFeatureId
    ) => ResolvedDatasetFeatureSupport;
  };
  languageService?: {
    getLanguage?: (languageId: string) => { fields?: { filterable?: boolean } } | undefined;
  };
}

const ownQueryReason = () =>
  i18n.translate('explore.embeddable.unsupportedFeatures.queryBar', {
    defaultMessage: "This panel runs its own query, so the dashboard query doesn't apply to it.",
  });

const languageFiltersReason = () =>
  i18n.translate('explore.embeddable.unsupportedFeatures.filters', {
    defaultMessage: "This panel's query language doesn't apply dashboard filters.",
  });

const typeSupport = (
  services: Services,
  query: Query | undefined,
  featureId: DatasetFeatureId
): ResolvedDatasetFeatureSupport => {
  try {
    return (
      services.datasetService?.getFeatureSupport?.(query?.dataset, featureId) ?? {
        supported: true,
      }
    );
  } catch {
    return { supported: true };
  }
};

/**
 * The dashboard inputs an Explore panel doesn't apply (`EmbeddableOutput.unsupportedFeatures`):
 *
 * - the dashboard query: an Explore panel runs its own query, whatever its dataset type;
 * - dashboard filters: when the panel's dataset type doesn't support them, or its query language
 *   reports `fields.filterable: false`.
 *
 * A dataset type's own reason comes first. The panel leaves the dashboard filters it reports out of
 * its search, so what it reports is what it does.
 */
export const getExplorePanelUnsupportedFeatures = (
  query: Query | undefined,
  services: Services
): UnsupportedFeatures => {
  const unsupported: UnsupportedFeatures = {};

  const queryBar = typeSupport(services, query, QUERY_BAR);
  unsupported[QUERY_BAR] = {
    reason: queryBar.supported ? ownQueryReason() : queryBar.reason,
  };

  const filters = typeSupport(services, query, FILTERS);
  if (!filters.supported) {
    unsupported[FILTERS] = { reason: filters.reason };
  } else if (
    query?.language &&
    // Only an explicit `false` counts: `undefined` means the language leaves it to the fields.
    // The value can depend on the current app (the PPL and SQL getters do), so it's read where
    // the panel runs; a panel's saved query and language don't change while it's shown.
    services.languageService?.getLanguage?.(query.language)?.fields?.filterable === false
  ) {
    unsupported[FILTERS] = { reason: languageFiltersReason() };
  }

  return unsupported;
};
