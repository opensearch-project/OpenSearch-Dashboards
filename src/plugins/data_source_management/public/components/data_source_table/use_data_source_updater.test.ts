/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { renderHook } from '@testing-library/react';
import { useDataSourceUpdater } from './use_data_source_updater';
import { DEFAULT_DATA_SOURCE_UI_SETTINGS_ID } from '../constants';
import { UiSettingScope } from '../../../../../core/public';

describe('useDataSourceUpdater', () => {
  const mockFetchDataSources = jest.fn();
  const mockUiSettings = {
    set: jest.fn(),
  };
  const mockLoadDefaultDataSourceId = jest.fn();
  const mockNotifications = {
    toasts: {
      addWarning: jest.fn(),
    },
  };

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('should set first data source as default when no default has been set (null)', async () => {
    const mockDataSources = [{ id: 'ds1' }];
    mockFetchDataSources.mockResolvedValue(mockDataSources);

    const { result } = renderHook(() =>
      useDataSourceUpdater({
        fetchDataSources: mockFetchDataSources,
        defaultDataSourceIdRef: { current: null },
        uiSettings: mockUiSettings as any,
        loadDefaultDataSourceId: mockLoadDefaultDataSourceId,
        currentWorkspace: null,
        notifications: mockNotifications as any,
      })
    );

    await result.current.handleDataSourceUpdated();

    expect(mockUiSettings.set).toHaveBeenCalledWith(
      DEFAULT_DATA_SOURCE_UI_SETTINGS_ID,
      'ds1',
      UiSettingScope.GLOBAL
    );
  });

  it('should set first data source as default when the stored default is undefined', async () => {
    // getUserProvidedWithScope resolves to undefined when the setting was never stored
    mockFetchDataSources.mockResolvedValue([{ id: 'ds1' }]);

    const { result } = renderHook(() =>
      useDataSourceUpdater({
        fetchDataSources: mockFetchDataSources,
        defaultDataSourceIdRef: { current: undefined as unknown as null },
        uiSettings: mockUiSettings as any,
        loadDefaultDataSourceId: mockLoadDefaultDataSourceId,
        currentWorkspace: null,
        notifications: mockNotifications as any,
      })
    );

    await result.current.handleDataSourceUpdated();

    expect(mockUiSettings.set).toHaveBeenCalledWith(
      DEFAULT_DATA_SOURCE_UI_SETTINGS_ID,
      'ds1',
      UiSettingScope.GLOBAL
    );
  });

  it('should not overwrite an explicit Local cluster default (empty string)', async () => {
    // Local cluster is represented by the empty string id. It is a deliberate choice, not "unset".
    mockFetchDataSources.mockResolvedValue([{ id: 'ds1' }]);

    const { result } = renderHook(() =>
      useDataSourceUpdater({
        fetchDataSources: mockFetchDataSources,
        defaultDataSourceIdRef: { current: '' },
        uiSettings: mockUiSettings as any,
        loadDefaultDataSourceId: mockLoadDefaultDataSourceId,
        currentWorkspace: null,
        notifications: mockNotifications as any,
      })
    );

    await result.current.handleDataSourceUpdated();

    expect(mockUiSettings.set).not.toHaveBeenCalled();
    expect(mockLoadDefaultDataSourceId).not.toHaveBeenCalled();
  });

  it('should not set default when default already exists', async () => {
    const mockDataSources = [{ id: 'ds1' }];
    mockFetchDataSources.mockResolvedValue(mockDataSources);

    const { result } = renderHook(() =>
      useDataSourceUpdater({
        fetchDataSources: mockFetchDataSources,
        defaultDataSourceIdRef: { current: 'existing-ds' },
        uiSettings: mockUiSettings as any,
        loadDefaultDataSourceId: mockLoadDefaultDataSourceId,
        currentWorkspace: null,
        notifications: mockNotifications as any,
      })
    );

    await result.current.handleDataSourceUpdated();

    expect(mockUiSettings.set).not.toHaveBeenCalled();
  });

  it('should not set default when no data sources available', async () => {
    mockFetchDataSources.mockResolvedValue([]);

    const { result } = renderHook(() =>
      useDataSourceUpdater({
        fetchDataSources: mockFetchDataSources,
        defaultDataSourceIdRef: { current: null },
        uiSettings: mockUiSettings as any,
        loadDefaultDataSourceId: mockLoadDefaultDataSourceId,
        currentWorkspace: null,
        notifications: mockNotifications as any,
      })
    );

    await result.current.handleDataSourceUpdated();

    expect(mockUiSettings.set).not.toHaveBeenCalled();
  });

  it('should show warning when error occurs', async () => {
    const error = new Error('Fetch failed');
    mockFetchDataSources.mockRejectedValue(error);

    const { result } = renderHook(() =>
      useDataSourceUpdater({
        fetchDataSources: mockFetchDataSources,
        defaultDataSourceIdRef: { current: null },
        uiSettings: mockUiSettings as any,
        loadDefaultDataSourceId: mockLoadDefaultDataSourceId,
        currentWorkspace: null,
        notifications: mockNotifications as any,
      })
    );

    await result.current.handleDataSourceUpdated();

    expect(mockNotifications.toasts.addWarning).toHaveBeenCalledWith('Fetch failed');
  });
});
