/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { i18n } from '@osd/i18n';
import { DatasetFeatureConfig } from '../../../../../common';

/** The titles and default reasons of the features OpenSearch Dashboards defines. */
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
    id: 'dashboard.selectRange',
    title: i18n.translate('data.datasetFeatures.selectRange.title', {
      defaultMessage: 'Time range from a selection',
    }),
    defaultReason: i18n.translate('data.datasetFeatures.selectRange.unsupportedReason', {
      defaultMessage: "This dataset doesn't support setting the time range from a selection.",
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
  {
    id: 'visualization.transformations',
    title: i18n.translate('data.datasetFeatures.transformations.title', {
      defaultMessage: 'Transformations',
    }),
    defaultReason: i18n.translate('data.datasetFeatures.transformations.unsupportedReason', {
      defaultMessage: "This dataset doesn't support transformations.",
    }),
  },
  {
    id: 'visualization.styleOptions',
    title: i18n.translate('data.datasetFeatures.styleOptions.title', {
      defaultMessage: 'Style options',
    }),
    defaultReason: i18n.translate('data.datasetFeatures.styleOptions.unsupportedReason', {
      defaultMessage: "This dataset doesn't support these style options.",
    }),
  },
];
