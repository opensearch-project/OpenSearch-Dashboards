/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { coreMock } from '../../../../core/public/mocks';
import { dataPluginMock } from '../../../data/public/mocks';
import { DataPublicPluginStart, Filter } from '../../../data/public';
import { FilterStateStore } from '../../../data/common';
import { getStateFromOsdUrl } from '../../../opensearch_dashboards_utils/public';
import { visualizeFieldTrigger } from '../../../ui_actions/public';
import { TypeServiceStart } from '../services/type_service';
import {
  ACTION_VISUALIZE_FIELD_IN_VIS_BUILDER,
  createVisualizeFieldAction,
  getVisBuilderPath,
  VisualizeFieldActionDeps,
} from './visualize_field_action';

const createFilter = (key: string, store: FilterStateStore): Filter => ({
  meta: { key, alias: null, disabled: false, negate: false },
  $state: { store },
  query: { match_phrase: { [key]: 'value' } },
});

describe('VisBuilder visualize field action', () => {
  const appFilter = createFilter('status', FilterStateStore.APP_STATE);
  const pinnedFilter = createFilter('host', FilterStateStore.GLOBAL_STATE);
  const time = { from: 'now-15m', to: 'now' };
  const refreshInterval = { pause: true, value: 0 };
  const query = { query: 'status:active', language: 'kuery' };
  const style = { addTooltip: true, addLegend: true, legendPosition: 'right', type: 'histogram' };

  let deps: VisualizeFieldActionDeps;
  let core: ReturnType<typeof coreMock.createStart>;

  const getState = (path: string, key: string) =>
    getStateFromOsdUrl<any>(key, `http://localhost/app/vis-builder${path}`);

  beforeEach(() => {
    core = coreMock.createStart();
    core.uiSettings.get.mockImplementation((key: string, defaultOverride?: unknown) =>
      key === 'state:storeInSessionStorage' ? false : defaultOverride
    );

    const data = dataPluginMock.createStartContract();
    (data.indexPatterns as any).get = jest.fn().mockResolvedValue({
      id: 'logs',
      timeFieldName: '@timestamp',
      fields: {
        getByName: (name: string) => ({
          name,
          type: name === '@timestamp' ? 'date' : 'string',
        }),
      },
    });
    (data.query.filterManager.getFilters as jest.Mock).mockReturnValue([appFilter, pinnedFilter]);
    (data.query.queryString.getQuery as jest.Mock).mockReturnValue(query);
    (data.query.timefilter.timefilter.getTime as jest.Mock).mockReturnValue(time);
    (data.query.timefilter.timefilter.getRefreshInterval as jest.Mock).mockReturnValue(
      refreshInterval
    );

    deps = {
      application: core.application,
      uiSettings: core.uiSettings,
      data: data as DataPublicPluginStart,
      types: {
        get: jest.fn(() => ({ ui: { containerConfig: { style: { defaults: style } } } })),
      } as unknown as TypeServiceStart,
    };
  });

  it('opens a bar chart with count by terms of the field', async () => {
    const path = await getVisBuilderPath(
      { indexPatternId: 'logs', fieldName: 'status.keyword' },
      deps
    );

    expect(path.startsWith('#/?')).toBe(true);
    expect(getState(path, '_a')).toEqual({
      metadata: { editor: { errors: {}, state: 'loading' } },
      style,
      ui: {},
      visualization: {
        indexPattern: 'logs',
        searchField: '',
        activeVisualization: {
          name: 'histogram',
          aggConfigParams: [
            { id: '1', enabled: true, type: 'count', schema: 'metric', params: {} },
            {
              id: '2',
              enabled: true,
              type: 'terms',
              schema: 'segment',
              params: { field: 'status.keyword', size: 20, orderBy: '1' },
            },
          ],
        },
      },
    });
  });

  it('uses a date histogram for the time field of the index pattern', async () => {
    const path = await getVisBuilderPath({ indexPatternId: 'logs', fieldName: '@timestamp' }, deps);

    expect(getState(path, '_a').visualization.activeVisualization.aggConfigParams[1]).toEqual({
      id: '2',
      enabled: true,
      type: 'date_histogram',
      schema: 'segment',
      params: { field: '@timestamp', interval: 'auto' },
    });
  });

  it('takes the terms size from the Discover setting', async () => {
    core.uiSettings.get.mockImplementation((key: string, defaultOverride?: unknown) => {
      if (key === 'discover:aggs:terms:size') return '7';
      return key === 'state:storeInSessionStorage' ? false : defaultOverride;
    });

    const path = await getVisBuilderPath({ indexPatternId: 'logs', fieldName: 'status' }, deps);

    expect(
      getState(path, '_a').visualization.activeVisualization.aggConfigParams[1].params.size
    ).toBe(7);
  });

  it('carries the query, the app filters, the pinned filters and the time range', async () => {
    const path = await getVisBuilderPath({ indexPatternId: 'logs', fieldName: 'status' }, deps);

    expect(getState(path, '_q')).toEqual({ query, filters: [appFilter] });
    expect(getState(path, '_g')).toEqual({ time, refreshInterval, filters: [pinnedFilter] });
  });

  it('links to and navigates to VisBuilder', async () => {
    const action = createVisualizeFieldAction(deps);
    const context = { indexPatternId: 'logs', fieldName: 'status' };
    const path = await getVisBuilderPath(context, deps);

    expect(action.id).toBe(ACTION_VISUALIZE_FIELD_IN_VIS_BUILDER);

    await action.getHref?.({ ...context, trigger: visualizeFieldTrigger });
    expect(core.application.getUrlForApp).toHaveBeenCalledWith('vis-builder', { path });

    await action.execute({ ...context, trigger: visualizeFieldTrigger });
    expect(core.application.navigateToApp).toHaveBeenCalledWith('vis-builder', { path });
  });
});
