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
  const base: any = {
    setField: jest.fn().mockReturnThis(),
    setFields: jest.fn().mockReturnThis(),
    setParent: jest.fn().mockReturnThis(),
    getField: jest.fn((field) => {
      if (field === 'index') return { id: 'test-index' };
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

  afterEach(() => {
    embeddable.destroy();
    container.destroy();
  });

  test('has the correct type', () => {
    expect(embeddable.type).toBe(EXPLORE_EMBEDDABLE_TYPE);
  });

  test("reports that it doesn't apply the dashboard query, which it never does", () => {
    expect(embeddable.getOutput().unsupportedFeatures).toEqual(
      expect.objectContaining({
        'dashboard.queryBar': {
          reason: "This panel runs its own query, so the dashboard query doesn't apply to it.",
        },
      })
    );
  });

  describe('dashboard filters', () => {
    const enabledFilter = {
      meta: { alias: null, negate: false, disabled: false },
      query: { match_phrase: { severityText: 'ERROR' } },
    };

    const createPanel = (filtersSupported: boolean) => {
      const services = createMockServices();
      services.data.query.queryString.getDatasetService = jest.fn().mockReturnValue({
        getFeatureSupport: (_dataset: unknown, featureId: string) =>
          featureId === 'dashboard.filters' && !filtersSupported
            ? { supported: false, reason: "acme-logs panels don't apply dashboard filters." }
            : { supported: true },
      });
      const panelContainer = createTestContainer('filters-embeddable');
      const panel = new ExploreEmbeddable(
        {
          savedExplore: { ...mockSavedExplore, searchSource: createMockSearchSource() },
          editUrl: '/app/explore/logs/test',
          editPath: 'test',
          indexPatterns: [],
          editable: true,
          filterManager: services.filterManager,
          services,
          editApp: 'explore/logs',
        },
        { ...mockInput, id: 'filters-embeddable' },
        mockExecuteTriggerActions,
        panelContainer
      );
      // @ts-ignore - set input directly, as the dashboard would pass it down
      panel.input.filters = [enabledFilter];
      // @ts-ignore
      const fetchSpy = jest.spyOn(panel as any, 'fetch').mockResolvedValue(undefined);
      // @ts-ignore
      panel.node = mockNode;
      return { panel, panelContainer, fetchSpy };
    };

    test('applies the dashboard filters when it supports them', async () => {
      const { panel, panelContainer } = createPanel(true);
      // @ts-ignore
      await panel.updateHandler(panel.searchProps);

      expect(panel.getOutput().unsupportedFeatures?.['dashboard.filters']).toBeUndefined();
      // @ts-ignore
      expect(panel.filtersSearchSource.setField).toHaveBeenCalledWith('filter', [enabledFilter]);
      // @ts-ignore
      expect(panel.filtersSearchSource.setField).toHaveBeenCalledWith('skipFilters', undefined);

      panel.destroy();
      panelContainer.destroy();
    });

    test("leaves out the dashboard filters it reports it doesn't apply, and doesn't re-run for them", async () => {
      const { panel, panelContainer, fetchSpy } = createPanel(false);
      // @ts-ignore
      await panel.updateHandler(panel.searchProps);

      expect(panel.getOutput().unsupportedFeatures?.['dashboard.filters']).toEqual({
        reason: "acme-logs panels don't apply dashboard filters.",
      });
      // @ts-ignore
      expect(panel.filtersSearchSource.setField).toHaveBeenCalledWith('filter', []);
      // @ts-ignore
      expect(panel.filtersSearchSource.setField).not.toHaveBeenCalledWith('filter', [
        enabledFilter,
      ]);
      // PPL and SQL read the dashboard filters from the filter manager, so the panel tells them
      // to skip the filters too.
      // @ts-ignore
      expect(panel.filtersSearchSource.setField).toHaveBeenCalledWith('skipFilters', true);
      expect(fetchSpy).toHaveBeenCalledTimes(1);

      // A filter change returns the same rows, so the panel doesn't re-run.
      // @ts-ignore
      panel.input.filters = [];
      // @ts-ignore
      await panel.updateHandler(panel.searchProps);
      expect(fetchSpy).toHaveBeenCalledTimes(1);
      // A time range change still re-runs it.
      // @ts-ignore
      panel.input.timeRange = { from: 'now-1h', to: 'now' };
      // @ts-ignore
      await panel.updateHandler(panel.searchProps);
      expect(fetchSpy).toHaveBeenCalledTimes(2);

      panel.destroy();
      panelContainer.destroy();
    });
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

  test('initializes search props correctly', () => {
    // @ts-ignore - accessing private property for testing
    const searchProps = embeddable.searchProps;

    expect(searchProps).toBeDefined();
    expect(searchProps?.title).toBe('Test Explore');
    expect(searchProps?.description).toBe('Test description');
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
    // @ts-ignore
    await embeddable.fetch();

    expect(mockSavedExplore.searchSource.fetch).toHaveBeenCalled();
    expect(embeddable.getOutput().loading).toBe(false);
    expect(embeddable.getOutput().error).toBeUndefined();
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
      // @ts-ignore
      embeddable.node = mockNode;
      // @ts-ignore
      await embeddable.updateHandler(embeddable.searchProps, true);
      const output = embeddable.getOutput();
      expect(output.loading).toBe(false);
      // @ts-ignore
      expect(embeddable.searchProps.error).toEqual(output.error);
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
      // @ts-ignore
      panel.node = mockNode;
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
      // @ts-ignore
      expect(panel.searchProps.rows).toEqual(response('first').hits.hits);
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

    test('is loading, with no rows, until the first run settles', async () => {
      panel.reload();
      await flush();
      // @ts-ignore
      expect(panel.searchProps.isLoading).toBe(true);
      // @ts-ignore
      expect(panel.searchProps.rows).toEqual([]);

      pending[0].resolve(response('first'));
      await flush();
      // @ts-ignore
      expect(panel.searchProps.isLoading).toBe(false);
    });
  });

  test('reload calls updateHandler with force=true', () => {
    // @ts-ignore
    const spy = jest.spyOn(embeddable as any, 'updateHandler').mockResolvedValue(undefined);
    embeddable.reload();
    expect(spy).toHaveBeenCalledWith(expect.anything(), true);
  });

  test('reload does nothing when searchProps does not exist', () => {
    // @ts-ignore
    embeddable.searchProps = undefined;
    // @ts-ignore
    const spy = jest.spyOn(embeddable as any, 'updateHandler');
    embeddable.reload();
    expect(spy).not.toHaveBeenCalled();
  });

  test('onContainerError aborts and updates output', () => {
    // @ts-ignore
    embeddable.abortController = { abort: jest.fn() };
    // @ts-ignore
    embeddable.renderComplete = { dispatchError: jest.fn() };
    const updateSpy = jest.spyOn(embeddable as any, 'updateOutput');
    const error = new Error('test error');

    embeddable.onContainerError(error);

    // @ts-ignore
    expect(embeddable.abortController.abort).toHaveBeenCalled();
    expect(updateSpy).toHaveBeenCalledWith({ loading: false, error });
  });

  test('destroy is idempotent', () => {
    expect(() => {
      embeddable.destroy();
      embeddable.destroy();
      embeddable.destroy();
    }).not.toThrow();
  });

  test('onContainerError works when abortController is undefined', () => {
    // @ts-ignore
    embeddable.abortController = undefined;
    // @ts-ignore
    embeddable.renderComplete = { dispatchError: jest.fn() };
    const updateSpy = jest.spyOn(embeddable as any, 'updateOutput');
    const error = new Error('test error');

    embeddable.onContainerError(error);

    // @ts-ignore
    expect(embeddable.renderComplete.dispatchError).toHaveBeenCalled();
    expect(updateSpy).toHaveBeenCalledWith({ loading: false, error });
  });

  test('renderComponent does nothing if searchProps is undefined', () => {
    // @ts-ignore
    embeddable.searchProps = undefined;
    // @ts-ignore
    expect(() => embeddable.renderComponent(mockNode, undefined)).not.toThrow();
  });

  test('destroy handles missing resources gracefully', () => {
    // @ts-ignore
    embeddable.subscription = undefined;
    // @ts-ignore
    embeddable.autoRefreshFetchSubscription = undefined;
    // @ts-ignore
    embeddable.abortController = undefined;
    // @ts-ignore
    embeddable.searchProps = undefined;
    // @ts-ignore
    embeddable.node = undefined;
    expect(() => embeddable.destroy()).not.toThrow();
  });

  test('handles column actions correctly', () => {
    const updateInputSpy = jest.spyOn(embeddable, 'updateInput');
    // @ts-ignore
    const searchProps = embeddable.searchProps;

    searchProps?.onAddColumn?.('column3');
    expect(updateInputSpy).toHaveBeenCalledWith(
      expect.objectContaining({ columns: expect.anything() })
    );

    searchProps?.onRemoveColumn?.('column1');
    expect(updateInputSpy).toHaveBeenCalledWith(
      expect.objectContaining({ columns: expect.anything() })
    );

    searchProps?.onMoveColumn?.('column1', 1);
    expect(updateInputSpy).toHaveBeenCalledWith(
      expect.objectContaining({ columns: expect.anything() })
    );

    searchProps?.onSetColumns?.(['column3', 'column4']);
    expect(updateInputSpy).toHaveBeenCalledWith(
      expect.objectContaining({ columns: expect.anything() })
    );
  });

  test('handles filter action correctly', async () => {
    // @ts-ignore
    const searchProps = embeddable.searchProps;
    await searchProps?.onFilter?.({ name: 'field1' } as any, ['value1'], 'is');
    expect(mockExecuteTriggerActions).toHaveBeenCalled();
  });

  test('onFilter returns early when indexPattern is not available', async () => {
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

    // Manually set searchProps to enable onFilter testing
    // @ts-ignore
    embeddableNoIndex.searchProps = {
      onFilter: async (field: any, value: any, operator: any) => {
        const indexPattern = noIndexSearchSource.getField('index');
        if (!indexPattern) return;
      },
    };

    // @ts-ignore
    const searchProps = embeddableNoIndex.searchProps;
    await searchProps?.onFilter?.({ name: 'field1' } as any, ['value1'], 'is');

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

    // @ts-ignore
    expect(embeddableNoIndex.searchProps).toBeDefined();
    // @ts-ignore
    expect(embeddableNoIndex.searchProps?.indexPattern).toBeNull();

    embeddableNoIndex.destroy();
    noIndexContainer.destroy();
  });

  test('onAddColumn/onRemoveColumn/onMoveColumn/onSetColumns handle undefined columns gracefully', () => {
    // @ts-ignore
    const searchProps = embeddable.searchProps;
    if (searchProps) {
      searchProps.columns = undefined;
      expect(() => searchProps.onAddColumn && searchProps.onAddColumn('col')).not.toThrow();
      expect(() => searchProps.onRemoveColumn && searchProps.onRemoveColumn('col')).not.toThrow();
      expect(() => searchProps.onMoveColumn && searchProps.onMoveColumn('col', 1)).not.toThrow();
      expect(() => searchProps.onSetColumns && searchProps.onSetColumns(['a', 'b'])).not.toThrow();
    }
  });

  test('renders successfully even without index pattern', () => {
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

    // @ts-ignore
    expect(emb.searchProps).toBeDefined();
    expect(() => emb.render(mockNode)).not.toThrow();

    emb.destroy();
    noIndexContainer.destroy();
  });

  test('updateHandler skips fetch when node is not set', async () => {
    // @ts-ignore
    const fetchSpy = jest.spyOn(embeddable as any, 'fetch').mockResolvedValue(undefined);
    // @ts-ignore - no node set yet
    embeddable.node = undefined;
    // @ts-ignore
    await embeddable.updateHandler(embeddable.searchProps, true);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  test('updateHandler fetches when node is set and force=true', async () => {
    // @ts-ignore
    const fetchSpy = jest.spyOn(embeddable as any, 'fetch').mockResolvedValue(undefined);
    // @ts-ignore
    embeddable.node = mockNode;
    // @ts-ignore
    await embeddable.updateHandler(embeddable.searchProps, true);
    expect(fetchSpy).toHaveBeenCalled();
  });

  test('updateHandler fetches on the first render even without a time range', async () => {
    // @ts-ignore
    const fetchSpy = jest.spyOn(embeddable as any, 'fetch').mockResolvedValue(undefined);
    // @ts-ignore
    embeddable.node = mockNode;
    // @ts-ignore
    embeddable.input.timeRange = undefined;
    // @ts-ignore
    await embeddable.updateHandler(embeddable.searchProps);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  // A panel whose saved search's dataset type does (or doesn't) need an explicit Run.
  const createPanelOn = (requiresExplicitRun: boolean) => {
    const services = createMockServices();
    services.data.query.queryString.getDatasetService = jest.fn().mockReturnValue({
      getType: jest.fn().mockReturnValue({ meta: { requiresExplicitRun } }),
    });
    const panelContainer = createTestContainer('dataset-panel');
    const panel = new ExploreEmbeddable(
      {
        savedExplore: {
          ...mockSavedExplore,
          searchSource: createMockSearchSource({
            getField: jest.fn((field) => {
              if (field === 'index') return { id: 'test-index' };
              if (field === 'query') {
                return { query: 'test', language: 'PPL', dataset: { id: 'd', type: 'MY_TYPE' } };
              }
              return null;
            }),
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
      { ...mockInput, id: 'dataset-panel' },
      mockExecuteTriggerActions,
      panelContainer
    );
    // @ts-ignore
    const fetchSpy = jest.spyOn(panel as any, 'fetch').mockResolvedValue(undefined);
    // @ts-ignore
    panel.node = mockNode;
    const cleanup = () => {
      panel.destroy();
      panelContainer.destroy();
    };
    return { panel: panel as any, fetchSpy, cleanup };
  };

  test('sets searchProps.requiresExplicitRun from the saved search dataset type', () => {
    const explicit = createPanelOn(true);
    const other = createPanelOn(false);
    expect(explicit.panel.searchProps.requiresExplicitRun).toBe(true);
    expect(other.panel.searchProps.requiresExplicitRun).toBe(false);
    explicit.cleanup();
    other.cleanup();
  });

  test('updateHandler does not re-run an explicit-Run panel when only the dashboard query changes', async () => {
    // The panel's own query is what runs; a dashboard query (DQL or Lucene) can't be added to it,
    // so re-running would return the same rows as if they had been filtered.
    const { panel, fetchSpy, cleanup } = createPanelOn(true);
    await panel.updateHandler(panel.searchProps);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    panel.input.query = { query: 'level:ERROR', language: 'kuery' };
    await panel.updateHandler(panel.searchProps);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    // A time range change still re-runs it.
    panel.input.timeRange = { from: 'now-1h', to: 'now' };
    await panel.updateHandler(panel.searchProps);
    expect(fetchSpy).toHaveBeenCalledTimes(2);
    cleanup();
  });

  test('updateHandler re-runs another panel when the dashboard query changes, as before', async () => {
    const { panel, fetchSpy, cleanup } = createPanelOn(false);
    await panel.updateHandler(panel.searchProps);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    panel.input.query = { query: 'level:ERROR', language: 'kuery' };
    await panel.updateHandler(panel.searchProps);
    expect(fetchSpy).toHaveBeenCalledTimes(2);
    cleanup();
  });

  test('updateHandler owes no fetch for a dashboard query change on a hidden explicit-Run panel', async () => {
    const { panel, fetchSpy, cleanup } = createPanelOn(true);
    await panel.updateHandler(panel.searchProps);
    panel.input.isVisible = false;
    panel.input.query = { query: 'level:ERROR', language: 'kuery' };
    await panel.updateHandler(panel.searchProps);
    expect(panel.pendingFetchOnResume).toBe(false);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    cleanup();
  });

  test('updateHandler skips fetch while not visible and records one is owed', async () => {
    // @ts-ignore
    const fetchSpy = jest.spyOn(embeddable as any, 'fetch').mockResolvedValue(undefined);
    // @ts-ignore
    embeddable.node = mockNode;
    // @ts-ignore - set input directly to avoid retriggering the input subscription
    embeddable.input.isVisible = false;
    // @ts-ignore
    await embeddable.updateHandler(embeddable.searchProps, true);
    expect(fetchSpy).not.toHaveBeenCalled();
    // @ts-ignore
    expect(embeddable.pendingFetchOnResume).toBe(true);
  });

  test('updateHandler runs the owed fetch once when the panel becomes visible', async () => {
    // @ts-ignore
    const fetchSpy = jest.spyOn(embeddable as any, 'fetch').mockResolvedValue(undefined);
    // @ts-ignore
    embeddable.node = mockNode;
    // Owe a fetch from a prior not-visible cycle; input is otherwise unchanged.
    // @ts-ignore
    embeddable.pendingFetchOnResume = true;
    // @ts-ignore
    embeddable.input.isVisible = true;
    // @ts-ignore
    await embeddable.updateHandler(embeddable.searchProps, false);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    // @ts-ignore
    expect(embeddable.pendingFetchOnResume).toBe(false);
  });

  test('updateHandler does not owe a fetch for a visibility-only change', async () => {
    // @ts-ignore
    const fetchSpy = jest.spyOn(embeddable as any, 'fetch').mockResolvedValue(undefined);
    // @ts-ignore
    embeddable.node = mockNode;
    // Initial visible load establishes prevState.
    // @ts-ignore
    await embeddable.updateHandler(embeddable.searchProps, true);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    // Hide the panel; input$ emits with only isVisible changed.
    // @ts-ignore
    embeddable.input.isVisible = false;
    // @ts-ignore
    await embeddable.updateHandler(embeddable.searchProps);
    // The collapse itself must not record an owed fetch.
    // @ts-ignore
    expect(embeddable.pendingFetchOnResume).toBe(false);
    // Show the panel again; no data input changed while hidden.
    // @ts-ignore
    embeddable.input.isVisible = true;
    // @ts-ignore
    await embeddable.updateHandler(embeddable.searchProps);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  test('updateHandler fetches once on resume after a forced refresh while not visible', async () => {
    // @ts-ignore
    const fetchSpy = jest.spyOn(embeddable as any, 'fetch').mockResolvedValue(undefined);
    // @ts-ignore
    embeddable.node = mockNode;
    // @ts-ignore
    await embeddable.updateHandler(embeddable.searchProps, true);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    // @ts-ignore
    embeddable.input.isVisible = false;
    // @ts-ignore
    await embeddable.updateHandler(embeddable.searchProps);
    // A forced refresh (e.g. auto-refresh or reload) arrives while hidden.
    // @ts-ignore
    await embeddable.updateHandler(embeddable.searchProps, true);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    // @ts-ignore
    expect(embeddable.pendingFetchOnResume).toBe(true);
    // Expand with no data change; the owed fetch runs exactly once.
    // @ts-ignore
    embeddable.input.isVisible = true;
    // @ts-ignore
    await embeddable.updateHandler(embeddable.searchProps);
    // @ts-ignore
    await embeddable.updateHandler(embeddable.searchProps);
    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });

  test('updateHandler fetches once on resume after a data change while not visible', async () => {
    // @ts-ignore
    const fetchSpy = jest.spyOn(embeddable as any, 'fetch').mockResolvedValue(undefined);
    // @ts-ignore
    embeddable.node = mockNode;
    // @ts-ignore
    await embeddable.updateHandler(embeddable.searchProps, true);
    // @ts-ignore
    embeddable.input.isVisible = false;
    // @ts-ignore
    await embeddable.updateHandler(embeddable.searchProps);
    // @ts-ignore
    embeddable.input.timeRange = { from: 'now-1h', to: 'now' };
    // @ts-ignore
    await embeddable.updateHandler(embeddable.searchProps);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    // The data change while hidden records an owed fetch.
    // @ts-ignore
    expect(embeddable.pendingFetchOnResume).toBe(true);
    // @ts-ignore
    embeddable.input.isVisible = true;
    // @ts-ignore
    await embeddable.updateHandler(embeddable.searchProps);
    // @ts-ignore
    await embeddable.updateHandler(embeddable.searchProps);
    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });

  test('updateHandler does not owe a fetch when only disabled filters change while not visible', async () => {
    // @ts-ignore
    const fetchSpy = jest.spyOn(embeddable as any, 'fetch').mockResolvedValue(undefined);
    // @ts-ignore
    embeddable.node = mockNode;
    // @ts-ignore
    embeddable.input.filters = [];
    // @ts-ignore
    await embeddable.updateHandler(embeddable.searchProps, true);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    // @ts-ignore
    embeddable.input.isVisible = false;
    // @ts-ignore
    await embeddable.updateHandler(embeddable.searchProps);
    // Adding a disabled filter does not change the query, so no fetch is owed.
    // @ts-ignore
    embeddable.input.filters = [
      {
        meta: { alias: null, negate: false, disabled: true },
        query: { match_phrase: { 'machine.os': 'win 8' } },
      },
    ];
    // @ts-ignore
    await embeddable.updateHandler(embeddable.searchProps);
    // @ts-ignore
    expect(embeddable.pendingFetchOnResume).toBe(false);
    // @ts-ignore
    embeddable.input.isVisible = true;
    // @ts-ignore
    await embeddable.updateHandler(embeddable.searchProps);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  test('updateHandler does not owe a fetch for a columns or sort change while not visible', async () => {
    // @ts-ignore
    const fetchSpy = jest.spyOn(embeddable as any, 'fetch').mockResolvedValue(undefined);
    // @ts-ignore
    embeddable.node = mockNode;
    // @ts-ignore
    await embeddable.updateHandler(embeddable.searchProps, true);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    // @ts-ignore
    embeddable.input.isVisible = false;
    // @ts-ignore
    await embeddable.updateHandler(embeddable.searchProps);
    // Columns and sort are display-only and never fetch, even while visible.
    // @ts-ignore
    embeddable.input.columns = ['machine.os'];
    // @ts-ignore
    embeddable.input.sort = [['machine.os', 'asc']];
    // @ts-ignore
    await embeddable.updateHandler(embeddable.searchProps);
    // @ts-ignore
    expect(embeddable.pendingFetchOnResume).toBe(false);
    // On resume the new columns and sort are applied without a fetch.
    // @ts-ignore
    embeddable.input.isVisible = true;
    // @ts-ignore
    await embeddable.updateHandler(embeddable.searchProps);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    // @ts-ignore
    expect(embeddable.searchProps.columns).toEqual(['machine.os']);
    // @ts-ignore
    expect(embeddable.searchProps.sort).toEqual([['machine.os', 'asc']]);
  });

  test('fetch handles missing searchProps gracefully', async () => {
    // @ts-ignore
    embeddable.searchProps = undefined;
    // @ts-ignore
    await expect(embeddable.fetch()).resolves.toBeUndefined();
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

    mockSavedExplore.visualization = JSON.stringify({
      chartType: 'line',
      axesMapping: { x: 'field1', y: 'field2' },
    });
    mockSavedExplore.uiState = JSON.stringify({ activeTab: 'visualization' });

    // @ts-ignore
    await embeddable.fetch();

    expect(embeddable.getOutput().error).toBeUndefined();
    expect(embeddable.getOutput().loading).toBe(false);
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

    // @ts-ignore
    await embeddable.fetch();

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

    // @ts-ignore
    await embeddable.fetch();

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

    mockSavedExplore.visualization = JSON.stringify({
      chartType: 'line',
      axesMapping: { x: 'field1', y: 'field2' },
      thresholdLines: [],
    });
    mockSavedExplore.uiState = JSON.stringify({ activeTab: 'visualization' });

    // @ts-ignore
    await embeddable.fetch();

    expect(adaptLegacyDataSpy).toHaveBeenCalled();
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

    test('keeps dashboard variables in search props, before the first render too', () => {
      const getVariables = jest.fn().mockReturnValue([{ name: 'service', value: 'a' }]);
      const { parent, emb } = createEmbeddableInDashboard(
        'links-var-emb',
        { getVariables },
        { rendered: false }
      );

      // @ts-ignore - private for testing
      expect(emb.searchProps.variables).toEqual([{ name: 'service', value: 'a' }]);
      // @ts-ignore - private for testing
      const previousSearchProps = emb.searchProps;

      getVariables.mockReturnValue([{ name: 'service', value: 'b' }]);
      parent.variables$.next([{ id: 'service', name: 'service', current: ['b'] }]);

      // @ts-ignore - private for testing
      expect(emb.searchProps.variables).toEqual([{ name: 'service', value: 'b' }]);
      // The same object, so the callbacks set up on it keep seeing current state.
      // @ts-ignore - private for testing
      expect(emb.searchProps).toBe(previousSearchProps);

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
      // @ts-ignore - private for testing
      expect(emb.searchProps.variables).toEqual([{ name: 'service', value: 'a' }]);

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
      const updateSpy = jest.spyOn(emb as any, 'updateHandler').mockImplementation(() => {});

      getVariables.mockReturnValue([{ name: 'service', value: 'b' }]);
      parent.variables$.next([{ id: 'service', name: 'service', current: ['b'] }]);

      expect(updateSpy).toHaveBeenCalledTimes(1);
      // The refetch must carry the new values, not the ones before this emit.
      expect(updateSpy).toHaveBeenCalledWith(
        expect.objectContaining({ variables: [{ name: 'service', value: 'b' }] }),
        true
      );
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
      // @ts-ignore - private for testing
      emb.lastInterpolatedQuery = 'source = logs | where env = "prod"';
      const renderSpy = jest.spyOn(emb as any, 'renderComponent');
      const updateSpy = jest.spyOn(emb as any, 'updateHandler').mockImplementation(() => {});

      getVariables.mockReturnValue([{ name: 'service', value: 'b' }]);
      parent.variables$.next([{ id: 'service', name: 'service', current: ['b'] }]);

      expect(updateSpy).not.toHaveBeenCalled();
      expect(renderSpy).toHaveBeenCalledTimes(1);
      expect(renderSpy).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ variables: [{ name: 'service', value: 'b' }] })
      );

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

      // The panel always calls the callbacks of the latest search props it was rendered with.
      // @ts-ignore - private for testing
      emb.searchProps.onAddColumn('column3');
      // @ts-ignore - private for testing
      emb.searchProps.onAddColumn('column4');

      expect(emb.getInput().columns).toEqual(['column1', 'column2', 'column3', 'column4']);

      emb.destroy();
      parent.destroy();
    });

    test('a variable-only re-render updates the panel without remounting it', async () => {
      const realCreateRoot = jest.requireActual('react-dom/client').createRoot;
      (createRoot as jest.Mock).mockImplementationOnce((node: HTMLElement) => realCreateRoot(node));
      let mounts = 0;
      let renderedVariables: unknown;
      (ExploreEmbeddableComponent as jest.Mock).mockImplementation(({ searchProps }) => {
        useEffect(() => {
          mounts++;
        }, []);
        renderedVariables = searchProps.variables;
        return null;
      });
      const getVariables = jest.fn().mockReturnValue([{ name: 'service', value: 'a' }]);
      const { parent, emb } = createEmbeddableInDashboard(
        'links-remount-emb',
        { getVariables },
        { rendered: false }
      );
      jest.spyOn(emb as any, 'fetch').mockResolvedValue(undefined);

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
        (ExploreEmbeddableComponent as jest.Mock).mockImplementation(() => null);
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
      (ExploreEmbeddableComponent as jest.Mock).mockImplementation(({ searchProps }) => {
        useEffect(() => {
          mounts++;
        }, []);
        renderedRows = searchProps.rows;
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
        (ExploreEmbeddableComponent as jest.Mock).mockImplementation(() => null);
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

      const updateHandlerSpy = jest.spyOn(emb as any, 'updateHandler').mockResolvedValue(undefined);

      // Same value as initial — skipped
      // @ts-ignore
      emb.handleVariablesChange();
      expect(updateHandlerSpy).not.toHaveBeenCalled();

      // New value — refetches
      (mockInterpolation.interpolate as jest.Mock).mockReturnValue(
        "source = logs | where env = 'staging'"
      );
      // @ts-ignore
      emb.handleVariablesChange();
      expect(updateHandlerSpy).toHaveBeenCalledTimes(1);
      expect(searchSource.setField).toHaveBeenCalledWith(
        'query',
        expect.objectContaining({ query: "source = logs | where env = 'staging'" })
      );

      emb.destroy();
      parent.destroy();
    });
  });
});
