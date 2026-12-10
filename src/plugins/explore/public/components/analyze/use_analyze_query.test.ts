/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { act, renderHook } from '@testing-library/react';
import { BehaviorSubject } from 'rxjs';
import { useAnalyzeQuery } from './use_analyze_query';

const mockResult$ = new BehaviorSubject<unknown>(undefined);
const mockLoading$ = new BehaviorSubject<boolean>(false);
const mockCancel = jest.fn();
const mockClear = jest.fn();
const mockSetOpen = jest.fn();
jest.mock('../../../../data/public', () => ({
  getPPLAnalyzeResult$: () => mockResult$,
  getPPLAnalyzeLoading$: () => mockLoading$,
  cancelPPLAnalyze: () => mockCancel(),
  clearPPLAnalyzeResult: () => mockClear(),
  setPPLAnalyzeOpen: (open: boolean) => mockSetOpen(open),
}));
const mockRun = jest.fn();
jest.mock('../../application/utils/languages', () => ({
  runPPLAnalyzeWithSource: (args: unknown) => mockRun(args),
}));

const setup = (enabled = true) =>
  renderHook(() =>
    useAnalyzeQuery({
      enabled,
      query: { query: '| WHERE a = 1', language: 'PPL' } as never,
      http: {} as never,
      timefilter: {} as never,
    })
  );

describe('useAnalyzeQuery', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockResult$.next(undefined);
  });

  it('analyzes the page query on open, and the text it is given instead when there is one', () => {
    const { result } = setup();
    act(() => result.current.toggle());
    expect(mockRun.mock.calls[0][0].query.query).toBe('| WHERE a = 1');
    expect(result.current.isOpen).toBe(true);
    expect(mockSetOpen).toHaveBeenLastCalledWith(true);

    act(() => result.current.close());
    act(() => result.current.toggle('| WHERE b = 2'));
    expect(mockRun.mock.calls[1][0].query.query).toBe('| WHERE b = 2');
  });

  it('closes on the next toggle, cancelling and clearing what was running', () => {
    const { result } = setup();
    act(() => result.current.toggle());
    act(() => result.current.toggle());
    expect(result.current.isOpen).toBe(false);
    expect(mockCancel).toHaveBeenCalled();
    expect(mockClear).toHaveBeenCalled();
    expect(mockSetOpen).toHaveBeenLastCalledWith(false);
  });

  it('refreshes only while open (the run follows the panel)', () => {
    const { result } = setup();
    act(() => result.current.refresh('| WHERE c = 3'));
    expect(mockRun.mock.calls[0][0]).toEqual(expect.objectContaining({ onlyIfOpen: true }));
    expect(mockRun.mock.calls[0][0].query.query).toBe('| WHERE c = 3');
  });

  it('shows the pane only when it is on, open, and has something to show', () => {
    const { result } = setup();
    expect(result.current.isShown).toBe(false);
    act(() => result.current.toggle());
    expect(result.current.isShown).toBe(false);
    act(() => mockResult$.next({ query: 'x', response: {} }));
    expect(result.current.isShown).toBe(true);
  });

  it('shows nothing when the flag is off', () => {
    const { result } = setup(false);
    act(() => result.current.toggle());
    act(() => mockResult$.next({ query: 'x', response: {} }));
    expect(result.current.isShown).toBe(false);
    expect(result.current.isOpen).toBe(false);
  });

  it('cancels and clears when the page is left', () => {
    const { unmount } = setup();
    unmount();
    expect(mockCancel).toHaveBeenCalled();
    expect(mockClear).toHaveBeenCalled();
    expect(mockSetOpen).toHaveBeenLastCalledWith(false);
  });
});
