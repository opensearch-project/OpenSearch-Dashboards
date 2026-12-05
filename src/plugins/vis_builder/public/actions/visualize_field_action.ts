/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { i18n } from '@osd/i18n';
import { ApplicationStart, IUiSettingsClient } from '../../../../core/public';
import { DataPublicPluginStart, opensearchFilters } from '../../../data/public';
import { setStateToOsdUrl } from '../../../opensearch_dashboards_utils/public';
import {
  ACTION_VISUALIZE_FIELD,
  createAction,
  VisualizeFieldContext,
} from '../../../ui_actions/public';
import { PLUGIN_ID } from '../../common';
import type { RootState } from '../application/utils/state_management';
import type { TypeServiceStart } from '../services/type_service';

export const ACTION_VISUALIZE_FIELD_IN_VIS_BUILDER = 'ACTION_VISUALIZE_FIELD_IN_VIS_BUILDER';

// registered by Discover and Explore, the apps that offer Visualize
const AGGS_TERMS_SIZE_SETTING = 'discover:aggs:terms:size';
const DEFAULT_AGGS_TERMS_SIZE = 20;
const VISUALIZATION_TYPE = 'histogram';

export interface VisualizeFieldActionDeps {
  application: ApplicationStart;
  uiSettings: IUiSettingsClient;
  data: DataPublicPluginStart;
  types: TypeServiceStart;
}

export const getVisBuilderPath = async (
  { indexPatternId, fieldName }: VisualizeFieldContext,
  { uiSettings, data, types }: VisualizeFieldActionDeps
) => {
  const indexPattern = await data.indexPatterns.get(indexPatternId);
  const field = indexPattern.fields.getByName(fieldName);

  const segment =
    field?.type === 'date' && indexPattern.timeFieldName === fieldName
      ? {
          id: '2',
          enabled: true,
          type: 'date_histogram',
          schema: 'segment',
          params: { field: fieldName, interval: 'auto' },
        }
      : {
          id: '2',
          enabled: true,
          type: 'terms',
          schema: 'segment',
          params: {
            field: fieldName,
            size: Number(uiSettings.get(AGGS_TERMS_SIZE_SETTING, DEFAULT_AGGS_TERMS_SIZE)),
            orderBy: '1',
          },
        };

  const appState: RootState = {
    metadata: { editor: { errors: {}, state: 'loading' } },
    style: types.get(VISUALIZATION_TYPE)?.ui.containerConfig.style.defaults ?? {},
    ui: {},
    visualization: {
      indexPattern: indexPatternId,
      searchField: '',
      activeVisualization: {
        name: VISUALIZATION_TYPE,
        aggConfigParams: [
          { id: '1', enabled: true, type: 'count', schema: 'metric', params: {} },
          segment,
        ],
      },
    },
  };

  const { filterManager, queryString, timefilter } = data.query;
  const filters = filterManager.getFilters();
  const useHash = uiSettings.get('state:storeInSessionStorage');

  let path = '#/';
  path = setStateToOsdUrl(
    '_g',
    {
      time: timefilter.timefilter.getTime(),
      refreshInterval: timefilter.timefilter.getRefreshInterval(),
      filters: filters.filter(opensearchFilters.isFilterPinned),
    },
    { useHash },
    path
  );
  path = setStateToOsdUrl(
    '_q',
    {
      query: queryString.getQuery(),
      filters: filters.filter((filter) => !opensearchFilters.isFilterPinned(filter)),
    },
    { useHash },
    path
  );
  path = setStateToOsdUrl('_a', appState, { useHash }, path);

  return path;
};

export const createVisualizeFieldAction = (deps: VisualizeFieldActionDeps) =>
  createAction<typeof ACTION_VISUALIZE_FIELD>({
    type: ACTION_VISUALIZE_FIELD,
    id: ACTION_VISUALIZE_FIELD_IN_VIS_BUILDER,
    getDisplayName: () =>
      i18n.translate('visBuilder.discover.visualizeFieldLabel', {
        defaultMessage: 'Visualize field',
      }),
    getHref: async (context) =>
      deps.application.getUrlForApp(PLUGIN_ID, { path: await getVisBuilderPath(context, deps) }),
    execute: async (context) => {
      await deps.application.navigateToApp(PLUGIN_ID, {
        path: await getVisBuilderPath(context, deps),
      });
    },
  });
