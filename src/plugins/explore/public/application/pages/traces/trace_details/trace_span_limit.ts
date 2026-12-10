/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { IUiSettingsClient } from 'opensearch-dashboards/public';
import { DEFAULT_TRACE_SPAN_LIMIT, TRACE_SPAN_LIMIT_SETTING } from '../../../../../common';

/**
 * Most spans fetched for one trace, from the `explore:traceSpanLimit` advanced setting.
 * Falls back to the default when the setting is missing or not a positive whole number.
 */
export const getTraceSpanLimit = (uiSettings?: Pick<IUiSettingsClient, 'get'>): number => {
  const value = Number(uiSettings?.get(TRACE_SPAN_LIMIT_SETTING, DEFAULT_TRACE_SPAN_LIMIT));
  return Number.isInteger(value) && value > 0 ? value : DEFAULT_TRACE_SPAN_LIMIT;
};
