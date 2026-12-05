/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  BuiltInDatasetFeature,
  datasetFeatureCovers,
  DatasetFeatureDeclaration,
  getDatasetFeatureSupport,
} from './dataset_features';

const BUILT_IN_FEATURES: BuiltInDatasetFeature[] = [
  'dashboard.queryBar',
  'dashboard.filters',
  'dashboard.clickToFilter',
  'dashboard.selectRange',
  'dashboard.variables',
  'visualization.transformations',
  'visualization.styleOptions',
];
const FEATURES = [...BUILT_IN_FEATURES, 'acme.export', 'visualization.chartType.line'];

const typeWith = (features?: DatasetFeatureDeclaration) => ({ meta: { features } });
const unsupported = (reason?: string) => ({
  supported: false,
  display: 'disabled',
  ...(reason ? { reason } : {}),
});

describe('datasetFeatureCovers', () => {
  it('covers the id itself and the ids under it, by dot segment', () => {
    expect(datasetFeatureCovers('visualization', 'visualization')).toBe(true);
    expect(datasetFeatureCovers('visualization', 'visualization.transformations')).toBe(true);
    expect(datasetFeatureCovers('visualization', 'visualization.chartType.line')).toBe(true);
    expect(datasetFeatureCovers('visualization', 'visualizations')).toBe(false);
    expect(datasetFeatureCovers('visualization.transformations', 'visualization')).toBe(false);
  });
});

describe('getDatasetFeatureSupport', () => {
  it('supports every feature for a type that declares no features, or no type config', () => {
    for (const feature of FEATURES) {
      expect(getDatasetFeatureSupport(typeWith(undefined), feature)).toEqual({ supported: true });
      expect(getDatasetFeatureSupport({ meta: {} }, feature)).toEqual({ supported: true });
      expect(getDatasetFeatureSupport({}, feature)).toEqual({ supported: true });
      expect(getDatasetFeatureSupport(undefined, feature)).toEqual({ supported: true });
    }
  });

  describe("supported: 'all'", () => {
    it('supports every feature, including ones not defined yet', () => {
      for (const feature of FEATURES) {
        expect(getDatasetFeatureSupport(typeWith({ supported: 'all' }), feature)).toEqual({
          supported: true,
        });
      }
    });

    it('excepts the listed features and the ones under them', () => {
      const typeConfig = typeWith({
        supported: 'all',
        except: ['dashboard.filters', 'visualization.chartType'],
      });

      expect(getDatasetFeatureSupport(typeConfig, 'dashboard.filters')).toEqual(unsupported());
      expect(getDatasetFeatureSupport(typeConfig, 'visualization.chartType.line')).toEqual(
        unsupported()
      );
      expect(getDatasetFeatureSupport(typeConfig, 'dashboard.queryBar')).toEqual({
        supported: true,
      });
      expect(getDatasetFeatureSupport(typeConfig, 'acme.export')).toEqual({ supported: true });
    });
  });

  describe('supported: a list', () => {
    it('supports only the listed features and the ones under them', () => {
      const typeConfig = typeWith({ supported: ['visualization', 'dashboard.variables'] });

      expect(getDatasetFeatureSupport(typeConfig, 'visualization.transformations')).toEqual({
        supported: true,
      });
      expect(getDatasetFeatureSupport(typeConfig, 'visualization.chartType.line')).toEqual({
        supported: true,
      });
      expect(getDatasetFeatureSupport(typeConfig, 'dashboard.variables')).toEqual({
        supported: true,
      });
      expect(getDatasetFeatureSupport(typeConfig, 'dashboard.queryBar')).toEqual(unsupported());
      expect(getDatasetFeatureSupport(typeConfig, 'acme.export')).toEqual(unsupported());
    });

    it('supports no feature for an empty list', () => {
      for (const feature of FEATURES) {
        expect(getDatasetFeatureSupport(typeWith({ supported: [] }), feature).supported).toBe(
          false
        );
      }
    });

    it('lets except remove features under a listed one', () => {
      const typeConfig = typeWith({
        supported: ['visualization'],
        except: ['visualization.styleOptions'],
      });

      expect(getDatasetFeatureSupport(typeConfig, 'visualization.styleOptions')).toEqual(
        unsupported()
      );
      expect(getDatasetFeatureSupport(typeConfig, 'visualization.styleOptions.legend')).toEqual(
        unsupported()
      );
      expect(getDatasetFeatureSupport(typeConfig, 'visualization.transformations')).toEqual({
        supported: true,
      });
    });

    it('treats a declaration without a valid supported list as supporting nothing', () => {
      const typeConfig = { meta: { features: {} as DatasetFeatureDeclaration } };

      expect(getDatasetFeatureSupport(typeConfig, 'dashboard.queryBar')).toEqual(unsupported());
    });
  });

  describe('reasons and display', () => {
    it('uses the most specific unsupported entry that covers the feature', () => {
      const typeConfig = typeWith({
        supported: [],
        unsupported: {
          visualization: { reason: 'acme-logs results are final.' },
          'visualization.styleOptions': { reason: 'acme-logs has no style options.' },
        },
      });

      expect(getDatasetFeatureSupport(typeConfig, 'visualization.transformations')).toEqual(
        unsupported('acme-logs results are final.')
      );
      expect(getDatasetFeatureSupport(typeConfig, 'visualization.styleOptions.legend')).toEqual(
        unsupported('acme-logs has no style options.')
      );
      expect(getDatasetFeatureSupport(typeConfig, 'dashboard.queryBar')).toEqual(unsupported());
    });

    it("uses a feature's own display before the type default", () => {
      const typeConfig = typeWith({
        supported: [],
        unsupportedDisplay: 'disabled',
        unsupported: { 'dashboard.filters': { display: 'disabled' } },
      });

      expect(getDatasetFeatureSupport(typeConfig, 'dashboard.filters')).toEqual(unsupported());
      expect(getDatasetFeatureSupport(typeConfig, 'dashboard.queryBar')).toEqual(unsupported());
    });

    it('ignores an unsupported entry for a supported feature', () => {
      const typeConfig = typeWith({
        supported: ['dashboard.queryBar'],
        unsupported: { 'dashboard.queryBar': { reason: 'ignored' } },
      });

      expect(getDatasetFeatureSupport(typeConfig, 'dashboard.queryBar')).toEqual({
        supported: true,
      });
    });
  });

  it('answers per type for now, whatever the dataset', () => {
    const typeConfig = typeWith({ supported: ['dashboard.queryBar'] });
    const dataset = { type: 'acme-logs' };

    for (const feature of FEATURES) {
      expect(getDatasetFeatureSupport(typeConfig, feature, dataset)).toEqual(
        getDatasetFeatureSupport(typeConfig, feature)
      );
    }
  });
});
