/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { renderHook, waitFor } from '@testing-library/react';
import { buildPopulatedFieldsQuery, usePopulatedFields } from './use_populated_fields';

const mockFetch = jest.fn();
const mockSetFields = jest.fn();
jest.mock('../../../../../../opensearch_dashboards_react/public', () => ({
  useOpenSearchDashboards: () => ({
    services: {
      data: {
        query: {
          queryString: { getQuery: () => ({ dataset: { id: 'd', type: 'INDEX_PATTERN' } }) },
        },
        search: {
          searchSource: {
            create: async () => ({ setFields: mockSetFields, fetch: mockFetch }),
          },
        },
      },
    },
  }),
}));

const dataset = { id: 'd', title: 'otel-v1-apm-span*' } as any;
const FIELDS = ['attributes.http.response.status_code', 'attributes.http.status_code'];

describe('buildPopulatedFieldsQuery', () => {
  it('counts every field in one stats query', () => {
    expect(buildPopulatedFieldsQuery('spans-*', ['a.b', 'c'])).toBe(
      'source = `spans-*` | stats count(`a.b`) as c0, count(`c`) as c1'
    );
  });
});

describe('usePopulatedFields', () => {
  beforeEach(() => {
    mockFetch.mockReset();
    mockSetFields.mockReset();
  });

  it('is the fields that hold data', async () => {
    mockFetch.mockResolvedValue({ hits: { hits: [{ _source: { c0: 0, c1: 147 } }] } });
    const { result } = renderHook(() => usePopulatedFields(dataset, FIELDS));
    expect(result.current).toBeUndefined();
    await waitFor(() =>
      expect(result.current).toEqual(new Map([['attributes.http.status_code', 147]]))
    );
    expect(mockSetFields.mock.calls[0][0].query).toMatchObject({
      language: 'PPL',
      query: buildPopulatedFieldsQuery(dataset.title, FIELDS),
    });
  });

  it('stays unknown when the query fails, so every name stays on offer', async () => {
    mockFetch.mockRejectedValue(new Error('boom'));
    const { result } = renderHook(() => usePopulatedFields(dataset, FIELDS));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(result.current).toBeUndefined();
  });

  it('asks nothing when there is nothing to tell apart', () => {
    renderHook(() => usePopulatedFields(dataset, []));
    expect(mockFetch).not.toHaveBeenCalled();
  });
});
