/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { useMemo } from 'react';
import {
  Dataset,
  DatasetFeatureId,
  ResolvedDatasetFeatureSupport,
} from '../../../../../data/common';
import { useOpenSearchDashboards } from '../../../../../opensearch_dashboards_react/public';
import { ExploreServices } from '../../../types';

const SUPPORTED: ResolvedDatasetFeatureSupport = { supported: true };

/**
 * Whether the dataset supports a feature (its type's `meta.features`, read through
 * `DatasetService.getFeatureSupport`), and if not, how to show it and why. Without a dataset, or
 * when the dataset service can't answer, the feature is supported.
 */
export const useDatasetFeatureSupport = (
  dataset: Dataset | undefined,
  featureId: DatasetFeatureId
): ResolvedDatasetFeatureSupport => {
  const { services } = useOpenSearchDashboards<ExploreServices>();
  const queryString = services?.data?.query?.queryString;
  return useMemo(() => {
    if (!dataset) return SUPPORTED;
    try {
      return (
        queryString?.getDatasetService?.()?.getFeatureSupport?.(dataset, featureId) ?? SUPPORTED
      );
    } catch {
      return SUPPORTED;
    }
  }, [queryString, dataset, featureId]);
};
