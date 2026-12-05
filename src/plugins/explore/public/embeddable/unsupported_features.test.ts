/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { Query } from '../../../data/common';
import { getExplorePanelUnsupportedFeatures } from './unsupported_features';

const query = (language: string, type = 'acme-logs'): Query => ({
  query: 'source = logs',
  language,
  dataset: { id: `${type}-1`, title: `${type}-1`, type },
});

const supported = () => ({ supported: true as const });
const services = (
  getFeatureSupport: (dataset: unknown, featureId: string) => unknown = supported,
  filterable?: boolean
) => ({
  datasetService: { getFeatureSupport: getFeatureSupport as any },
  languageService: { getLanguage: () => ({ fields: { filterable } }) },
});

describe('getExplorePanelUnsupportedFeatures', () => {
  it("always reports the dashboard query, with the panel's own reason", () => {
    expect(getExplorePanelUnsupportedFeatures(query('PPL'), services())).toEqual({
      'dashboard.queryBar': {
        reason: "This panel runs its own query, so the dashboard query doesn't apply to it.",
      },
    });
  });

  it("uses the dataset type's reason when the type doesn't support the dashboard query", () => {
    const result = getExplorePanelUnsupportedFeatures(
      query('PPL'),
      services((_, featureId) =>
        featureId === 'dashboard.queryBar'
          ? {
              supported: false,
              display: 'disabled',
              reason: 'acme-logs panels run their own query.',
            }
          : supported()
      )
    );

    expect(result['dashboard.queryBar']).toEqual({
      reason: 'acme-logs panels run their own query.',
    });
  });

  it('applies dashboard filters for a type and language that support them', () => {
    expect(
      getExplorePanelUnsupportedFeatures(query('PPL'), services(supported, undefined))[
        'dashboard.filters'
      ]
    ).toBeUndefined();
  });

  it("reports dashboard filters, with the type's reason, when the type doesn't support them", () => {
    const result = getExplorePanelUnsupportedFeatures(
      query('PPL'),
      services((_, featureId) =>
        featureId === 'dashboard.filters'
          ? { supported: false, display: 'disabled', reason: 'acme-logs ignores filters.' }
          : supported()
      )
    );

    expect(result['dashboard.filters']).toEqual({ reason: 'acme-logs ignores filters.' });
  });

  it("reports dashboard filters when the query language isn't filterable", () => {
    expect(
      getExplorePanelUnsupportedFeatures(
        query('ACMEQL', 'acme-metrics'),
        services(supported, false)
      )['dashboard.filters']
    ).toEqual({ reason: "This panel's query language doesn't apply dashboard filters." });
  });

  it('reports only the dashboard query when the data plugin services are missing or throw', () => {
    expect(getExplorePanelUnsupportedFeatures(query('PPL'), {})).toEqual({
      'dashboard.queryBar': expect.any(Object),
    });
    expect(
      getExplorePanelUnsupportedFeatures(
        query('PPL'),
        services(() => {
          throw new Error('no type');
        })
      )
    ).toEqual({ 'dashboard.queryBar': expect.any(Object) });
    expect(getExplorePanelUnsupportedFeatures(undefined, services())).toEqual({
      'dashboard.queryBar': expect.any(Object),
    });
  });
});
