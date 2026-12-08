/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { renderHook, act } from '@testing-library/react';
import { Provider } from 'react-redux';
import { configureStore } from '@reduxjs/toolkit';
import { useTimeFilter } from './use_time_filter';

// Mock dependencies
jest.mock('react-redux', () => ({
  ...jest.requireActual('react-redux'),
  useDispatch: jest.fn(),
}));

jest.mock('../../../../../../opensearch_dashboards_react/public', () => ({
  useOpenSearchDashboards: jest.fn(),
}));

jest.mock('../../../../application/utils/state_management/slices', () => ({
  clearResults: jest.fn(),
  clearQueryStatusMap: jest.fn(),
  setIsQueryEditorDirty: jest.fn((dirty: boolean) => ({ type: 'SET_DIRTY', payload: dirty })),
}));

jest.mock('../../../../application/utils/state_management/actions/query_actions', () => ({
  executeQueries: jest.fn(),
  supersedeAllActiveQueries: jest.fn(),
}));

import { useDispatch } from 'react-redux';
import { useOpenSearchDashboards } from '../../../../../../opensearch_dashboards_react/public';
import {
  clearResults,
  clearQueryStatusMap,
} from '../../../../application/utils/state_management/slices';
import {
  executeQueries,
  supersedeAllActiveQueries,
} from '../../../../application/utils/state_management/actions/query_actions';

const mockUseDispatch = useDispatch as jest.MockedFunction<typeof useDispatch>;
const mockUseOpenSearchDashboards = useOpenSearchDashboards as jest.MockedFunction<
  typeof useOpenSearchDashboards
>;
const mockClearResults = clearResults as jest.MockedFunction<typeof clearResults>;
const mockClearQueryStatusMap = clearQueryStatusMap as jest.MockedFunction<
  typeof clearQueryStatusMap
>;
const mockExecuteQueries = executeQueries as jest.MockedFunction<typeof executeQueries>;

describe('useTimeFilter', () => {
  let mockDispatch: jest.Mock;
  let mockTimeFilter: any;
  let mockServices: any;

  beforeEach(() => {
    mockDispatch = jest.fn();
    mockTimeFilter = {
      setTime: jest.fn(),
      setRefreshInterval: jest.fn(),
    };
    mockServices = {
      data: {
        query: {
          timefilter: {
            timefilter: mockTimeFilter,
          },
        },
      },
    };

    mockUseDispatch.mockReturnValue(mockDispatch);
    mockUseOpenSearchDashboards.mockReturnValue({ services: mockServices } as any);
    mockClearResults.mockReturnValue({ type: 'CLEAR_RESULTS' } as any);
    mockClearQueryStatusMap.mockReturnValue({ type: 'CLEAR_QUERY_STATUS_MAP' } as any);
    mockExecuteQueries.mockReturnValue({ type: 'EXECUTE_QUERIES' } as any);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  const renderUseTimeFilter = () => {
    const store = configureStore({
      reducer: () => ({}),
    });

    return renderHook(() => useTimeFilter(), {
      wrapper: ({ children }) => <Provider store={store}>{children}</Provider>,
    });
  };

  it('should return timeFilter, handleTimeChange, and handleRefreshChange', () => {
    const { result } = renderUseTimeFilter();

    expect(result.current).toEqual({
      timeFilter: mockTimeFilter,
      handleTimeChange: expect.any(Function),
      handleRefreshChange: expect.any(Function),
    });
  });

  it('should return timeFilter from services', () => {
    const { result } = renderUseTimeFilter();

    expect(result.current.timeFilter).toBe(mockTimeFilter);
  });

  describe('handleTimeChange', () => {
    it('should update timeFilter with new time range', () => {
      const { result } = renderUseTimeFilter();
      const timeChangeProps = {
        start: '2023-01-01T00:00:00Z',
        end: '2023-01-02T00:00:00Z',
        isQuickSelection: false,
        isInvalid: false,
      };

      act(() => {
        result.current.handleTimeChange(timeChangeProps);
      });

      expect(mockTimeFilter.setTime).toHaveBeenCalledWith({
        from: '2023-01-01T00:00:00Z',
        to: '2023-01-02T00:00:00Z',
      });
    });

    describe('when isQuickSelection is true', () => {
      it('should clear results and execute queries', () => {
        const { result } = renderUseTimeFilter();
        const timeChangeProps = {
          start: '2023-01-01T00:00:00Z',
          end: '2023-01-02T00:00:00Z',
          isQuickSelection: true,
          isInvalid: false,
        };

        act(() => {
          result.current.handleTimeChange(timeChangeProps);
        });

        expect(mockClearResults).toHaveBeenCalled();
        expect(mockDispatch).toHaveBeenCalledWith({ type: 'CLEAR_RESULTS' });
        expect(mockClearQueryStatusMap).toHaveBeenCalled();
        expect(mockDispatch).toHaveBeenCalledWith({ type: 'CLEAR_QUERY_STATUS_MAP' });
        expect(mockExecuteQueries).toHaveBeenCalledWith({ services: mockServices });
        expect(mockDispatch).toHaveBeenCalledWith({ type: 'EXECUTE_QUERIES' });
      });

      it('should still update timeFilter when isQuickSelection is true', () => {
        const { result } = renderUseTimeFilter();
        const timeChangeProps = {
          start: '2023-01-01T00:00:00Z',
          end: '2023-01-02T00:00:00Z',
          isQuickSelection: true,
          isInvalid: true,
        };

        act(() => {
          result.current.handleTimeChange(timeChangeProps);
        });

        expect(mockTimeFilter.setTime).toHaveBeenCalledWith({
          from: '2023-01-01T00:00:00Z',
          to: '2023-01-02T00:00:00Z',
        });
      });
    });

    describe('when isQuickSelection is false', () => {
      it('should not clear results or execute queries', () => {
        const { result } = renderUseTimeFilter();
        const timeChangeProps = {
          start: '2023-01-01T00:00:00Z',
          end: '2023-01-02T00:00:00Z',
          isQuickSelection: false,
          isInvalid: false,
        };

        act(() => {
          result.current.handleTimeChange(timeChangeProps);
        });

        expect(mockClearResults).not.toHaveBeenCalled();
        expect(mockClearQueryStatusMap).not.toHaveBeenCalled();
        expect(mockExecuteQueries).not.toHaveBeenCalled();
        expect(mockDispatch).toHaveBeenCalledTimes(0);
      });
    });
  });

  describe('handleRefreshChange', () => {
    it('should update timeFilter with new refresh interval', () => {
      const { result } = renderUseTimeFilter();
      const refreshChangeProps = {
        isPaused: false,
        refreshInterval: 5000,
      };

      act(() => {
        result.current.handleRefreshChange(refreshChangeProps);
      });

      expect(mockTimeFilter.setRefreshInterval).toHaveBeenCalledWith({
        pause: false,
        value: 5000,
      });
    });

    it('should handle paused refresh interval', () => {
      const { result } = renderUseTimeFilter();
      const refreshChangeProps = {
        isPaused: true,
        refreshInterval: 10000,
      };

      act(() => {
        result.current.handleRefreshChange(refreshChangeProps);
      });

      expect(mockTimeFilter.setRefreshInterval).toHaveBeenCalledWith({
        pause: true,
        value: 10000,
      });
    });

    it('should not call timeFilter.setRefreshInterval when timeFilter is null', () => {
      mockServices.data.query.timefilter.timefilter = null;
      const { result } = renderUseTimeFilter();
      const refreshChangeProps = {
        isPaused: false,
        refreshInterval: 5000,
      };

      act(() => {
        result.current.handleRefreshChange(refreshChangeProps);
      });

      expect(mockTimeFilter.setRefreshInterval).not.toHaveBeenCalled();
    });
  });

  describe('for a dataset type that requires an explicit Run', () => {
    beforeEach(() => {
      mockServices.data.query.queryString = {
        getQuery: () => ({ dataset: { id: 'd', title: 'd', type: 'EXPLICIT_RUN_TYPE' } }),
        getDatasetService: () => ({
          getType: () => ({ meta: { requiresExplicitRun: true } }),
        }),
      };
    });

    it('still runs a quick selection the user picks', () => {
      const { result } = renderUseTimeFilter();

      act(() => {
        result.current.handleTimeChange({
          start: 'now-1h',
          end: 'now',
          isQuickSelection: true,
          isInvalid: false,
        });
      });

      expect(mockExecuteQueries).toHaveBeenCalled();
    });

    it('stages a recent query instead of running it', () => {
      const { result } = renderUseTimeFilter();

      act(() => {
        result.current.handleTimeChange(
          {
            start: 'now-1h',
            end: 'now',
            isQuickSelection: true,
            isInvalid: false,
          },
          { fromRecentQuery: true }
        );
      });

      expect(mockTimeFilter.setTime).toHaveBeenCalledWith({ from: 'now-1h', to: 'now' });
      expect(mockExecuteQueries).not.toHaveBeenCalled();
      expect(mockClearResults).toHaveBeenCalled();
      expect(mockDispatch).toHaveBeenCalledWith({ type: 'SET_DIRTY', payload: true });
      // A query still running is stopped before the results are cleared.
      expect(supersedeAllActiveQueries).toHaveBeenCalled();
    });
  });
});
