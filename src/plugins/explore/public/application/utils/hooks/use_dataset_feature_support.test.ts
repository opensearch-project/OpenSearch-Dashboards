/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { renderHook } from '@testing-library/react';
import { Dataset } from '../../../../../data/common';
import { useDatasetFeatureSupport } from './use_dataset_feature_support';

const mockGetFeatureSupport = jest.fn();
let mockServices: unknown;

jest.mock('../../../../../opensearch_dashboards_react/public', () => ({
  ...jest.requireActual('../../../../../opensearch_dashboards_react/public'),
  useOpenSearchDashboards: () => ({ services: mockServices }),
}));

const servicesWithDatasetService = () => ({
  data: {
    query: {
      queryString: { getDatasetService: () => ({ getFeatureSupport: mockGetFeatureSupport }) },
    },
  },
});

const dataset = (type: string): Dataset => ({ id: `${type}-1`, title: `${type}-1`, type });

describe('useDatasetFeatureSupport', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockServices = servicesWithDatasetService();
  });

  it("returns the dataset service's answer for the dataset", () => {
    const answer = {
      supported: false,
      display: 'disabled',
      reason: 'acme-logs results are already final.',
    };
    mockGetFeatureSupport.mockReturnValue(answer);
    const acmeLogs = dataset('acme-logs');

    const { result } = renderHook(() =>
      useDatasetFeatureSupport(acmeLogs, 'visualization.transformations')
    );

    expect(mockGetFeatureSupport).toHaveBeenCalledWith(acmeLogs, 'visualization.transformations');
    expect(result.current).toEqual(answer);
  });

  it('supports the feature without a dataset, without the dataset service, or when it throws', () => {
    expect(
      renderHook(() => useDatasetFeatureSupport(undefined, 'dashboard.queryBar')).result.current
    ).toEqual({ supported: true });
    expect(mockGetFeatureSupport).not.toHaveBeenCalled();

    mockGetFeatureSupport.mockImplementation(() => {
      throw new Error('no such type');
    });
    expect(
      renderHook(() => useDatasetFeatureSupport(dataset('acme-logs'), 'dashboard.queryBar')).result
        .current
    ).toEqual({ supported: true });

    mockServices = {};
    expect(
      renderHook(() => useDatasetFeatureSupport(dataset('acme-logs'), 'dashboard.queryBar')).result
        .current
    ).toEqual({ supported: true });
  });
});
