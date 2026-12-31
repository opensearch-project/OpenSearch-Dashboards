/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { i18n } from '@osd/i18n';
import { DatasetFeatureConfig } from '../../../../../common';

/** The titles and default reasons of the dashboard features OpenSearch Dashboards defines. */
export const getDefaultDatasetFeatures = (): DatasetFeatureConfig[] => [
  {
    id: 'dashboard.queryBar',
    title: i18n.translate('data.datasetFeatures.queryBar.title', {
      defaultMessage: 'Dashboard query',
    }),
    defaultReason: i18n.translate('data.datasetFeatures.queryBar.unsupportedReason', {
      defaultMessage: "This dataset doesn't apply the dashboard query.",
    }),
  },
  {
    id: 'dashboard.filters',
    title: i18n.translate('data.datasetFeatures.filters.title', {
      defaultMessage: 'Dashboard filters',
    }),
    defaultReason: i18n.translate('data.datasetFeatures.filters.unsupportedReason', {
      defaultMessage: "This dataset doesn't apply dashboard filters.",
    }),
  },
  {
    id: 'dashboard.clickToFilter',
    title: i18n.translate('data.datasetFeatures.clickToFilter.title', {
      defaultMessage: 'Filter on a clicked value',
    }),
    defaultReason: i18n.translate('data.datasetFeatures.clickToFilter.unsupportedReason', {
      defaultMessage: "This dataset doesn't support filtering on a clicked value.",
    }),
  },
  {
    id: 'dashboard.variables',
    title: i18n.translate('data.datasetFeatures.variables.title', {
      defaultMessage: 'Dashboard variables',
    }),
    defaultReason: i18n.translate('data.datasetFeatures.variables.unsupportedReason', {
      defaultMessage: "This dataset doesn't apply dashboard variables.",
    }),
  },
];
