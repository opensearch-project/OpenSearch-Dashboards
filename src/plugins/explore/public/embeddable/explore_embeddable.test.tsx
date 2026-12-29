/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { act } from '@testing-library/react';
import { BehaviorSubject, Subject } from 'rxjs';
import { skip } from 'rxjs/operators';
import { ExploreEmbeddable, getCrosshairGroup } from './explore_embeddable';
import { ExploreEmbeddableComponent } from './explore_embeddable_component';
import { ExploreInput } from './types';
import { EXPLORE_EMBEDDABLE_TYPE } from './constants';
import { discoverPluginMock } from '../application/legacy/discover/mocks';
import { visualizationRegistry } from '../components/visualizations/visualization_registry';
import { VisFieldType } from '../components/visualizations/types';
import { Container, ContainerInput, EmbeddableInput } from '../../../embeddable/public';
import { IVariableInterpolationService } from '../../../dashboard/public';
import { getServices } from '../application/legacy/discover/opensearch_dashboards_services';

// Mock react-dom/client
const mockUnmount = jest.fn();
const mockRender = jest.fn();
const mockRoot = {
  render: mockRender,
  unmount: mockUnmount,
};

jest.mock('react-dom/client', () => ({
  createRoot: jest.fn(() => mockRoot),
}));

// Mock the ExploreEmbeddableComponent
jest.mock('./explore_embeddable_component', () => ({
  ExploreEmbeddableComponent: jest.fn(() => null),
}));

// Mock the PanelDataService singleton so fetch()/destroy() interactions with the
// shared panel-data store can be asserted directly, without depending on whether
// PanelDataService.init() was called (getInstance() now safely returns null when
// uninitialized, e.g. when contextProvider is disabled).
jest.mock('./panel_data_service', () => {
  const mockPanelDataInstance = {
    setPanelData: jest.fn(),
    removePanelData: jest.fn(),
  };
  return {
    PanelDataService: {
      getInstance: jest.fn(() => mockPanelDataInstance),
      init: jest.fn(),
    },
  };
});

describe('getCrosshairGroup', () => {
  it('returns no group when shared crosshair is disabled', () => {
    expect(getCrosshairGroup(false, 'dashboard-123')).toBeUndefined();
  });

  it('uses the container id when shared crosshair is enabled', () => {
    expect(getCrosshairGroup(true, 'dashboard-123')).toBe('dashboard-123');
  });

  it('uses the static id for an unsaved dashboard', () => {
    expect(getCrosshairGroup(true, '')).toBe('dashboard-unsaved');
  });
});

// Mock the services
jest.mock('../application/legacy/discover/opensearch_dashboards_services', () => {
  const mockTimefilter = {
    getAutoRefreshFetch$: jest.fn().mockReturnValue({
      subscribe: jest.fn().mockReturnValue({
        unsubscribe: jest.fn(),
      }),
    }),
  };

  return {
    getServices: jest.fn(() => ({
      timefilter: mockTimefilter,
      uiSettings: {
        get: jest.fn().mockImplementation((key) => {
          if (key === 'doc_table:hideTimeColumn') {
            return false;
          }
          return 500;
        }),
      },
    })),
    getRequestInspectorStats: jest.fn(),
    getResponseInspectorStats: jest.fn(),
  };
});

// Mock the getVisualizationType function
jest.mock('../components/visualizations/utils/use_visualization_types', () => ({
  getVisualizationType: jest.fn().mockReturnValue({
    transformedData: [],
    numericalColumns: [],
    categoricalColumns: [],
    dateColumns: [],
  }),
}));

// Mock the visualization container utils
jest.mock('../components/visualizations/visualization_builder_utils', () => ({
  convertStringsToMappings: jest.fn().mockReturnValue({}),
  isValidMapping: jest.fn().mockReturnValue(true),
  findRuleByIndex: jest.fn().mockReturnValue({
    toExpression: jest.fn(),
  }),
  adaptLegacyData: jest.fn().mockReturnValue({ useThresholdColor: true }),
  getColumnsByAxesMapping: jest.fn().mockReturnValue({
    numericalColumns: [],
    categoricalColumns: [],
    dateColumns: [],
  }),
}));

/**
 * A lightweight Container subclass that mimics DashboardContainer's variable
 * services for testing ExploreEmbeddable as a child. This follows the same
 * pattern as HelloWorldContainer / FilterableContainer in the embeddable
 * test_samples, providing a real parent-child input propagation chain.
 */
interface TestContainerInput extends ContainerInput {
  filters?: any[];
  query?: any;
  timeRange?: any;
  isVisible?: boolean;
}

class TestDashboardContainer extends Container<{}, TestContainerInput> {
  public readonly type = 'TEST_DASHBOARD_CONTAINER';
  public readonly variables$ = new BehaviorSubject<any[]>([]);
  public readonly variableInterpolationService: IVariableInterpolationService;
  public readonly variableService: {
    getVariables$: () => BehaviorSubject<any[]>;
  };

  constructor(
    input: TestContainerInput,
    interpolationService?: Partial<IVariableInterpolationService>
  ) {
    super(input, { embeddableLoaded: {} }, () => undefined as any);

    this.variableInterpolationService = {
      hasVariables: jest.fn().mockReturnValue(false),
      interpolate: jest.fn((q: string) => q),
      getCurrentValues: jest.fn().mockReturnValue({}),
      getVariables: jest.fn().mockReturnValue([]),
      ...interpolationService,
    };

    this.variableService = {
      getVariables$: () => this.variables$,
    };
  }

  public getInheritedInput(id: string) {
    return {
      id,
      filters: this.input.filters,
      query: this.input.query,
      timeRange: this.input.timeRange,
      isVisible: this.input.isVisible,
    } as Partial<EmbeddableInput>;
  }

  public render() {}
}

/**
 * Factory helper: creates a TestDashboardContainer with a panel slot for the
 * embeddable and returns the container + a reference to the variables$ subject.
 */
function createTestContainer(
  embeddableId: string,
  containerInput: Partial<TestContainerInput> = {},
  interpolationService?: Partial<IVariableInterpolationService>
) {
  const container = new TestDashboardContainer(
    {
      id: 'dashboard-1',
      panels: {
        [embeddableId]: {
          type: EXPLORE_EMBEDDABLE_TYPE,
          explicitInput: { id: embeddableId },
        },
      },
      ...containerInput,
    },
    interpolationService
  );
  return container;
}

function createMockServices() {
  const mockServices = discoverPluginMock.createExploreServicesMock();
  mockServices.data.query.queryString.getLanguageService = jest.fn().mockReturnValue({
    getLanguage: jest.fn().mockReturnValue({
      fields: { formatter: jest.fn() },
    }),
  });
  mockServices.uiSettings.get = jest.fn().mockImplementation((key) => {
    if (key === 'doc_table:hideTimeColumn') return false;
    return 500;
  });
  return mockServices;
}

function createMockSearchSource(overrides: any = {}) {
  const indexPattern = {
    id: 'test-index',
    getFieldByName: jest.fn((name: string) => ({ name, sortable: true })),
    fields: {
      getByName: jest.fn((name: string) => ({ name })),
    },
  };
  const base: any = {
    setField: jest.fn().mockReturnThis(),
    setFields: jest.fn().mockReturnThis(),
    setParent: jest.fn().mockReturnThis(),
    getField: jest.fn((field) => {
      if (field === 'index') return indexPattern;
      if (field === 'query') return { query: 'test', language: 'PPL' };
      return null;
    }),
    getSearchRequestBody: jest.fn().mockResolvedValue({}),
    fetch: jest.fn().mockResolvedValue({
      hits: {
        hits: [
          { _id: '1', _source: { field1: 'value1' } },
          { _id: '2', _source: { field1: 'value2' } },
        ],
        total: 2,
      },
    }),
    getDataFrame: jest.fn().mockReturnValue({ schema: [] }),
    ...overrides,
  };
  base.create = jest.fn().mockImplementation(() => createMockSearchSource(overrides));
  return base;
}

describe('ExploreEmbeddable', () => {
  let embeddable: ExploreEmbeddable;
  let container: TestDashboardContainer;
  let mockSavedExplore: any;
  let mockInput: ExploreInput;
  let mockExecuteTriggerActions: jest.Mock;
  let mockNode: HTMLElement;

  beforeEach(() => {
    jest.clearAllMocks();

    mockSavedExplore = {
      id: 'test-id',
      title: 'Test Explore',
      description: 'Test description',
      columns: ['column1', 'column2'],
      sort: [['column1', 'asc']],
      searchSource: createMockSearchSource(),
      uiState: '{"activeTab":"logs"}',
      visualization: '{"chartType":"bar"}',
    };

    mockInput = {
      id: 'test-embeddable',
      timeRange: { from: 'now-15m', to: 'now' },
      filters: [],
      query: { query: '', language: 'PPL' },
    };

    mockExecuteTriggerActions = jest.fn();
    mockNode = document.createElement('div');

    container = createTestContainer(mockInput.id);
    const mockServices = createMockServices();

    embeddable = new ExploreEmbeddable(
      {
        savedExplore: mockSavedExplore,
        editUrl: '/app/explore/logs/test',
        editPath: 'test',
        indexPatterns: [],
        editable: true,
        filterManager: mockServices.filterManager,
        services: mockServices,
        editApp: 'explore/logs',
      },
      mockInput,
      mockExecuteTriggerActions,
      container
    );
  });

  const createEmbeddableForTest = (
    id: string,
    savedExploreOverrides: Record<string, unknown> = {},
    inputOverrides: Partial<ExploreInput> = {}
  ) => {
    const localContainer = createTestContainer(id);
    const localServices = createMockServices();
    const savedExplore = {
      ...mockSavedExplore,
      ...savedExploreOverrides,
    };
    const instance = new ExploreEmbeddable(
      {
        savedExplore,
        editUrl: '/app/explore/logs/test',
        editPath: 'test',
        indexPatterns: [],
        editable: true,
        filterManager: localServices.filterManager,
        services: localServices,
        editApp: 'explore/logs',
      },
      { ...mockInput, ...inputOverrides, id },
      mockExecuteTriggerActions,
      localContainer
    );
    return { instance, localContainer, savedExplore };
  };

  afterEach(() => {
    embeddable.destroy();
    container.destroy();
  });

  test('has the correct type', () => {
    expect(embeddable.type).toBe(EXPLORE_EMBEDDABLE_TYPE);
  });

  test('uses visualization metadata for the default panel title and description', () => {
    const services = createMockServices();
    const metadataContainer = createTestContainer('metadata-embeddable');
    const metadataEmbeddable = new ExploreEmbeddable(
      {
        savedExplore: {
          ...mockSavedExplore,
          visualization: JSON.stringify({
            chartType: 'bar',
            title: 'Visualization title',
            description: 'Visualization description',
          }),
        },
        editUrl: '/app/explore/logs/test',
        editPath: 'test',
        indexPatterns: [],
        editable: true,
        filterManager: services.filterManager,
        services,
        editApp: 'explore/logs',
      },
      { ...mockInput, id: 'metadata-embeddable' },
      mockExecuteTriggerActions,
      metadataContainer
    );

    expect(metadataEmbeddable.getTitle()).toBe('Visualization title');
    expect(metadataEmbeddable.getDescription()).toBe('Visualization description');

    metadataEmbeddable.destroy();
    metadataContainer.destroy();
  });

  test('falls back to the saved object title when visualization title is empty', () => {
    expect(embeddable.getTitle()).toBe('Test Explore');
  });

  test('should have return inspector adaptors', () => {
    expect(embeddable.getInspectorAdapters()).not.toBeUndefined();
    expect(embeddable.getInspectorAdapters().data).toBeDefined();
    expect(typeof embeddable.getInspectorAdapters().data.setTabularLoader).toBe('function');
  });

  test('has no view state before the panel is mounted or explicitly fetched', () => {
    expect((embeddable as any).state).toBeUndefined();
  });

  test('cleans up when destroy is called', () => {
    embeddable.render(mockNode);
    embeddable.destroy();
    expect(mockUnmount).toHaveBeenCalled();
  });

  test('destroy does not throw when PanelDataService is uninitialized (contextProvider disabled)', () => {
    const { PanelDataService } = jest.requireMock('./panel_data_service');
    PanelDataService.getInstance.mockReturnValueOnce(null);

    embeddable.render(mockNode);
    expect(() => embeddable.destroy()).not.toThrow();
  });

  test('updates input correctly', () => {
    const newColumns = ['column3', 'column4'];

    embeddable.updateInput({ columns: newColumns });

    // With a real Container parent, updateInput delegates to parent.updateInputForChild
    expect(container.getInput().panels['test-embeddable'].explicitInput).toEqual(
      expect.objectContaining({ columns: newColumns })
    );
  });

  test('handles fetch correctly', async () => {
    await (embeddable as any).fetch();

    expect(mockSavedExplore.searchSource.fetch).toHaveBeenCalled();
    expect(embeddable.getOutput().loading).toBe(false);
    expect(embeddable.getOutput().error).toBeUndefined();
    expect((embeddable as any).state).toEqual(
      expect.objectContaining({
        status: 'ready',
        content: expect.objectContaining({ kind: 'logs' }),
      })
    );
  });

  test('uses the same React component type across state transitions', () => {
    (embeddable as any).root = mockRoot;

    (embeddable as any).transitionToReady({
      kind: 'logs',
      dataset: (embeddable as any).indexPattern,
      sampleSize: 500,
      rows: [],
      hits: 0,
    });
    const readyElement = mockRender.mock.calls.at(-1)?.[0];

    (embeddable as any).transitionToError({
      name: 'Error',
      message: 'failed',
    });
    const errorElement = mockRender.mock.calls.at(-1)?.[0];

    expect(errorElement.type).toBe(readyElement.type);
  });

  describe('fetch error message', () => {
    // A failed request as the http service rejects it: `body.message` holds the server's message,
    // which a search strategy sets to a serialised `{ error: { type, reason, details }, status }`.
    const httpError = (message: string, statusText = 'Forbidden') =>
      Object.assign(new Error(statusText), {
        body: { statusCode: 403, error: statusText, message },
      });
    const envelope = (error: Record<string, string>) => JSON.stringify({ error, status: 403 });

    const failWith = async (error: unknown) => {
      mockSavedExplore.searchSource.fetch.mockRejectedValueOnce(error);
      (embeddable as any).node = mockNode;
      await (embeddable as any).handleInputChange(true);
      const output = embeddable.getOutput();
      expect(output.loading).toBe(false);
      expect((embeddable as any).state).toEqual({ status: 'error', error: output.error });
      return output.error!;
    };

    test('shows the details of a serialised error', async () => {
      const error = await failWith(
        httpError(
          envelope({
            type: 'FakeQueryException',
            reason: 'Fake query failed',
            details: 'The fake source refused the query.',
          })
        )
      );
      expect(error.message).toBe('The fake source refused the query.');
      expect(error.name).toBe('Forbidden');
    });

    test('shows the reason of a serialised error without details', async () => {
      const error = await failWith(httpError(envelope({ reason: 'Fake query failed' })));
      expect(error.message).toBe('Fake query failed');
    });

    test("never shows a serialised error's type", async () => {
      const withText = await failWith(
        httpError(envelope({ type: 'FAKE_INTERNAL_CODE', details: 'The fake source is down.' }))
      );
      expect(withText.message).toBe('The fake source is down.');
      expect(withText.name).not.toBe('FAKE_INTERNAL_CODE');

      // No text to show: neither the raw JSON nor the type, but the error's own message.
      const typeOnly = await failWith(httpError(envelope({ type: 'FAKE_INTERNAL_CODE' })));
      expect(typeOnly.message).toBe('Forbidden');
      expect(typeOnly.name).not.toBe('FAKE_INTERNAL_CODE');
    });

    test('falls back to the default text when a serialised error has no text at all', async () => {
      const error = await failWith(httpError(envelope({ type: 'FAKE_INTERNAL_CODE' }), ''));
      expect(error.message).toBe('An error occurred');
    });

    test('shows the details of a serialised error thrown without a response body', async () => {
      const error = await failWith(
        new Error(envelope({ reason: 'Fake query failed', details: 'Fake details.' }))
      );
      expect(error.message).toBe('Fake details.');
    });

    test('shows a plain message as it is', async () => {
      const error = await failWith(httpError('Fake source is not reachable', 'Bad Request'));
      expect(error.message).toBe('Fake source is not reachable');
      expect(error.name).toBe('Bad Request');
    });

    test('shows a malformed serialised error as it is', async () => {
      const malformed = '{"error":{"reason":"Fake query failed","details":"cut';
      const error = await failWith(httpError(malformed));
      expect(error.message).toBe(malformed);
    });
  });

  // With an interval shorter than the query, a tick that restarted the running query meant the
  // panel never showed a result, and each restart started the scan over on the source.
  describe('auto-refresh', () => {
    const response = (id: string) => ({
      hits: { hits: [{ _id: id, _source: { field1: id } }], total: 1 },
    });
    const flush = async () => {
      for (let i = 0; i < 10; i++) await new Promise((resolve) => setTimeout(resolve, 0));
    };

    let ticks: Subject<void>;
    let panel: ExploreEmbeddable;
    let pending: Array<{ signal: AbortSignal; resolve: (value: unknown) => void }>;

    beforeEach(() => {
      ticks = new Subject<void>();
      (getServices().timefilter.getAutoRefreshFetch$ as jest.Mock).mockReturnValueOnce(ticks);
      pending = [];
      mockSavedExplore.searchSource.fetch.mockImplementation(
        ({ abortSignal }: { abortSignal: AbortSignal }) =>
          new Promise((resolve) => pending.push({ signal: abortSignal, resolve }))
      );
      const services = createMockServices();
      panel = new ExploreEmbeddable(
        {
          savedExplore: mockSavedExplore,
          editUrl: '/app/explore/logs/test',
          editPath: 'test',
          indexPatterns: [],
          editable: true,
          filterManager: services.filterManager,
          services,
          editApp: 'explore/logs',
        },
        mockInput,
        mockExecuteTriggerActions,
        container
      );
      (panel as any).node = mockNode;
    });

    afterEach(() => panel.destroy());

    test('a tick while the query runs neither starts another nor stops it', async () => {
      panel.reload();
      await flush();
      expect(pending).toHaveLength(1);

      ticks.next();
      ticks.next();
      await flush();
      expect(pending).toHaveLength(1);
      expect(pending[0].signal.aborted).toBe(false);

      pending[0].resolve(response('first'));
      await flush();
      expect((panel as any).state.content.rows).toEqual(response('first').hits.hits);
    });

    test('the next tick after the query settles runs it again', async () => {
      panel.reload();
      await flush();
      pending[0].resolve(response('first'));
      await flush();

      ticks.next();
      await flush();
      expect(pending).toHaveLength(2);
    });

    test('a tick after a failed query runs it again', async () => {
      mockSavedExplore.searchSource.fetch.mockRejectedValueOnce(new Error('failed'));
      panel.reload();
      await flush();
      expect(panel.getOutput().error).toBeDefined();

      ticks.next();
      await flush();
      expect(pending).toHaveLength(1);
    });

    test("the dashboard's Refresh still replaces the running query", async () => {
      panel.reload();
      await flush();
      panel.reload();
      await flush();
      expect(pending).toHaveLength(2);
      expect(pending[0].signal.aborted).toBe(true);

      // The replaced query no longer holds the ticks back once its successor settles.
      pending[1].resolve(response('second'));
      await flush();
      ticks.next();
      await flush();
      expect(pending).toHaveLength(3);
    });

    test('is loading, with no view state, until the first run settles', async () => {
      panel.reload();
      await flush();
      expect(panel.getOutput().loading).toBe(true);
      expect((panel as any).state).toBeUndefined();

      pending[0].resolve(response('first'));
      await flush();
      expect(panel.getOutput().loading).toBe(false);
      expect((panel as any).state.status).toBe('ready');
    });
  });

  test('reload requests a forced input refresh', () => {
    const spy = jest.spyOn(embeddable as any, 'handleInputChange').mockResolvedValue(undefined);
    embeddable.reload();
    expect(spy).toHaveBeenCalledWith(true);
  });

  test('output changes do not trigger data fetches', () => {
    const fetchSpy = jest.spyOn(embeddable as any, 'fetch').mockResolvedValue(undefined);

    (embeddable as any).updateOutput({ loading: true });

    expect(fetchSpy).not.toHaveBeenCalled();
  });

  test('onContainerError aborts and updates output', () => {
    const abort = jest.fn();
    (embeddable as any).abortController = { abort };
    const error = new Error('test error');

    embeddable.onContainerError(error);

    expect(abort).toHaveBeenCalled();
    expect(embeddable.getOutput()).toEqual(
      expect.objectContaining({
        loading: false,
        error: { name: 'Error', message: 'test error' },
      })
    );
    expect((embeddable as any).state).toEqual({
      status: 'error',
      error: { name: 'Error', message: 'test error' },
    });
  });

  test('destroy is idempotent', () => {
    expect(() => {
      embeddable.destroy();
      embeddable.destroy();
      embeddable.destroy();
    }).not.toThrow();
  });

  test('onContainerError works when abortController is undefined', () => {
    (embeddable as any).abortController = undefined;
    const error = new Error('test error');

    embeddable.onContainerError(error);

    expect(embeddable.getOutput().error).toEqual({
      name: 'Error',
      message: 'test error',
    });
  });

  test('renderComponent does nothing before state and root are available', () => {
    expect(() => (embeddable as any).renderComponent()).not.toThrow();
  });

  test('destroy handles missing resources gracefully', () => {
    (embeddable as any).inputSubscription = undefined;
    (embeddable as any).autoRefreshFetchSubscription = undefined;
    (embeddable as any).abortController = undefined;
    (embeddable as any).node = undefined;
    expect(() => embeddable.destroy()).not.toThrow();
  });

  test('handles column actions correctly', () => {
    const updateInputSpy = jest.spyOn(embeddable, 'updateInput');

    (embeddable as any).onAddColumn('column3');
    expect(updateInputSpy).toHaveBeenCalledWith(
      expect.objectContaining({ columns: expect.anything() })
    );

    (embeddable as any).onRemoveColumn('column1');
    expect(updateInputSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        columns: expect.anything(),
        sort: [],
      })
    );
  });

  test('updates log columns without refetching the result set', async () => {
    (embeddable as any).root = mockRoot;
    (embeddable as any).node = mockNode;
    await (embeddable as any).handleInputChange(true);
    mockRender.mockClear();
    mockSavedExplore.searchSource.fetch.mockClear();

    embeddable.updateInput({ columns: ['column3'] });

    expect(mockSavedExplore.searchSource.fetch).not.toHaveBeenCalled();
    expect(mockRender.mock.calls.at(-1)?.[0].props.selectedColumns).toEqual(['column3']);
  });

  test('handles filter action correctly', () => {
    (embeddable as any).onFilter('field1', 'value1', '+');

    expect(mockExecuteTriggerActions).toHaveBeenCalled();
  });

  test('onFilter returns early when indexPattern is not available', () => {
    const mockServices = createMockServices();
    const noIndexContainer = createTestContainer('no-index-filter-emb');
    const noIndexSearchSource = createMockSearchSource({
      getField: jest.fn((field) => {
        if (field === 'index') return null;
        if (field === 'query') return { query: 'test', language: 'PPL' };
        return null;
      }),
    });

    const mockExecuteTriggerActionsLocal = jest.fn();
    const embeddableNoIndex = new ExploreEmbeddable(
      {
        savedExplore: { ...mockSavedExplore, searchSource: noIndexSearchSource },
        editUrl: '/app/explore/logs/test',
        editPath: 'test',
        indexPatterns: [],
        editable: true,
        filterManager: mockServices.filterManager,
        services: mockServices,
        editApp: 'explore/logs',
      },
      { ...mockInput, id: 'no-index-filter-emb' },
      mockExecuteTriggerActionsLocal,
      noIndexContainer
    );

    (embeddableNoIndex as any).onFilter('field1', 'value1', '+');

    expect(mockExecuteTriggerActionsLocal).not.toHaveBeenCalled();

    embeddableNoIndex.destroy();
    noIndexContainer.destroy();
  });

  test('constructor handles missing indexPattern gracefully', () => {
    const mockServices = createMockServices();
    const noIndexContainer = createTestContainer('no-index-ctor-emb');
    const noIndexSearchSource = createMockSearchSource({
      getField: jest.fn((field) => {
        if (field === 'index') return null;
        if (field === 'query') return { query: 'test', language: 'PPL' };
        return null;
      }),
    });

    const embeddableNoIndex = new ExploreEmbeddable(
      {
        savedExplore: { ...mockSavedExplore, searchSource: noIndexSearchSource },
        editUrl: '/app/explore/logs/test',
        editPath: 'test',
        indexPatterns: [],
        editable: true,
        filterManager: mockServices.filterManager,
        services: mockServices,
        editApp: 'explore/logs',
      },
      { ...mockInput, id: 'no-index-ctor-emb' },
      mockExecuteTriggerActions,
      noIndexContainer
    );

    expect((embeddableNoIndex as any).indexPattern).toBeUndefined();

    embeddableNoIndex.destroy();
    noIndexContainer.destroy();
  });

  test('column actions handle missing columns gracefully', () => {
    const { instance, localContainer } = createEmbeddableForTest('no-columns-emb', {
      columns: undefined,
    });

    expect(() => (instance as any).onAddColumn('col')).not.toThrow();
    expect(() => (instance as any).onRemoveColumn('col')).not.toThrow();

    instance.destroy();
    localContainer.destroy();
  });

  test('reports a render error when the logs view has no index pattern', async () => {
    const mockServices = createMockServices();
    const noIndexContainer = createTestContainer('no-index-emb');
    const noIndexSearchSource = createMockSearchSource({
      getField: jest.fn((field) => {
        if (field === 'query') return { query: 'test', language: 'PPL' };
        return null;
      }),
    });

    const emb = new ExploreEmbeddable(
      {
        savedExplore: { ...mockSavedExplore, searchSource: noIndexSearchSource },
        editUrl: '/app/explore/logs/test',
        editPath: 'test',
        indexPatterns: [],
        editable: true,
        filterManager: mockServices.filterManager,
        services: mockServices,
        editApp: 'explore/logs',
      },
      { ...mockInput, id: 'no-index-emb' },
      mockExecuteTriggerActions,
      noIndexContainer
    );

    await (emb as any).fetch();

    expect((emb as any).state).toEqual({
      status: 'error',
      error: {
        name: 'Error',
        message: 'Cannot render the Explore logs table without a data view',
      },
    });

    emb.destroy();
    noIndexContainer.destroy();
  });

  test('handleInputChange skips fetch when the panel is not mounted', async () => {
    const fetchSpy = jest.spyOn(embeddable as any, 'fetch').mockResolvedValue(undefined);
    (embeddable as any).node = undefined;

    await (embeddable as any).handleInputChange(true);

    expect(fetchSpy).not.toHaveBeenCalled();
  });

  test('handleInputChange fetches when the panel is mounted and force=true', async () => {
    const fetchSpy = jest.spyOn(embeddable as any, 'fetch').mockResolvedValue(undefined);
    (embeddable as any).node = mockNode;

    await (embeddable as any).handleInputChange(true);

    expect(fetchSpy).toHaveBeenCalled();
  });

  test('handleInputChange fetches on the first render even without a time range', async () => {
    const fetchSpy = jest.spyOn(embeddable as any, 'fetch').mockResolvedValue(undefined);
    (embeddable as any).node = mockNode;
    (embeddable as any).input.timeRange = undefined;

    await (embeddable as any).handleInputChange();

    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  // A panel whose saved search's dataset type does (or doesn't) need an explicit Run.
  const createPanelOn = (requiresExplicitRun: boolean, { mockFetch = true } = {}) => {
    const services = createMockServices();
    services.data.query.queryString.getDatasetService = jest.fn().mockReturnValue({
      getType: jest.fn().mockReturnValue({ meta: { requiresExplicitRun } }),
    });
    const panelContainer = createTestContainer('dataset-panel');
    const searchSource = createMockSearchSource({
      getField: jest.fn((field) => {
        if (field === 'index') return { id: 'test-index' };
        if (field === 'query') {
          return { query: 'test', language: 'PPL', dataset: { id: 'd', type: 'MY_TYPE' } };
        }
        return null;
      }),
    });
    const panel = new ExploreEmbeddable(
      {
        savedExplore: { ...mockSavedExplore, searchSource },
        editUrl: '/app/explore/logs/test',
        editPath: 'test',
        indexPatterns: [],
        editable: true,
        filterManager: services.filterManager,
        services,
        editApp: 'explore/logs',
      },
      { ...mockInput, id: 'dataset-panel' },
      mockExecuteTriggerActions,
      panelContainer
    );
    const fetchSpy = mockFetch
      ? jest.spyOn(panel as any, 'fetch').mockResolvedValue(undefined)
      : undefined;
    (panel as any).node = mockNode;
    const cleanup = () => {
      panel.destroy();
      panelContainer.destroy();
    };
    return { panel: panel as any, fetchSpy, searchSource, cleanup };
  };

  test('reads requiresExplicitRun from the saved search dataset type', () => {
    const explicit = createPanelOn(true);
    const other = createPanelOn(false);
    expect(explicit.panel.requiresExplicitRun).toBe(true);
    expect(other.panel.requiresExplicitRun).toBe(false);
    explicit.cleanup();
    other.cleanup();
  });

  test('does not re-run an explicit-Run panel when only the dashboard query changes', async () => {
    // The panel's own query is what runs; a dashboard query (DQL or Lucene) can't be added to it,
    // so re-running would return the same rows as if they had been filtered.
    const { panel, fetchSpy, cleanup } = createPanelOn(true);
    await panel.handleInputChange();
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    panel.input.query = { query: 'level:ERROR', language: 'kuery' };
    await panel.handleInputChange();
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    // A time range change still re-runs it.
    panel.input.timeRange = { from: 'now-1h', to: 'now' };
    await panel.handleInputChange();
    expect(fetchSpy).toHaveBeenCalledTimes(2);
    cleanup();
  });

  test('re-runs another panel when the dashboard query changes, as before', async () => {
    const { panel, fetchSpy, cleanup } = createPanelOn(false);
    await panel.handleInputChange();
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    panel.input.query = { query: 'level:ERROR', language: 'kuery' };
    await panel.handleInputChange();
    expect(fetchSpy).toHaveBeenCalledTimes(2);
    cleanup();
  });

  test('owes no fetch for a dashboard query change on a hidden explicit-Run panel', async () => {
    const { panel, fetchSpy, cleanup } = createPanelOn(true);
    await panel.handleInputChange();
    panel.input.isVisible = false;
    panel.input.query = { query: 'level:ERROR', language: 'kuery' };
    await panel.handleInputChange();
    expect(panel.pendingFetchOnResume).toBe(false);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    cleanup();
  });

  describe('loading state', () => {
    // The search starts after the panel awaits a setting, so settle it once it has started.
    const deferFetch = (searchSource: any) => {
      let resolveFetch: ((value: unknown) => void) | undefined;
      searchSource.fetch.mockImplementationOnce(
        () => new Promise((resolve) => (resolveFetch = resolve))
      );
      return async (rows: unknown[]) => {
        while (!resolveFetch) await new Promise((resolve) => setTimeout(resolve, 0));
        resolveFetch({ hits: { hits: rows, total: rows.length } });
      };
    };
    const lastRenderedState = () => mockRender.mock.calls.at(-1)?.[0].props.state;

    test('shows a loading state, not "No results", before the first explicit run settles', async () => {
      const { panel, searchSource, cleanup } = createPanelOn(true, { mockFetch: false });
      panel.root = mockRoot;
      const settle = deferFetch(searchSource);

      const run = panel.fetch();
      expect(lastRenderedState()).toEqual({ status: 'loading' });

      await settle([{ _id: '1', _source: { field1: 'value1' } }]);
      await run;
      expect(lastRenderedState()).toEqual(expect.objectContaining({ status: 'ready' }));
      cleanup();
    });

    test('shows the loading state again while a run follows one that returned nothing', async () => {
      const { panel, searchSource, cleanup } = createPanelOn(true, { mockFetch: false });
      panel.root = mockRoot;
      searchSource.fetch.mockResolvedValueOnce({ hits: { hits: [], total: 0 } });
      await panel.fetch();
      expect(lastRenderedState().content.rows).toEqual([]);

      const settle = deferFetch(searchSource);
      const run = panel.fetch();
      expect(lastRenderedState()).toEqual({ status: 'loading' });
      await settle([]);
      await run;
      cleanup();
    });

    test('keeps the previous results on screen while a refresh runs', async () => {
      const { panel, searchSource, cleanup } = createPanelOn(true, { mockFetch: false });
      panel.root = mockRoot;
      searchSource.fetch.mockResolvedValueOnce({
        hits: { hits: [{ _id: '1', _source: { field1: 'value1' } }], total: 1 },
      });
      await panel.fetch();
      const previous = panel.state;
      mockRender.mockClear();

      const settle = deferFetch(searchSource);
      const run = panel.fetch();
      expect(panel.state).toBe(previous);
      expect(mockRender).not.toHaveBeenCalled();
      await settle([]);
      await run;
      cleanup();
    });

    test('shows no loading state for another dataset, as before', async () => {
      const { panel, searchSource, cleanup } = createPanelOn(false, { mockFetch: false });
      panel.root = mockRoot;
      const settle = deferFetch(searchSource);

      const run = panel.fetch();
      expect(panel.state).toBeUndefined();
      expect(mockRender).not.toHaveBeenCalled();

      await settle([]);
      await run;
      cleanup();
    });
  });

  test('handleInputChange skips fetch while not visible and records one is owed', async () => {
    const fetchSpy = jest.spyOn(embeddable as any, 'fetch').mockResolvedValue(undefined);
    (embeddable as any).node = mockNode;
    // Set input directly to avoid retriggering the input subscription.
    (embeddable as any).input.isVisible = false;

    await (embeddable as any).handleInputChange(true);

    expect(fetchSpy).not.toHaveBeenCalled();
    expect((embeddable as any).pendingFetchOnResume).toBe(true);
  });

  test('handleInputChange runs the owed fetch once when the panel becomes visible', async () => {
    const fetchSpy = jest.spyOn(embeddable as any, 'fetch').mockResolvedValue(undefined);
    (embeddable as any).node = mockNode;
    (embeddable as any).pendingFetchOnResume = true;
    (embeddable as any).input.isVisible = true;

    await (embeddable as any).handleInputChange();

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect((embeddable as any).pendingFetchOnResume).toBe(false);
  });

  test('does not refetch a mounted panel after a visibility-only collapse and expansion', () => {
    const fetchSpy = jest.spyOn(embeddable as any, 'fetch').mockResolvedValue(undefined);
    // The first render fetches, even without a time range from the container.
    embeddable.render(mockNode);
    expect(fetchSpy).toHaveBeenCalledTimes(1);

    container.updateInput({ isVisible: false });
    container.updateInput({ isVisible: true });

    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  test('fetches once on expansion after repeated forced refreshes while hidden', () => {
    const fetchSpy = jest.spyOn(embeddable as any, 'fetch').mockResolvedValue(undefined);
    // The first render fetches, even without a time range from the container.
    embeddable.render(mockNode);
    container.updateInput({ isVisible: false });

    embeddable.reload();
    embeddable.reload();
    expect(fetchSpy).toHaveBeenCalledTimes(1);

    container.updateInput({ isVisible: true });
    embeddable.updateInput({ columns: ['column3'] });

    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });

  test.each([
    { name: 'time range', input: { timeRange: { from: 'now-1h', to: 'now' } } },
    { name: 'query', input: { query: { query: 'source=updated-logs', language: 'PPL' } } },
    {
      name: 'enabled filters',
      input: {
        filters: [
          {
            meta: { alias: null, negate: false, disabled: false },
            query: { match_phrase: { 'machine.os': 'win 8' } },
          },
        ],
      },
    },
  ])('fetches once on expansion after $name changes while hidden', ({ input }) => {
    const fetchSpy = jest.spyOn(embeddable as any, 'fetch').mockResolvedValue(undefined);
    // The first render fetches, even without a time range from the container.
    embeddable.render(mockNode);
    container.updateInput({ isVisible: false });

    container.updateInput(input);
    expect(fetchSpy).toHaveBeenCalledTimes(1);

    container.updateInput({ isVisible: true });
    embeddable.updateInput({ columns: ['column3'] });

    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });

  test('does not refetch on expansion when only disabled filters changed while hidden', () => {
    const fetchSpy = jest.spyOn(embeddable as any, 'fetch').mockResolvedValue(undefined);
    container.updateInput({ filters: [] });
    // The first render fetches, even without a time range from the container.
    embeddable.render(mockNode);
    container.updateInput({ isVisible: false });

    container.updateInput({
      filters: [
        {
          meta: { alias: null, negate: false, disabled: true },
          query: { match_phrase: { 'machine.os': 'win 8' } },
        },
      ],
    });
    expect(fetchSpy).toHaveBeenCalledTimes(1);

    container.updateInput({ isVisible: true });

    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  test('applies columns and sort changes on expansion without refetching the result set', async () => {
    embeddable.render(mockNode);
    await (embeddable as any).handleInputChange(true);
    const currentContent = (embeddable as any).state.content;
    mockSavedExplore.searchSource.fetch.mockClear();
    mockRender.mockClear();
    container.updateInput({ isVisible: false });

    embeddable.updateInput({ columns: ['machine.os'], sort: [['machine.os', 'asc']] });

    expect(mockSavedExplore.searchSource.fetch).not.toHaveBeenCalled();
    expect(mockRender).not.toHaveBeenCalled();

    container.updateInput({ isVisible: true });

    expect(mockSavedExplore.searchSource.fetch).not.toHaveBeenCalled();
    expect(embeddable.getInput().sort).toEqual([['machine.os', 'asc']]);
    expect(mockRender.mock.calls.at(-1)?.[0].props).toEqual(
      expect.objectContaining({
        selectedColumns: ['machine.os'],
        state: { status: 'ready', content: currentContent },
      })
    );
  });

  test('defers mounted panel refreshes while hidden and fetches once on expansion', () => {
    const fetchSpy = jest.spyOn(embeddable as any, 'fetch').mockResolvedValue(undefined);
    container.updateInput({ isVisible: false });
    embeddable.render(mockNode);
    embeddable.reload();
    embeddable.reload();
    container.updateInput({ timeRange: { from: 'now-1h', to: 'now' } });

    expect(fetchSpy).not.toHaveBeenCalled();

    container.updateInput({ isVisible: true });

    expect(fetchSpy).toHaveBeenCalledTimes(1);

    embeddable.updateInput({ columns: ['column3'] });

    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  test('leaves the current view untouched while a refresh is loading', async () => {
    const currentContent = {
      kind: 'logs',
      dataset: (embeddable as any).indexPattern,
      sampleSize: 500,
      rows: [],
      hits: 0,
    };
    (embeddable as any).state = { status: 'ready', content: currentContent };
    (embeddable as any).root = mockRoot;
    mockRender.mockClear();

    let resolveFetch!: (value: any) => void;
    mockSavedExplore.searchSource.fetch.mockImplementationOnce(
      () => new Promise((resolve) => (resolveFetch = resolve))
    );

    const refresh = (embeddable as any).fetch();
    await Promise.resolve();

    expect((embeddable as any).state).toEqual({
      status: 'ready',
      content: currentContent,
    });
    expect(mockRender).not.toHaveBeenCalled();
    expect(embeddable.getOutput().loading).toBe(true);

    resolveFetch({
      hits: { hits: [], total: 0 },
    });
    await refresh;

    expect(mockRender).toHaveBeenCalledTimes(1);
    expect(embeddable.getOutput().loading).toBe(false);
  });

  test('ignores a stale response after a newer refresh starts', async () => {
    let resolveFirst!: (value: any) => void;
    let resolveSecond!: (value: any) => void;
    mockSavedExplore.searchSource.fetch
      .mockImplementationOnce(() => new Promise((resolve) => (resolveFirst = resolve)))
      .mockImplementationOnce(() => new Promise((resolve) => (resolveSecond = resolve)));

    const firstRefresh = (embeddable as any).fetch();
    await Promise.resolve();
    const secondRefresh = (embeddable as any).fetch();
    await Promise.resolve();

    resolveFirst({
      hits: {
        hits: [
          {
            _index: 'test-index',
            _id: 'stale',
            _score: null,
            _source: {},
          },
        ],
        total: 1,
      },
    });
    await firstRefresh;
    expect((embeddable as any).state).toBeUndefined();
    expect(embeddable.getOutput().loading).toBe(true);

    resolveSecond({
      hits: {
        hits: [
          {
            _index: 'test-index',
            _id: 'current',
            _score: null,
            _source: {},
          },
        ],
        total: 1,
      },
    });
    await secondRefresh;

    expect((embeddable as any).state.content.rows[0]._id).toBe('current');
  });

  test('fetch handles empty data by skipping visualization processing', async () => {
    const mockNormalizeResultRows =
      await import('../components/visualizations/utils/normalize_result_rows');
    jest.spyOn(mockNormalizeResultRows, 'normalizeResultRows').mockReturnValueOnce({
      transformedData: [],
      numericalColumns: [],
      categoricalColumns: [],
      dateColumns: [],
      unknownColumns: [],
    });

    const { instance, localContainer } = createEmbeddableForTest('empty-chart-emb', {
      visualization: JSON.stringify({
        chartType: 'line',
        axesMapping: { x: 'field1', y: 'field2' },
      }),
      uiState: JSON.stringify({ activeTab: 'visualization' }),
    });

    await (instance as any).fetch();

    expect(instance.getOutput().error).toBeUndefined();
    expect(instance.getOutput().loading).toBe(false);
    expect((instance as any).state).toEqual(
      expect.objectContaining({
        status: 'ready',
        content: expect.objectContaining({
          kind: 'chart',
          data: expect.objectContaining({ transformedData: [] }),
        }),
      })
    );

    instance.destroy();
    localContainer.destroy();
  });

  test('chart content uses the saved panel query instead of the dashboard query', async () => {
    const panelQuery = {
      query: 'SELECT * FROM logs',
      language: 'SQL',
      dataset: { id: 'panel-dataset', type: 'INDEXES', title: 'logs' },
    };
    const searchSource = createMockSearchSource({
      getField: jest.fn((field: string) => (field === 'query' ? panelQuery : undefined)),
      fetch: jest.fn().mockResolvedValue({ hits: { hits: [], total: 0 } }),
    });
    const { instance, localContainer } = createEmbeddableForTest(
      'panel-query-chart-emb',
      {
        searchSource,
        visualization: JSON.stringify({ chartType: 'line' }),
        uiState: JSON.stringify({ activeTab: 'visualization' }),
      },
      { query: { query: '', language: 'PPL' } }
    );

    await (instance as any).fetch();

    expect(instance.getOutput().error).toBeUndefined();
    expect((instance as any).state.content.query).toEqual({
      language: 'SQL',
      dataset: panelQuery.dataset,
    });

    instance.destroy();
    localContainer.destroy();
  });

  test('calls setTabularLoader with correct columns and rows when visualization data exists', async () => {
    const mockGetByName = jest.fn().mockReturnValue({ name: 'price' });

    const mockNormalizeResultRows =
      await import('../components/visualizations/utils/normalize_result_rows');
    jest.spyOn(mockNormalizeResultRows, 'normalizeResultRows').mockReturnValueOnce({
      transformedData: [{ price: 10, category: 'A', date: '2024-01-01' }],
      numericalColumns: [{ name: 'price', column: 'price' } as any],
      categoricalColumns: [{ name: 'category', column: 'category' } as any],
      dateColumns: [{ name: 'date', column: 'date' } as any],
      unknownColumns: [],
    });

    mockSavedExplore.searchSource.getField = jest.fn().mockImplementation((field: string) => {
      if (field === 'index') return { fields: { getByName: mockGetByName } };
      if (field === 'query') return { query: 'test', language: 'PPL' };
    });

    const setTabularLoaderSpy = jest.spyOn(
      embeddable.getInspectorAdapters().data,
      'setTabularLoader'
    );

    await (embeddable as any).fetch();

    expect(setTabularLoaderSpy).toHaveBeenCalledWith(expect.any(Function), {
      returnsFormattedValues: true,
    });

    const loader: any = setTabularLoaderSpy.mock.calls[0][0];
    const result = loader();
    expect(result.columns).toEqual([
      { name: 'price', field: 'price' },
      { name: 'category', field: 'category' },
      { name: 'date', field: 'date' },
    ]);
    expect(result.rows).toHaveLength(1);
  });

  test('formats row values using field formatter when available', async () => {
    const mockConverter = jest.fn().mockReturnValue('formatted');
    const mockGetFormatterForField = jest.fn().mockReturnValue({ convert: mockConverter });
    const mockGetByName = jest.fn().mockReturnValue({ name: 'price', type: 'number' });

    mockSavedExplore.searchSource.getField = jest.fn().mockImplementation((field: string) => {
      if (field === 'index') {
        return {
          fields: { getByName: mockGetByName },
          getFormatterForField: mockGetFormatterForField,
        };
      }
      if (field === 'query') return { query: 'test', language: 'PPL' };
    });

    const mockNormalizeResultRows =
      await import('../components/visualizations/utils/normalize_result_rows');
    jest.spyOn(mockNormalizeResultRows, 'normalizeResultRows').mockReturnValueOnce({
      transformedData: [{ price: 42 }],
      numericalColumns: [{ id: 0, name: 'price', column: 'price', schema: VisFieldType.Numerical }],
      categoricalColumns: [],
      dateColumns: [],
      unknownColumns: [],
    });

    const setTabularLoaderSpy = jest.spyOn(
      embeddable.getInspectorAdapters().data,
      'setTabularLoader'
    );

    await (embeddable as any).fetch();

    const loader: any = setTabularLoaderSpy.mock.calls[0][0];
    const result = loader();
    expect(mockGetFormatterForField).toHaveBeenCalled();
    expect(mockConverter).toHaveBeenCalledWith(42);
    expect(result.rows[0].price.raw).toBe(42);
    expect(result.rows[0].price.formatted).toBe('formatted');
  });

  test('should be able to adapt deprecated styles', async () => {
    jest.spyOn(visualizationRegistry, 'findRuleByAxesMapping').mockReturnValueOnce({
      priority: 100,
      mappings: [],
      render: jest.fn(),
    });

    const adaptLegacyDataSpy = jest.spyOn(
      await import('../components/visualizations/visualization_builder_utils'),
      'adaptLegacyData'
    );

    const mockNormalizeResultRows =
      await import('../components/visualizations/utils/normalize_result_rows');
    jest.spyOn(mockNormalizeResultRows, 'normalizeResultRows').mockReturnValueOnce({
      transformedData: [{ field1: 'a', field2: 10 }],
      numericalColumns: [{ id: 1, name: 'field2', column: 'field2', schema: 'numerical' } as any],
      categoricalColumns: [
        { id: 0, name: 'field1', column: 'field1', schema: 'categorical' } as any,
      ],
      dateColumns: [],
      unknownColumns: [],
    });

    const { instance, localContainer } = createEmbeddableForTest('legacy-chart-emb', {
      visualization: JSON.stringify({
        chartType: 'line',
        axesMapping: { x: 'field1', y: 'field2' },
        params: { thresholdLines: [] },
      }),
      uiState: JSON.stringify({ activeTab: 'visualization' }),
    });

    await (instance as any).fetch();

    expect(adaptLegacyDataSpy).toHaveBeenCalled();

    instance.destroy();
    localContainer.destroy();
  });

  describe('data link variables', () => {
    const createEmbeddableInDashboard = (
      id: string,
      interpolation: Partial<IVariableInterpolationService>,
      { rendered = true } = {}
    ) => {
      const parent = createTestContainer(
        id,
        { panels: { [id]: { type: EXPLORE_EMBEDDABLE_TYPE, explicitInput: { id } } } },
        interpolation
      );
      const mockServices = createMockServices();
      const emb = new ExploreEmbeddable(
        {
          savedExplore: mockSavedExplore,
          editUrl: '/app/explore/logs/test',
          editPath: 'test',
          indexPatterns: [],
          editable: true,
          filterManager: mockServices.filterManager,
          services: mockServices,
          editApp: 'explore/logs',
        },
        { ...mockInput, id },
        mockExecuteTriggerActions,
        parent
      );
      if (rendered) {
        emb.render(document.createElement('div'));
      }
      return { parent, emb };
    };

    test('keeps dashboard variables, before the first render too', () => {
      const getVariables = jest.fn().mockReturnValue([{ name: 'service', value: 'a' }]);
      const { parent, emb } = createEmbeddableInDashboard(
        'links-var-emb',
        { getVariables },
        { rendered: false }
      );

      expect((emb as any).variables).toEqual([{ name: 'service', value: 'a' }]);

      getVariables.mockReturnValue([{ name: 'service', value: 'b' }]);
      parent.variables$.next([{ id: 'service', name: 'service', current: ['b'] }]);

      expect((emb as any).variables).toEqual([{ name: 'service', value: 'b' }]);

      emb.destroy();
      parent.destroy();
    });

    test('ignores emits while variables are loading', () => {
      const getVariables = jest.fn().mockReturnValue([{ name: 'service', value: 'a' }]);
      const { parent, emb } = createEmbeddableInDashboard('links-loading-emb', { getVariables });
      const renderSpy = jest.spyOn(emb as any, 'renderComponent');

      getVariables.mockReturnValue([{ name: 'service', value: 'b' }]);
      parent.variables$.next([{ id: 'service', name: 'service', current: ['b'], loading: true }]);

      expect(renderSpy).not.toHaveBeenCalled();
      expect((emb as any).variables).toEqual([{ name: 'service', value: 'a' }]);

      emb.destroy();
      parent.destroy();
    });

    test('re-renders once on a variable change, and not when the values are unchanged', () => {
      const getVariables = jest.fn().mockReturnValue([{ name: 'service', value: 'a' }]);
      const { parent, emb } = createEmbeddableInDashboard('links-render-emb', { getVariables });
      const renderSpy = jest.spyOn(emb as any, 'renderComponent');

      // Option reloads emit with the same values: no re-render.
      parent.variables$.next([{ id: 'service', name: 'service', current: ['a'] }]);
      expect(renderSpy).not.toHaveBeenCalled();

      getVariables.mockReturnValue([{ name: 'service', value: 'b' }]);
      parent.variables$.next([{ id: 'service', name: 'service', current: ['b'] }]);
      expect(renderSpy).toHaveBeenCalledTimes(1);

      emb.destroy();
      parent.destroy();
    });

    test('does not render again when the query uses variables and refetches', () => {
      const getVariables = jest.fn().mockReturnValue([{ name: 'service', value: 'a' }]);
      const { parent, emb } = createEmbeddableInDashboard('links-refetch-emb', {
        getVariables,
        hasVariables: jest.fn((str: string) => str.includes('$')),
        interpolate: jest.fn().mockReturnValue('source = logs | where service = "b"'),
      });
      emb.originalQuery = 'source = logs | where service = "$service"';
      const renderSpy = jest.spyOn(emb as any, 'renderComponent');
      let variablesAtRefetch: unknown;
      const updateSpy = jest.spyOn(emb as any, 'handleInputChange').mockImplementation(async () => {
        variablesAtRefetch = (emb as any).variables;
      });

      getVariables.mockReturnValue([{ name: 'service', value: 'b' }]);
      parent.variables$.next([{ id: 'service', name: 'service', current: ['b'] }]);

      expect(updateSpy).toHaveBeenCalledTimes(1);
      expect(updateSpy).toHaveBeenCalledWith(true);
      // The refetch must carry the new values, not the ones before this emit.
      expect(variablesAtRefetch).toEqual([{ name: 'service', value: 'b' }]);
      expect(renderSpy).not.toHaveBeenCalled();

      emb.destroy();
      parent.destroy();
    });

    test('re-renders without a refetch when the interpolated query is unchanged', () => {
      const getVariables = jest.fn().mockReturnValue([{ name: 'service', value: 'a' }]);
      const { parent, emb } = createEmbeddableInDashboard('links-same-query-emb', {
        getVariables,
        hasVariables: jest.fn((str: string) => str.includes('$')),
        interpolate: jest.fn().mockReturnValue('source = logs | where env = "prod"'),
      });
      emb.originalQuery = 'source = logs | where env = "$env"';
      (emb as any).lastInterpolatedQuery = 'source = logs | where env = "prod"';
      const renderSpy = jest.spyOn(emb as any, 'renderComponent');
      const updateSpy = jest
        .spyOn(emb as any, 'handleInputChange')
        .mockImplementation(async () => {});

      getVariables.mockReturnValue([{ name: 'service', value: 'b' }]);
      parent.variables$.next([{ id: 'service', name: 'service', current: ['b'] }]);

      expect(updateSpy).not.toHaveBeenCalled();
      expect(renderSpy).toHaveBeenCalledTimes(1);
      expect((emb as any).variables).toEqual([{ name: 'service', value: 'b' }]);

      emb.destroy();
      parent.destroy();
    });

    test('keeps every added column after a variable-only change', () => {
      const getVariables = jest.fn().mockReturnValue([{ name: 'service', value: 'a' }]);
      const { parent, emb } = createEmbeddableInDashboard(
        'links-columns-emb',
        { getVariables },
        { rendered: false }
      );
      jest.spyOn(emb as any, 'fetch').mockResolvedValue(undefined);
      emb.render(document.createElement('div'));

      getVariables.mockReturnValue([{ name: 'service', value: 'b' }]);
      parent.variables$.next([{ id: 'service', name: 'service', current: ['b'] }]);

      (emb as any).onAddColumn('column3');
      (emb as any).onAddColumn('column4');

      expect(emb.getInput().columns).toEqual(['column1', 'column2', 'column3', 'column4']);

      emb.destroy();
      parent.destroy();
    });

    test('a variable-only re-render updates the panel without remounting it', async () => {
      const realCreateRoot = jest.requireActual('react-dom/client').createRoot;
      (createRoot as jest.Mock).mockImplementationOnce((node: HTMLElement) => realCreateRoot(node));
      let mounts = 0;
      let renderedVariables: unknown;
      (ExploreEmbeddableComponent as unknown as jest.Mock).mockImplementation(({ variables }) => {
        useEffect(() => {
          mounts++;
        }, []);
        renderedVariables = variables;
        return null;
      });
      const getVariables = jest.fn().mockReturnValue([{ name: 'service', value: 'a' }]);
      const { parent, emb } = createEmbeddableInDashboard(
        'links-remount-emb',
        { getVariables },
        { rendered: false }
      );

      try {
        await act(async () => {
          emb.render(document.createElement('div'));
        });
        expect(mounts).toBe(1);

        getVariables.mockReturnValue([{ name: 'service', value: 'b' }]);
        await act(async () => {
          parent.variables$.next([{ id: 'service', name: 'service', current: ['b'] }]);
        });

        expect(renderedVariables).toEqual([{ name: 'service', value: 'b' }]);
        // A remount would reset TableVis pagination and column filters.
        expect(mounts).toBe(1);
      } finally {
        (ExploreEmbeddableComponent as unknown as jest.Mock).mockImplementation(() => null);
        await act(async () => {
          emb.destroy();
        });
        parent.destroy();
      }
    });

    test('a fetch hands the new rows to the mounted panel', async () => {
      const realCreateRoot = jest.requireActual('react-dom/client').createRoot;
      (createRoot as jest.Mock).mockImplementationOnce((node: HTMLElement) => realCreateRoot(node));
      let mounts = 0;
      let renderedRows: unknown;
      (ExploreEmbeddableComponent as unknown as jest.Mock).mockImplementation(({ state }) => {
        useEffect(() => {
          mounts++;
        }, []);
        renderedRows = state.status === 'ready' ? state.content.rows : undefined;
        return null;
      });
      const { parent, emb } = createEmbeddableInDashboard(
        'links-refetch-emb',
        { getVariables: jest.fn().mockReturnValue([]) },
        { rendered: false }
      );

      try {
        await act(async () => {
          emb.render(document.createElement('div'));
        });
        expect(mounts).toBe(1);
        const rowsBeforeReload = renderedRows;

        // The reload's response carries other rows than the first render's fetch.
        mockSavedExplore.searchSource.fetch.mockResolvedValueOnce({
          hits: { hits: [{ _id: '3', _source: { field1: 'value3' } }] },
        });
        await act(async () => {
          emb.reload();
        });
        expect(renderedRows).toBeDefined();
        expect(renderedRows).not.toBe(rowsBeforeReload);
        expect(mounts).toBe(1);
      } finally {
        (ExploreEmbeddableComponent as unknown as jest.Mock).mockImplementation(() => null);
        await act(async () => {
          emb.destroy();
        });
        parent.destroy();
      }
    });
  });

  describe('variable interpolation in panel metadata', () => {
    test('interpolates input.title when it contains variables', () => {
      const mockInterpolation: Partial<IVariableInterpolationService> = {
        hasVariables: jest.fn((str: string) => str.includes('$')),
        interpolate: jest.fn().mockReturnValue('Sales for Region-A'),
        getCurrentValues: jest.fn().mockReturnValue({}),
        getVariables: jest.fn().mockReturnValue([]),
      };
      const parent = createTestContainer(
        'title-var-emb',
        {
          panels: {
            'title-var-emb': {
              type: EXPLORE_EMBEDDABLE_TYPE,
              explicitInput: { id: 'title-var-emb', title: 'Sales for $region' },
            },
          },
        },
        mockInterpolation
      );
      const mockServices = createMockServices();

      const emb = new ExploreEmbeddable(
        {
          savedExplore: mockSavedExplore,
          editUrl: '/app/explore/logs/test',
          editPath: 'test',
          indexPatterns: [],
          editable: true,
          filterManager: mockServices.filterManager,
          services: mockServices,
          editApp: 'explore/logs',
        },
        { ...mockInput, id: 'title-var-emb', title: 'Sales for $region' },
        mockExecuteTriggerActions,
        parent
      );

      // @ts-ignore
      emb.handlePanelMetadataVariables();

      expect(mockInterpolation.interpolate).toHaveBeenCalledWith('Sales for $region');
      expect(emb.getOutput().title).toBe('Sales for Region-A');

      emb.destroy();
      parent.destroy();
    });

    test('falls back to savedExplore.title when input.title has no variables', () => {
      const mockInterpolation: Partial<IVariableInterpolationService> = {
        hasVariables: jest.fn((str: string) => str.includes('$')),
        interpolate: jest.fn().mockReturnValue('Logs for prod'),
        getCurrentValues: jest.fn().mockReturnValue({}),
        getVariables: jest.fn().mockReturnValue([]),
      };
      const parent = createTestContainer('title-saved-emb', {}, mockInterpolation);
      const mockServices = createMockServices();

      const emb = new ExploreEmbeddable(
        {
          savedExplore: { ...mockSavedExplore, title: 'Logs for $env' },
          editUrl: '/app/explore/logs/test',
          editPath: 'test',
          indexPatterns: [],
          editable: true,
          filterManager: mockServices.filterManager,
          services: mockServices,
          editApp: 'explore/logs',
        },
        { ...mockInput, id: 'title-saved-emb' },
        mockExecuteTriggerActions,
        parent
      );

      // @ts-ignore
      emb.handlePanelMetadataVariables();

      expect(mockInterpolation.interpolate).toHaveBeenCalledWith('Logs for $env');
      expect(emb.getOutput().title).toBe('Logs for prod');

      emb.destroy();
      parent.destroy();
    });

    test('does not interpolate when neither title contains variables', () => {
      const mockInterpolation: Partial<IVariableInterpolationService> = {
        hasVariables: jest.fn().mockReturnValue(false),
        interpolate: jest.fn(),
        getCurrentValues: jest.fn().mockReturnValue({}),
        getVariables: jest.fn().mockReturnValue([]),
      };
      const parent = createTestContainer('no-var-emb', {}, mockInterpolation);
      const mockServices = createMockServices();

      const emb = new ExploreEmbeddable(
        {
          savedExplore: mockSavedExplore,
          editUrl: '/app/explore/logs/test',
          editPath: 'test',
          indexPatterns: [],
          editable: true,
          filterManager: mockServices.filterManager,
          services: mockServices,
          editApp: 'explore/logs',
        },
        { ...mockInput, id: 'no-var-emb' },
        mockExecuteTriggerActions,
        parent
      );

      // @ts-ignore
      emb.handlePanelMetadataVariables();
      expect(mockInterpolation.interpolate).not.toHaveBeenCalled();

      emb.destroy();
      parent.destroy();
    });

    test('interpolates visualization description when it contains variables', () => {
      const mockInterpolation: Partial<IVariableInterpolationService> = {
        hasVariables: jest.fn((str: string) => str.includes('$')),
        interpolate: jest.fn((str: string) => str.replace('$env', 'production')),
        getCurrentValues: jest.fn().mockReturnValue({}),
        getVariables: jest.fn().mockReturnValue([]),
      };
      const parent = createTestContainer('description-var-emb', {}, mockInterpolation);
      const mockServices = createMockServices();

      const emb = new ExploreEmbeddable(
        {
          savedExplore: {
            ...mockSavedExplore,
            visualization: JSON.stringify({
              chartType: 'bar',
              description: 'Logs for $env',
            }),
          },
          editUrl: '/app/explore/logs/test',
          editPath: 'test',
          indexPatterns: [],
          editable: true,
          filterManager: mockServices.filterManager,
          services: mockServices,
          editApp: 'explore/logs',
        },
        { ...mockInput, id: 'description-var-emb' },
        mockExecuteTriggerActions,
        parent
      );

      expect(mockInterpolation.interpolate).toHaveBeenCalledWith('Logs for $env');
      expect(emb.getDescription()).toBe('Logs for production');

      emb.destroy();
      parent.destroy();
    });

    test('re-interpolates title when variables$ emits new values', (done) => {
      const mockInterpolation: Partial<IVariableInterpolationService> = {
        hasVariables: jest.fn((str: string) => str.includes('$')),
        interpolate: jest.fn().mockReturnValue('Dashboard: initial'),
        getCurrentValues: jest.fn().mockReturnValue({}),
        getVariables: jest.fn().mockReturnValue([]),
      };
      const parent = createTestContainer('reactive-title-emb', {}, mockInterpolation);
      const mockServices = createMockServices();

      const emb = new ExploreEmbeddable(
        {
          savedExplore: { ...mockSavedExplore, title: 'Dashboard: $env' },
          editUrl: '/app/explore/logs/test',
          editPath: 'test',
          indexPatterns: [],
          editable: true,
          filterManager: mockServices.filterManager,
          services: mockServices,
          editApp: 'explore/logs',
        },
        { ...mockInput, id: 'reactive-title-emb' },
        mockExecuteTriggerActions,
        parent
      );

      (mockInterpolation.interpolate as jest.Mock).mockReturnValue('Dashboard: production');

      emb
        .getOutput$()
        .pipe(skip(1))
        .subscribe((output) => {
          if (output.title === 'Dashboard: production') {
            emb.destroy();
            parent.destroy();
            done();
          }
        });

      parent.variables$.next([{ id: 'env', value: 'production' }]);
    });

    test('re-interpolates description when variables$ emits new values', () => {
      let environment = 'initial';
      const mockInterpolation: Partial<IVariableInterpolationService> = {
        hasVariables: jest.fn((str: string) => str.includes('$')),
        interpolate: jest.fn((str: string) => str.replace('$env', environment)),
        getCurrentValues: jest.fn().mockReturnValue({}),
        getVariables: jest.fn().mockReturnValue([]),
      };
      const parent = createTestContainer('reactive-description-emb', {}, mockInterpolation);
      const mockServices = createMockServices();

      const emb = new ExploreEmbeddable(
        {
          savedExplore: {
            ...mockSavedExplore,
            visualization: JSON.stringify({
              chartType: 'bar',
              description: 'Logs for $env',
            }),
          },
          editUrl: '/app/explore/logs/test',
          editPath: 'test',
          indexPatterns: [],
          editable: true,
          filterManager: mockServices.filterManager,
          services: mockServices,
          editApp: 'explore/logs',
        },
        { ...mockInput, id: 'reactive-description-emb' },
        mockExecuteTriggerActions,
        parent
      );

      expect(emb.getDescription()).toBe('Logs for initial');
      const outputListener = jest.fn();
      const outputSubscription = emb.getOutput$().subscribe(outputListener);
      outputListener.mockClear();

      environment = 'production';
      parent.variables$.next([{ id: 'env', value: 'production' }]);

      expect(emb.getDescription()).toBe('Logs for production');
      expect(outputListener).toHaveBeenCalledWith(
        expect.objectContaining({ description: 'Logs for production' })
      );

      outputSubscription.unsubscribe();
      emb.destroy();
      parent.destroy();
    });
  });

  describe('variable interpolation in queries', () => {
    test('stores originalQuery and interpolates on initialization', () => {
      const mockInterpolation: Partial<IVariableInterpolationService> = {
        hasVariables: jest.fn((str: string) => str.includes('$')),
        interpolate: jest.fn().mockReturnValue("source = logs | where region = 'us-east-1'"),
        getCurrentValues: jest.fn().mockReturnValue({}),
        getVariables: jest.fn().mockReturnValue([]),
      };
      const parent = createTestContainer('query-init-emb', {}, mockInterpolation);
      const mockServices = createMockServices();

      const searchSource = createMockSearchSource({
        getField: jest.fn((field: string) => {
          if (field === 'index') return { id: 'test-index' };
          if (field === 'query')
            return { query: "source = logs | where region = '$region'", language: 'PPL' };
          return null;
        }),
      });

      const emb = new ExploreEmbeddable(
        {
          savedExplore: {
            ...mockSavedExplore,
            searchSource,
            uiState: '{"activeTab":"visualization"}',
          },
          editUrl: '/app/explore/logs/test',
          editPath: 'test',
          indexPatterns: [],
          editable: true,
          filterManager: mockServices.filterManager,
          services: mockServices,
          editApp: 'explore/logs',
        },
        { ...mockInput, id: 'query-init-emb' },
        mockExecuteTriggerActions,
        parent
      );

      expect(emb.originalQuery).toContain('$region');
      expect(mockInterpolation.interpolate).toHaveBeenCalled();

      emb.destroy();
      parent.destroy();
    });

    test('handleVariablesChange refetches on new value and skips on same value', () => {
      const mockInterpolation: Partial<IVariableInterpolationService> = {
        hasVariables: jest.fn().mockReturnValue(true),
        interpolate: jest.fn().mockReturnValue("source = logs | where env = 'prod'"),
        getCurrentValues: jest.fn().mockReturnValue({}),
        getVariables: jest.fn().mockReturnValue([]),
      };
      const parent = createTestContainer('query-change-emb', {}, mockInterpolation);
      const mockServices = createMockServices();

      const searchSource = createMockSearchSource({
        getField: jest.fn((field: string) => {
          if (field === 'index') return { id: 'test-index' };
          if (field === 'query')
            return { query: "source = logs | where env = '$env'", language: 'PPL' };
          return null;
        }),
      });

      const emb = new ExploreEmbeddable(
        {
          savedExplore: {
            ...mockSavedExplore,
            searchSource,
            uiState: '{"activeTab":"visualization"}',
          },
          editUrl: '/app/explore/logs/test',
          editPath: 'test',
          indexPatterns: [],
          editable: true,
          filterManager: mockServices.filterManager,
          services: mockServices,
          editApp: 'explore/logs',
        },
        { ...mockInput, id: 'query-change-emb' },
        mockExecuteTriggerActions,
        parent
      );

      const handleInputChangeSpy = jest
        .spyOn(emb as any, 'handleInputChange')
        .mockResolvedValue(undefined);

      // Same value as initial — skipped
      // @ts-ignore
      emb.handleVariablesChange();
      expect(handleInputChangeSpy).not.toHaveBeenCalled();

      // New value — refetches
      (mockInterpolation.interpolate as jest.Mock).mockReturnValue(
        "source = logs | where env = 'staging'"
      );
      // @ts-ignore
      emb.handleVariablesChange();
      expect(handleInputChangeSpy).toHaveBeenCalledTimes(1);
      expect(handleInputChangeSpy).toHaveBeenCalledWith(true);
      expect(searchSource.setField).toHaveBeenCalledWith(
        'query',
        expect.objectContaining({ query: "source = logs | where env = 'staging'" })
      );

      emb.destroy();
      parent.destroy();
    });
  });
});
