/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { coreMock, savedObjectsServiceMock } from '../../../core/public/mocks';
import { dashboardPluginMock } from '../../dashboard/public/mocks';
import { dataPluginMock } from '../../data/public/mocks';
import { embeddablePluginMock } from '../../embeddable/public/mocks';
import { navigationPluginMock } from '../../navigation/public/mocks';
import { visualizationsPluginMock } from '../../visualizations/public/mocks';
import { expressionsPluginMock } from '../../expressions/public/mocks';
import { uiActionsPluginMock } from '../../ui_actions/public/mocks';
import { ACTION_VISUALIZE_FIELD, VISUALIZE_FIELD_TRIGGER } from '../../ui_actions/public';
import { PLUGIN_ID, PLUGIN_NAME } from '../common';
import { VisBuilderPlugin } from './plugin';
import { ACTION_VISUALIZE_FIELD_IN_VIS_BUILDER } from './actions/visualize_field_action';

describe('VisBuilderPlugin', () => {
  describe('setup', () => {
    it('initializes the plugin correctly and registers it as an alias visualization', () => {
      const plugin = new VisBuilderPlugin(coreMock.createPluginInitializerContext());
      const pluginStartContract = {
        data: dataPluginMock.createStartContract(),
        savedObject: savedObjectsServiceMock.createStartContract(),
        navigation: navigationPluginMock.createStartContract(),
        dashboard: dashboardPluginMock.createStartContract(),
      };
      const coreSetup = coreMock.createSetup({
        pluginStartContract,
      }) as any;
      const setupDeps = {
        visualizations: visualizationsPluginMock.createSetupContract(),
        embeddable: embeddablePluginMock.createSetupContract(),
        data: dataPluginMock.createSetupContract(),
        expressions: expressionsPluginMock.createSetupContract(), // Add this line
      };

      const setup = plugin.setup(coreSetup, setupDeps);
      expect(setup).toHaveProperty('createVisualizationType');
      expect(setupDeps.visualizations.registerAlias).toHaveBeenCalledWith(
        expect.objectContaining({
          name: PLUGIN_ID,
          title: PLUGIN_NAME,
          aliasPath: '#/',
          aliasApp: PLUGIN_ID,
        })
      );
      expect(setupDeps.expressions.registerFunction).toHaveBeenCalled(); // Add this expectation
    });
  });
  describe('start', () => {
    const start = (visualizeFromDiscover: boolean, showVisBuilder = true) => {
      const plugin = new VisBuilderPlugin(coreMock.createPluginInitializerContext());
      const coreStart = coreMock.createStart();
      coreStart.uiSettings.get.mockImplementation(
        (key: string) => key === 'visbuilder:visualizeFromDiscover' && visualizeFromDiscover
      );
      coreStart.application.capabilities = {
        ...coreStart.application.capabilities,
        'visualization-visbuilder': { show: showVisBuilder },
      };
      const uiActions = uiActionsPluginMock.createStartContract();
      plugin.start(coreStart, {
        data: dataPluginMock.createStartContract(),
        expressions: expressionsPluginMock.createStartContract(),
        uiActions,
      } as any);
      return uiActions;
    };

    it('replaces the legacy Visualize field action', () => {
      const uiActions = start(true);

      expect(uiActions.detachAction).toHaveBeenCalledWith(
        VISUALIZE_FIELD_TRIGGER,
        ACTION_VISUALIZE_FIELD
      );
      expect(uiActions.addTriggerAction).toHaveBeenCalledWith(
        VISUALIZE_FIELD_TRIGGER,
        expect.objectContaining({ id: ACTION_VISUALIZE_FIELD_IN_VIS_BUILDER })
      );
    });

    it('keeps the legacy action when the setting is off', () => {
      const uiActions = start(false);

      expect(uiActions.detachAction).not.toHaveBeenCalled();
      expect(uiActions.addTriggerAction).not.toHaveBeenCalled();
    });

    it('keeps the legacy action when VisBuilder is not available to the user', () => {
      const uiActions = start(true, false);

      expect(uiActions.detachAction).not.toHaveBeenCalled();
      expect(uiActions.addTriggerAction).not.toHaveBeenCalled();
    });
  });
});
