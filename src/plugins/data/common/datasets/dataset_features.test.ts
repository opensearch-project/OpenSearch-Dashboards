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
  'dashboard.variables',
];
const FEATURES = [...BUILT_IN_FEATURES, 'acme.export', 'acme.export.csv'];

const typeWith = (features?: DatasetFeatureDeclaration) => ({ meta: { features } });
const unsupported = (reason?: string) => ({ supported: false, ...(reason ? { reason } : {}) });

describe('datasetFeatureCovers', () => {
  it('covers the id itself and the ids under it, by dot segment', () => {
    expect(datasetFeatureCovers('dashboard', 'dashboard')).toBe(true);
    expect(datasetFeatureCovers('dashboard', 'dashboard.filters')).toBe(true);
    expect(datasetFeatureCovers('acme', 'acme.export.csv')).toBe(true);
    expect(datasetFeatureCovers('dashboard', 'dashboards')).toBe(false);
    expect(datasetFeatureCovers('dashboard.filters', 'dashboard')).toBe(false);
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

    it('excepts the except keys and the features under them, each with its reason', () => {
      const typeConfig = typeWith({
        supported: 'all',
        except: {
          'dashboard.filters': { reason: "acme-logs panels don't apply dashboard filters." },
          'dashboard.clickToFilter': {},
          acme: {},
        },
      });

      expect(getDatasetFeatureSupport(typeConfig, 'dashboard.filters')).toEqual(
        unsupported("acme-logs panels don't apply dashboard filters.")
      );
      expect(getDatasetFeatureSupport(typeConfig, 'dashboard.clickToFilter')).toEqual(
        unsupported()
      );
      expect(getDatasetFeatureSupport(typeConfig, 'acme.export.csv')).toEqual(unsupported());
      expect(getDatasetFeatureSupport(typeConfig, 'dashboard.queryBar')).toEqual({
        supported: true,
      });
      expect(getDatasetFeatureSupport(typeConfig, 'dashboard.variables')).toEqual({
        supported: true,
      });
    });

    it("doesn't count an except key set to undefined or null", () => {
      const except = {
        'dashboard.filters': undefined,
        'dashboard.variables': null,
      } as unknown as DatasetFeatureDeclaration['except'];
      const typeConfig = typeWith({ supported: 'all', except });

      expect(getDatasetFeatureSupport(typeConfig, 'dashboard.filters')).toEqual({
        supported: true,
      });
      expect(getDatasetFeatureSupport(typeConfig, 'dashboard.variables')).toEqual({
        supported: true,
      });
    });
  });

  describe('supported: a list', () => {
    it('supports only the listed features and the ones under them', () => {
      const typeConfig = typeWith({ supported: ['acme', 'dashboard.variables'] });

      expect(getDatasetFeatureSupport(typeConfig, 'acme.export')).toEqual({ supported: true });
      expect(getDatasetFeatureSupport(typeConfig, 'acme.export.csv')).toEqual({ supported: true });
      expect(getDatasetFeatureSupport(typeConfig, 'dashboard.variables')).toEqual({
        supported: true,
      });
      expect(getDatasetFeatureSupport(typeConfig, 'dashboard.queryBar')).toEqual(unsupported());
      expect(getDatasetFeatureSupport(typeConfig, 'dashboard.filters')).toEqual(unsupported());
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
        supported: ['acme'],
        except: { 'acme.export': { reason: 'acme-logs has no export.' } },
      });

      expect(getDatasetFeatureSupport(typeConfig, 'acme.export')).toEqual(
        unsupported('acme-logs has no export.')
      );
      expect(getDatasetFeatureSupport(typeConfig, 'acme.export.csv')).toEqual(
        unsupported('acme-logs has no export.')
      );
      expect(getDatasetFeatureSupport(typeConfig, 'acme.share')).toEqual({ supported: true });
    });

    it('lets an except key give the reason for a feature the list leaves out', () => {
      const typeConfig = typeWith({
        supported: ['dashboard.queryBar'],
        except: { 'dashboard.filters': { reason: "acme-logs panels don't apply filters." } },
      });

      expect(getDatasetFeatureSupport(typeConfig, 'dashboard.filters')).toEqual(
        unsupported("acme-logs panels don't apply filters.")
      );
      expect(getDatasetFeatureSupport(typeConfig, 'dashboard.variables')).toEqual(unsupported());
    });

    it('treats a declaration without a valid supported list as supporting nothing', () => {
      const typeConfig = { meta: { features: {} as DatasetFeatureDeclaration } };

      expect(getDatasetFeatureSupport(typeConfig, 'dashboard.queryBar')).toEqual(unsupported());
    });
  });

  describe('reasons', () => {
    it('takes the reason from the most specific except key that covers the feature', () => {
      const typeConfig = typeWith({
        supported: 'all',
        except: {
          acme: { reason: 'acme-logs has none of the acme features.' },
          'acme.export': { reason: 'acme-logs has no export.' },
          'acme.export.csv': {},
        },
      });

      expect(getDatasetFeatureSupport(typeConfig, 'acme.share')).toEqual(
        unsupported('acme-logs has none of the acme features.')
      );
      expect(getDatasetFeatureSupport(typeConfig, 'acme.export')).toEqual(
        unsupported('acme-logs has no export.')
      );
      // The most specific key has no reason, so the feature's default applies.
      expect(getDatasetFeatureSupport(typeConfig, 'acme.export.csv')).toEqual(unsupported());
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
