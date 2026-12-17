/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { renderHook } from '@testing-library/react';
import { act } from 'react';
import { ExploreFlavor } from '../../../../common';
import { useOpenSearchDashboards } from '../../../../../opensearch_dashboards_react/public';
import {
  SourceTypeDefinition,
  SourceTypeRegistryService,
  setSourceTypeRegistry,
} from '../../../services/source_type_registry';
import { QueryExecutionStatus } from '../../utils/state_management/types';
import { useEditorOperations } from './use_editor_operations';
import { useQueryBuilderState } from './use_query_builder_state';
import { useSwitchSourceType } from './use_switch_source_type';

jest.mock('../../../../../opensearch_dashboards_react/public', () => ({
  ...jest.requireActual('../../../../../opensearch_dashboards_react/public'),
  useOpenSearchDashboards: jest.fn(),
}));
jest.mock('./use_query_builder_state', () => ({ useQueryBuilderState: jest.fn() }));
jest.mock('./use_editor_operations', () => ({ useEditorOperations: jest.fn() }));

// A dataset type that requires an explicit Run, with two languages.
const TARGET = { id: 'fake::east', title: 'east', type: 'FAKE', language: 'FakeQL' };

describe('useSwitchSourceType', () => {
  let queryBuilder: any;
  let services: any;
  let cacheDataset: jest.Mock;
  let clearEditor: jest.Mock;
  let focusEditor: jest.Mock;

  const source = (overrides: Partial<SourceTypeDefinition> = {}): SourceTypeDefinition => ({
    id: 'fake',
    label: 'Fake source',
    datasetTypes: ['FAKE'],
    flavors: [ExploreFlavor.Metrics],
    resolveDefaultDataset: jest.fn(async () => TARGET),
    languageSettings: { FakeQL: {}, OtherQL: {} },
    ...overrides,
  });

  beforeEach(() => {
    jest.useFakeTimers();
    setSourceTypeRegistry(new SourceTypeRegistryService());
    cacheDataset = jest.fn(async () => undefined);
    clearEditor = jest.fn();
    focusEditor = jest.fn();
    queryBuilder = {
      queryState$: { getValue: () => ({ query: 'source = logs', language: 'PPL' }) },
      updateQueryState: jest.fn(),
      updateQueryEditorState: jest.fn(),
      clearResultState: jest.fn(),
      executeQuery: jest.fn(),
      onQueryExecutionSubmit: jest.fn(),
    };
    services = {
      uiSettings: {},
      savedObjects: {},
      http: {},
      notifications: { toasts: { addWarning: jest.fn(), addError: jest.fn() } },
      data: {
        query: {
          queryString: {
            getDatasetService: () => ({
              cacheDataset,
              getType: (type: string) =>
                type === 'FAKE'
                  ? {
                      meta: { requiresExplicitRun: true },
                      supportedLanguages: () => ['OtherQL', 'FakeQL'],
                    }
                  : undefined,
            }),
          },
        },
      },
    };
    (useOpenSearchDashboards as jest.Mock).mockReturnValue({ services });
    (useQueryBuilderState as jest.Mock).mockReturnValue({ queryBuilder });
    (useEditorOperations as jest.Mock).mockReturnValue({ clearEditor, focusEditor });
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  const switchTo = async (sourceType: SourceTypeDefinition) => {
    const { result } = renderHook(() => useSwitchSourceType());
    await act(async () => {
      await result.current(sourceType);
    });
  };

  it("opens the source's default dataset in its language with an empty editor", async () => {
    const sourceType = source();
    await switchTo(sourceType);

    // On the flavor where the source's results chart (Metrics shows the Visualization tab).
    expect(sourceType.resolveDefaultDataset).toHaveBeenCalledWith({
      data: services.data,
      flavor: ExploreFlavor.Metrics,
    });
    expect(cacheDataset).toHaveBeenCalledWith(
      TARGET,
      expect.objectContaining({ data: services.data, http: services.http }),
      false,
      undefined
    );
    expect(clearEditor).toHaveBeenCalled();
    // Strict: the previous language's options (e.g. a PromQL step) are reset, not left out.
    expect(queryBuilder.updateQueryState).toHaveBeenCalledTimes(1);
    expect(queryBuilder.updateQueryState.mock.calls[0][0]).toStrictEqual({
      query: '',
      language: 'FakeQL',
      dataset: TARGET,
      queryOptions: undefined,
    });
    // No results until Run: the previous source's results aren't this source's.
    expect(queryBuilder.clearResultState).toHaveBeenCalled();
    expect(queryBuilder.updateQueryEditorState).toHaveBeenCalledWith({
      languageType: 'FakeQL',
      isQueryEditorDirty: true,
      queryStatus: expect.objectContaining({ status: QueryExecutionStatus.UNINITIALIZED }),
    });
    // The dataset before the language: the language change resolves its dataset from it.
    expect(queryBuilder.updateQueryState.mock.invocationCallOrder[0]).toBeLessThan(
      queryBuilder.updateQueryEditorState.mock.invocationCallOrder[0]
    );
    jest.advanceTimersByTime(100);
    expect(focusEditor).toHaveBeenCalledWith(true);
  });

  it('runs nothing: the editor runs a query only on Run or Refresh', async () => {
    await switchTo(source());
    jest.runAllTimers();
    expect(queryBuilder.executeQuery).not.toHaveBeenCalled();
    expect(queryBuilder.onQueryExecutionSubmit).not.toHaveBeenCalled();
  });

  it("uses the type's first language for a dataset without one it runs", async () => {
    const withoutLanguage = { ...TARGET, language: undefined };
    await switchTo(source({ resolveDefaultDataset: async () => withoutLanguage }));
    expect(queryBuilder.updateQueryState).toHaveBeenCalledWith(
      expect.objectContaining({ language: 'OtherQL', dataset: withoutLanguage })
    );

    queryBuilder.updateQueryState.mockClear();
    const unsupported = { ...TARGET, language: 'PPL' };
    await switchTo(source({ resolveDefaultDataset: async () => unsupported }));
    expect(queryBuilder.updateQueryState).toHaveBeenCalledWith(
      expect.objectContaining({ language: 'OtherQL' })
    );
  });

  it("says why and keeps the editor as it is when the dataset can't be cached", async () => {
    const error = new Error('no view');
    cacheDataset.mockRejectedValue(error);
    await switchTo(source());
    expect(services.notifications.toasts.addError).toHaveBeenCalledWith(error, {
      title: 'Could not switch source type',
    });
    expect(queryBuilder.updateQueryState).not.toHaveBeenCalled();
    expect(queryBuilder.updateQueryEditorState).not.toHaveBeenCalled();
    expect(queryBuilder.clearResultState).not.toHaveBeenCalled();
    expect(clearEditor).not.toHaveBeenCalled();
  });

  it('cancels the pending editor focus on unmount', async () => {
    const { result, unmount } = renderHook(() => useSwitchSourceType());
    await act(async () => {
      await result.current(source());
    });
    unmount();
    jest.runAllTimers();
    expect(focusEditor).not.toHaveBeenCalled();
  });

  it('warns and keeps the editor as it is when the source has nothing to open', async () => {
    await switchTo(source({ resolveDefaultDataset: async () => undefined }));
    expect(services.notifications.toasts.addWarning).toHaveBeenCalledWith({
      title: 'No Fake source dataset found to query',
    });
    expect(queryBuilder.updateQueryState).not.toHaveBeenCalled();
    expect(queryBuilder.updateQueryEditorState).not.toHaveBeenCalled();
    expect(queryBuilder.clearResultState).not.toHaveBeenCalled();
    expect(clearEditor).not.toHaveBeenCalled();
  });

  it("shows the source's reason when it can't open a dataset", async () => {
    const error = new Error('throttled');
    await switchTo(
      source({
        resolveDefaultDataset: async () => {
          throw error;
        },
      })
    );
    expect(services.notifications.toasts.addError).toHaveBeenCalledWith(error, {
      title: 'Could not switch source type',
    });
    expect(queryBuilder.updateQueryState).not.toHaveBeenCalled();
  });

  it('opens a source with no languages of its own on its first flavor', async () => {
    const sourceType = source({ flavors: undefined, languageSettings: undefined });
    await switchTo(sourceType);
    expect(sourceType.resolveDefaultDataset).toHaveBeenCalledWith({
      data: services.data,
      flavor: ExploreFlavor.Logs,
    });
  });
});
