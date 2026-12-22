/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { SaveQueryButton } from './save_query_button';

// The saved queries flyout, reduced to the two calls this button hands it.
let flyoutProps: any;
jest.mock('../../../../../data/public', () => ({
  // Explore's state slices read the query status enum from here.
  ResultStatus: jest.requireActual(
    '../../../../../data/public/query/query_string/language_service/lib/query_result'
  ).ResultStatus,
  SavedQueryManagementComponent: (props: any) => {
    flyoutProps = props;
    return null;
  },
}));

const mockServices: any = {};
jest.mock('../../../../../opensearch_dashboards_react/public', () => ({
  useOpenSearchDashboards: () => ({ services: mockServices }),
}));

const mockQueryBuilder: any = {};
let mockQueryState: any;
jest.mock('../hooks/use_query_builder_state', () => ({
  useQueryBuilderState: () => ({
    queryBuilder: mockQueryBuilder,
    queryEditorState: { editorMode: 'query' },
    queryState: mockQueryState,
  }),
}));

const mockSetEditorText = jest.fn();
jest.mock('../hooks/use_editor_operations', () => ({
  useEditorOperations: () => ({ getEditorRef: () => null, setEditorText: mockSetEditorText }),
}));

// Two datasets of a type that requires an explicit Run (two selections of one source), and an
// index pattern.
const SELECTION = {
  id: 'source::r1::group-a,group-b',
  title: 'group-a, group-b',
  type: 'EXPLICIT_RUN_TYPE',
  language: 'FakeQL',
};
const OTHER_SELECTION = { ...SELECTION, id: 'source::r1::group-c', title: 'group-c' };
const INDEX_PATTERN = { id: 'test-dataset', title: 'test-dataset', type: 'INDEX_PATTERN' };

const savedQueryWith = (query: Record<string, unknown>, id = 'saved-id') => ({
  id,
  attributes: { title: 'My query', description: '', query },
});

describe('in-context SaveQueryButton: the dataset of a saved query', () => {
  let currentDataset: any;

  beforeEach(() => {
    flyoutProps = undefined;
    mockSetEditorText.mockReset();
    currentDataset = OTHER_SELECTION;
    mockQueryState = { query: 'fields @message', language: 'FakeQL', dataset: currentDataset };
    mockQueryBuilder.queryState$ = { getValue: () => ({ dataset: currentDataset }) };
    mockQueryBuilder.updateQueryState = jest.fn();
    mockQueryBuilder.updateQueryEditorState = jest.fn();
    Object.assign(mockServices, {
      capabilities: { explore: { saveQuery: true } },
      notifications: { toasts: { addSuccess: jest.fn(), addDanger: jest.fn() } },
      data: {
        query: {
          savedQueries: {
            // Also read when the loaded query's id changes, to show it in the flyout.
            getSavedQuery: jest.fn().mockResolvedValue(undefined),
            saveQuery: jest.fn().mockResolvedValue({ id: 'saved-id' }),
          },
          timefilter: { timefilter: { getTime: jest.fn(), getRefreshInterval: jest.fn() } },
          queryString: {
            getDatasetService: () => ({
              getType: (type: string) =>
                type === 'EXPLICIT_RUN_TYPE'
                  ? { meta: { requiresExplicitRun: true }, supportedLanguages: () => ['FakeQL'] }
                  : type === 'INDEX_PATTERN'
                    ? { meta: {}, supportedLanguages: () => ['PPL', 'SQL'] }
                    : undefined,
            }),
          },
        },
      },
    });
  });

  // The flyout renders inside the button's popover.
  const renderOpen = () => {
    render(<SaveQueryButton />);
    fireEvent.click(screen.getByTestId('queryPanelFooterSaveQueryButton'));
  };

  const save = async () => {
    renderOpen();
    await act(async () => {
      await flyoutProps.saveQuery({ title: 'My query', description: '' }, false);
    });
    return mockServices.data.query.savedQueries.saveQuery.mock.calls[0][0].query;
  };

  const load = (savedQuery: any) => {
    renderOpen();
    return act(async () => {
      await flyoutProps.onLoad(savedQuery);
    });
  };

  it('is not saved for an index pattern', async () => {
    mockQueryState = { query: 'source = logs', language: 'PPL', dataset: INDEX_PATTERN };
    expect(await save()).not.toHaveProperty('dataset');
  });

  it('is saved for another dataset type, with the fields the saved query mapping has', async () => {
    mockQueryState = {
      query: 'stats count(*) by level',
      language: 'FakeQL',
      dataset: {
        ...SELECTION,
        signalType: 'logs',
        displayName: 'Two selections',
        dataSource: {
          id: 'conn',
          title: 'My connection',
          type: 'MY_SOURCE',
          version: '',
          meta: { name: 'conn', sessionId: 's1', region: 'r1' },
        },
      },
    };
    expect((await save()).dataset).toEqual({
      ...SELECTION,
      dataSource: { id: 'conn', title: 'My connection', type: 'MY_SOURCE', meta: { name: 'conn' } },
    });
  });

  it('is switched to on load when it is another dataset', async () => {
    const stored = savedQueryWith({
      query: 'stats count(*)',
      language: 'FakeQL',
      dataset: SELECTION,
    });
    mockServices.data.query.savedQueries.getSavedQuery.mockResolvedValue(stored);
    await load(stored);

    expect(mockQueryBuilder.updateQueryState).toHaveBeenCalledWith(
      expect.objectContaining({ query: 'stats count(*)', dataset: SELECTION })
    );
    expect(mockSetEditorText).toHaveBeenCalledWith('stats count(*)');
  });

  it('keeps the dataset on screen when the stored one is the same, with all its fields', async () => {
    // The stored copy holds only the fields the saved query mapping has.
    currentDataset = { ...SELECTION, signalType: 'logs', displayName: 'Two selections' };
    const stored = savedQueryWith({
      query: 'stats count(*)',
      language: 'FakeQL',
      dataset: SELECTION,
    });
    mockServices.data.query.savedQueries.getSavedQuery.mockResolvedValue(stored);
    await load(stored);

    expect(mockQueryBuilder.updateQueryState).toHaveBeenCalledWith(
      expect.objectContaining({ dataset: currentDataset })
    );
  });

  it('loads a query saved without a dataset on the dataset on screen', async () => {
    const stored = savedQueryWith({ query: 'fields @message', language: 'FakeQL' });
    mockServices.data.query.savedQueries.getSavedQuery.mockResolvedValue(stored);
    await load(stored);

    expect(mockQueryBuilder.updateQueryState).toHaveBeenCalledWith(
      expect.objectContaining({ dataset: OTHER_SELECTION })
    );
  });

  // A load reads the saved object first, so a second pick can resolve before the first.
  it('applies only the latest pick when two loads resolve out of order', async () => {
    let resolveFirst: (value: unknown) => void = () => undefined;
    const first = savedQueryWith(
      { query: 'first pick', language: 'FakeQL', dataset: SELECTION },
      'a'
    );
    const second = savedQueryWith({ query: 'second pick', language: 'FakeQL' }, 'b');
    mockServices.data.query.savedQueries.getSavedQuery
      .mockImplementationOnce(() => new Promise((resolve) => (resolveFirst = resolve)))
      .mockResolvedValueOnce(second);
    renderOpen();
    let firstLoad: Promise<void> = Promise.resolve();
    await act(async () => {
      firstLoad = flyoutProps.onLoad(first);
      await flyoutProps.onLoad(second);
    });
    await waitFor(() => expect(mockQueryBuilder.updateQueryState).toHaveBeenCalledTimes(1));

    await act(async () => {
      resolveFirst(first);
      await firstLoad;
    });
    expect(mockQueryBuilder.updateQueryState).toHaveBeenCalledTimes(1);
    expect(mockQueryBuilder.updateQueryState).toHaveBeenCalledWith(
      expect.objectContaining({ query: 'second pick' })
    );
    expect(mockSetEditorText).not.toHaveBeenCalledWith('first pick');
  });
});
