/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { act, renderHook, waitFor } from '@testing-library/react';
import { Subject } from 'rxjs';
import {
  buildPopulatedFieldsQuery,
  clearPopulatedFieldsCache,
  usePopulatedFields,
} from './use_populated_fields';

const mockFetch = jest.fn();
const mockSetFields = jest.fn();
const mockConvertToDataset = jest.fn();
let mockTime = { from: 'now-15m', to: 'now' };
const timeUpdate$ = new Subject<void>();
const mockServices = {
  data: {
    dataViews: { convertToDataset: (...args: unknown[]) => mockConvertToDataset(...args) },
    query: {
      timefilter: { timefilter: { getTime: () => mockTime, getTimeUpdate$: () => timeUpdate$ } },
    },
    search: {
      searchSource: { create: async () => ({ setFields: mockSetFields, fetch: mockFetch }) },
    },
  },
};
jest.mock('../../../../../../opensearch_dashboards_react/public', () => ({
  useOpenSearchDashboards: () => ({ services: mockServices }),
}));

const dataset = { id: 'd', title: 'otel-v1-apm-span*' } as any;
const FIELDS = ['attributes.http.response.status_code', 'attributes.http.status_code'];
const row = (c0: number, c1: number) => ({ hits: { hits: [{ _source: { c0, c1 } }] } });

describe('buildPopulatedFieldsQuery', () => {
  it('counts every field in one stats query', () => {
    expect(buildPopulatedFieldsQuery('spans-*', ['a.b', 'c'])).toBe(
      'source = `spans-*` | stats count(`a.b`) as c0, count(`c`) as c1'
    );
  });
});

describe('usePopulatedFields', () => {
  let consoleError: jest.SpyInstance;
  beforeEach(() => {
    clearPopulatedFieldsCache();
    mockFetch.mockReset();
    mockSetFields.mockReset();
    mockConvertToDataset.mockReset();
    mockConvertToDataset.mockResolvedValue({
      id: 'd',
      timeFieldName: 'endTime',
      dataSource: { id: 'remote-1' },
    });
    mockTime = { from: 'now-15m', to: 'now' };
    consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => consoleError.mockRestore());

  it('is the fields that hold data, with how much', async () => {
    mockFetch.mockResolvedValue(row(0, 147));
    const { result } = renderHook(() => usePopulatedFields(dataset, FIELDS));
    expect(result.current.populated).toBeUndefined();
    await waitFor(() =>
      expect(result.current.populated).toEqual(new Map([['attributes.http.status_code', 147]]))
    );
    expect(result.current.failed).toBe(false);
  });

  it("counts the dataset's own data source and time field, not the query bar's", async () => {
    mockFetch.mockResolvedValue(row(1, 1));
    const { result } = renderHook(() => usePopulatedFields(dataset, FIELDS));
    await waitFor(() => expect(result.current.populated).toBeDefined());
    expect(mockConvertToDataset).toHaveBeenCalledWith(dataset);
    expect(mockSetFields.mock.calls[0][0]).toMatchObject({
      index: dataset,
      query: {
        language: 'PPL',
        query: buildPopulatedFieldsQuery(dataset.title, FIELDS),
        dataset: { dataSource: { id: 'remote-1' }, timeFieldName: 'endTime' },
      },
    });
  });

  it('reads an empty result as no field holding data', async () => {
    mockFetch.mockResolvedValue(row(0, 0));
    const { result } = renderHook(() => usePopulatedFields(dataset, FIELDS));
    await waitFor(() => expect(result.current.populated).toEqual(new Map()));
  });

  it('fails visibly: logs it and says so, leaving the answer unknown', async () => {
    mockFetch.mockRejectedValue(new Error('boom'));
    const { result } = renderHook(() => usePopulatedFields(dataset, FIELDS));
    await waitFor(() => expect(result.current.failed).toBe(true));
    expect(result.current.populated).toBeUndefined();
    expect(consoleError).toHaveBeenCalled();
  });

  it('treats a response with no row as a failure, not as no data', async () => {
    mockFetch.mockResolvedValue({ hits: { hits: [] } });
    const { result } = renderHook(() => usePopulatedFields(dataset, FIELDS));
    await waitFor(() => expect(result.current.failed).toBe(true));
  });

  it('cancels the count when the builder goes away, and says nothing of it', async () => {
    let signal: AbortSignal | undefined;
    mockFetch.mockImplementation(({ abortSignal }) => {
      signal = abortSignal;
      return new Promise(() => {});
    });
    const { unmount } = renderHook(() => usePopulatedFields(dataset, FIELDS));
    await waitFor(() => expect(signal).toBeDefined());
    expect(signal?.aborted).toBe(false);
    unmount();
    expect(signal?.aborted).toBe(true);
    expect(consoleError).not.toHaveBeenCalled();
  });

  it('counts again, and cancels a count still in flight, when the time range changes', async () => {
    const signals: AbortSignal[] = [];
    mockFetch.mockImplementation(({ abortSignal }) => {
      signals.push(abortSignal);
      return signals.length === 1 ? new Promise(() => {}) : Promise.resolve(row(1, 1));
    });
    renderHook(() => usePopulatedFields(dataset, FIELDS));
    await waitFor(() => expect(signals).toHaveLength(1));
    mockTime = { from: 'now-24h', to: 'now' };
    act(() => timeUpdate$.next());
    await waitFor(() => expect(mockFetch).toHaveBeenCalledTimes(2));
    expect(signals[0].aborted).toBe(true);
  });

  it('keeps the last counts for the same fields while a new count is in flight', async () => {
    mockFetch.mockResolvedValueOnce(row(0, 5)).mockImplementation(() => new Promise(() => {}));
    const { result } = renderHook(() => usePopulatedFields(dataset, FIELDS));
    await waitFor(() => expect(result.current.populated).toBeDefined());
    mockTime = { from: 'now-24h', to: 'now' };
    act(() => timeUpdate$.next());
    await waitFor(() => expect(mockFetch).toHaveBeenCalledTimes(2));
    expect(result.current.populated).toEqual(new Map([['attributes.http.status_code', 5]]));
  });

  it('does not keep the counts of another dataset', async () => {
    mockFetch.mockResolvedValueOnce(row(0, 5)).mockImplementation(() => new Promise(() => {}));
    const { result, rerender } = renderHook(({ ds }) => usePopulatedFields(ds, FIELDS), {
      initialProps: { ds: dataset },
    });
    await waitFor(() => expect(result.current.populated).toBeDefined());
    rerender({ ds: { id: 'other', title: 'other-*' } as any });
    await waitFor(() => expect(result.current.populated).toBeUndefined());
  });

  it('does not cancel a count another builder is still waiting for', async () => {
    const signals: AbortSignal[] = [];
    let release: (value: unknown) => void = () => {};
    mockFetch.mockImplementation(({ abortSignal }) => {
      signals.push(abortSignal);
      return new Promise((resolve) => {
        release = resolve;
      });
    });
    const first = renderHook(() => usePopulatedFields(dataset, FIELDS));
    await waitFor(() => expect(signals).toHaveLength(1));
    const second = renderHook(() => usePopulatedFields(dataset, FIELDS));
    await act(async () => {});
    first.unmount();
    expect(signals[0].aborted).toBe(false);
    act(() => release(row(0, 9)));
    await waitFor(() =>
      expect(second.result.current.populated).toEqual(new Map([['attributes.http.status_code', 9]]))
    );
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it('cancels the count only when the last builder leaves', async () => {
    const signals: AbortSignal[] = [];
    mockFetch.mockImplementation(({ abortSignal }) => {
      signals.push(abortSignal);
      return new Promise(() => {});
    });
    const first = renderHook(() => usePopulatedFields(dataset, FIELDS));
    await waitFor(() => expect(signals).toHaveLength(1));
    const second = renderHook(() => usePopulatedFields(dataset, FIELDS));
    await act(async () => {});
    first.unmount();
    second.unmount();
    expect(signals[0].aborted).toBe(true);
  });

  it('runs a real failure once, not twice', async () => {
    mockFetch.mockRejectedValue(new Error('boom'));
    const { result } = renderHook(() => usePopulatedFields(dataset, FIELDS));
    await waitFor(() => expect(result.current.failed).toBe(true));
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it('shares one count between builders for the same dataset and time range', async () => {
    mockFetch.mockResolvedValue(row(0, 3));
    const first = renderHook(() => usePopulatedFields(dataset, FIELDS));
    await waitFor(() => expect(first.result.current.populated).toBeDefined());
    first.unmount();
    const second = renderHook(() => usePopulatedFields(dataset, FIELDS));
    await waitFor(() => expect(second.result.current.populated).toBeDefined());
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it('does not serve a failed count to the next builder', async () => {
    mockFetch.mockRejectedValueOnce(new Error('boom')).mockResolvedValue(row(0, 3));
    const first = renderHook(() => usePopulatedFields(dataset, FIELDS));
    await waitFor(() => expect(first.result.current.failed).toBe(true));
    first.unmount();
    const second = renderHook(() => usePopulatedFields(dataset, FIELDS));
    await waitFor(() => expect(second.result.current.populated).toBeDefined());
    expect(mockFetch).toHaveBeenCalledTimes(2);
  });

  it('asks nothing when there is nothing to tell apart', () => {
    renderHook(() => usePopulatedFields(dataset, []));
    renderHook(() => usePopulatedFields(undefined, FIELDS));
    expect(mockFetch).not.toHaveBeenCalled();
  });
});
