/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { DatasetService } from './dataset_service';
import { coreMock } from '../../../../../../core/public/mocks';
import { DEFAULT_DATA, DataStorage, Dataset, UI_SETTINGS } from 'src/plugins/data/common';
import { DataStructure, IndexPatternField } from '../../../../common';
import { IDataPluginServices } from '../../../types';
import { indexPatternTypeConfig } from './lib';
import { dataPluginMock } from '../../../mocks';
import { IndexPatternsContract } from '../../..';
import { waitFor } from '@testing-library/dom';
import { DuplicateDataViewError } from '../../../../common/data_views/errors/duplicate_data_view';
import { SavedObjectNotFound } from '../../../../../opensearch_dashboards_utils/common';

describe('DatasetService', () => {
  let service: DatasetService;
  let uiSettings: ReturnType<typeof coreMock.createSetup>['uiSettings'];
  let sessionStorage: DataStorage;
  let mockDataPluginServices: jest.Mocked<IDataPluginServices>;
  let indexPatterns: IndexPatternsContract;

  beforeEach(() => {
    uiSettings = coreMock.createSetup().uiSettings;
    uiSettings.get = jest.fn().mockImplementation((setting: string) => {
      if (setting === UI_SETTINGS.SEARCH_MAX_RECENT_DATASETS) {
        return 4;
      }
    });
    sessionStorage = new DataStorage(window.sessionStorage, 'opensearchDashboards.');
    mockDataPluginServices = {} as jest.Mocked<IDataPluginServices>;
    service = new DatasetService(uiSettings, sessionStorage);
    indexPatterns = dataPluginMock.createStartContract().indexPatterns;
    service.init(indexPatterns);
  });

  const mockResult = {
    id: 'test-structure',
    title: 'Test Structure',
    type: 'test-type',
    children: [{ id: 'child1', title: 'Child 1', type: 'test-type' }],
  };

  const mockPath: DataStructure[] = [{ id: 'root', title: 'Root', type: 'root' }];

  const mockType = {
    id: 'test-type',
    title: 'Test Type',
    meta: { icon: { type: 'test' } },
    toDataset: jest.fn(),
    fetch: jest.fn().mockResolvedValue(mockResult),
    fetchFields: jest.fn(),
    supportedLanguages: jest.fn(),
  };

  test('registerType and getType', () => {
    service.registerType(mockType);
    expect(service.getType('test-type')).toBe(mockType);
  });

  test('getTypes returns all registered types', () => {
    const mockType1 = { id: 'type1', title: 'Type 1', meta: { icon: { type: 'test1' } } };
    const mockType2 = { id: 'type2', title: 'Type 2', meta: { icon: { type: 'test2' } } };

    service.registerType(mockType1 as any);
    service.registerType(mockType2 as any);

    const types = service.getTypes();
    expect(types).toHaveLength(2);
    expect(types).toContainEqual(mockType1);
    expect(types).toContainEqual(mockType2);
  });

  test('fetchOptions caches and returns data structures', async () => {
    service.registerType(mockType);

    const result = await service.fetchOptions(mockDataPluginServices, mockPath, 'test-type');

    expect(result).toEqual({
      id: 'test-structure',
      title: 'Test Structure',
      type: 'test-type',
      children: [{ id: 'child1', title: 'Child 1', type: 'test-type' }],
    });

    const cachedResult = await service.fetchOptions(mockDataPluginServices, mockPath, 'test-type');
    expect(cachedResult).toEqual(result);
    expect(mockType.fetch).toHaveBeenCalledTimes(2);
  });

  test('fetchOptions respects cacheOptions', async () => {
    const mockDataStructure = {
      id: 'root',
      title: 'Test Structure',
      type: 'test-type',
      children: [
        {
          id: 'child1',
          title: 'Child 1',
          type: 'test-type',
        },
      ],
    };

    const fetchMock = jest.fn().mockResolvedValue(mockDataStructure);

    const mockTypeWithCache = {
      id: 'test-type',
      title: 'Test Type',
      meta: {
        icon: { type: 'test' },
        cacheOptions: true,
      },
      fetch: fetchMock,
      toDataset: jest.fn(),
      fetchFields: jest.fn(),
      supportedLanguages: jest.fn(),
    };

    service.registerType(mockTypeWithCache);
    service.clearCache(); // Ensure clean state

    // First call should fetch
    const result = await service.fetchOptions(mockDataPluginServices, mockPath, 'test-type');
    expect(result).toMatchObject(mockDataStructure);

    // Clear fetch mock call count
    fetchMock.mockClear();

    // Second call should use cache
    const cachedResult = await service.fetchOptions(mockDataPluginServices, mockPath, 'test-type');
    expect(cachedResult).toMatchObject(mockDataStructure);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test('clear cache', async () => {
    service.registerType(mockType);

    await service.fetchOptions(mockDataPluginServices, mockPath, 'test-type');
    expect(sessionStorage.keys().length === 1);

    service.clearCache();
    expect(sessionStorage.keys().length === 0);
  });

  test('caching object correctly sets last cache time', async () => {
    const time = Date.now();
    Date.now = jest.fn(() => time);

    const mockTypeWithCache = {
      ...mockType,
      meta: {
        ...mockType.meta,
        cacheOptions: true,
      },
    };

    service.registerType(mockTypeWithCache);
    await service.fetchOptions(mockDataPluginServices, mockPath, 'test-type');

    expect(service.getLastCacheTime()).toEqual(time);
  });

  test('calling cacheDataset on dataset caches it', async () => {
    const mockDataset = {
      id: 'test-dataset',
      title: 'Test Dataset',
      type: mockType.id,
    } as Dataset;
    service.registerType(mockType);

    await service.cacheDataset(mockDataset, mockDataPluginServices);
    expect(indexPatterns.create).toHaveBeenCalledTimes(1);
    expect(indexPatterns.saveToCache).toHaveBeenCalledTimes(1);
  });

  test("cacheDataset gives the type's data view the meta fields the type names", async () => {
    const view = { setMetaFields: jest.fn() };
    (indexPatterns.create as jest.Mock).mockResolvedValue(view);
    // A type whose data isn't OpenSearch documents names none.
    service.registerType({
      ...mockType,
      id: 'external-type',
      meta: { ...mockType.meta, metaFields: [] },
    });
    await service.cacheDataset(
      { id: 'external::1', title: 'External', type: 'external-type' } as Dataset,
      mockDataPluginServices
    );
    expect(view.setMetaFields).toHaveBeenCalledWith([]);
    expect(indexPatterns.saveToCache).toHaveBeenCalledWith('external::1', view);
  });

  test('cacheDataset leaves the meta fields of a type that names none as they are', async () => {
    const view = { setMetaFields: jest.fn() };
    (indexPatterns.create as jest.Mock).mockResolvedValue(view);
    service.registerType(mockType);
    await service.cacheDataset(
      { id: 'test-dataset', title: 'Test Dataset', type: mockType.id } as Dataset,
      mockDataPluginServices
    );
    expect(view.setMetaFields).not.toHaveBeenCalled();
  });

  describe('cacheDataset without the default cache (data views)', () => {
    const buildDataViewServices = (view: { setMetaFields: jest.Mock }) => {
      const dataViews = { create: jest.fn().mockResolvedValue(view), saveToCache: jest.fn() };
      const services = {
        ...mockDataPluginServices,
        data: { ...dataPluginMock.createStartContract(), dataViews },
      } as unknown as IDataPluginServices;
      return { dataViews, services };
    };

    test("gives the type's data view the meta fields the type names", async () => {
      const view = { setMetaFields: jest.fn() };
      const { dataViews, services } = buildDataViewServices(view);
      service.registerType({
        ...mockType,
        id: 'external-type',
        meta: { ...mockType.meta, metaFields: [] },
      });
      await service.cacheDataset(
        { id: 'external::1', title: 'External', type: 'external-type' } as Dataset,
        services,
        false
      );
      expect(view.setMetaFields).toHaveBeenCalledWith([]);
      expect(dataViews.saveToCache).toHaveBeenCalledWith('external::1', view);
    });

    test('leaves the meta fields of a type that names none as they are', async () => {
      const view = { setMetaFields: jest.fn() };
      const { dataViews, services } = buildDataViewServices(view);
      service.registerType(mockType);
      await service.cacheDataset(
        { id: 'test::dataset', title: 'Test Dataset', type: mockType.id } as Dataset,
        services,
        false
      );
      expect(view.setMetaFields).not.toHaveBeenCalled();
      expect(dataViews.saveToCache).toHaveBeenCalledWith('test::dataset', view);
    });
  });

  test('calling cacheDataset on index pattern does not cache it', async () => {
    service.registerType(indexPatternTypeConfig);
    const mockDataset = {
      id: 'test-index-pattern',
      title: 'Test Index Pattern',
      type: DEFAULT_DATA.SET_TYPES.INDEX_PATTERN,
    } as Dataset;

    await service.cacheDataset(mockDataset, mockDataPluginServices);
    expect(indexPatterns.create).toHaveBeenCalledTimes(0);
    expect(indexPatterns.saveToCache).toHaveBeenCalledTimes(0);
  });

  describe('cacheDataset with a saved dataset', () => {
    const savedDataset = {
      id: 'saved-dataset',
      title: 'logs*',
      type: mockType.id,
    } as Dataset;

    const buildServices = (dataViews: Record<string, jest.Mock>) =>
      ({
        ...mockDataPluginServices,
        data: { ...dataPluginMock.createStartContract(), dataViews },
      }) as unknown as IDataPluginServices;

    // Round-trip specs through the real field serializer so fixtures match what a saved object
    // stores (e.g. `searchable` is always a boolean, undefined `esTypes` is dropped).
    const toSavedSpec = (spec: Record<string, unknown>) =>
      JSON.parse(JSON.stringify(new IndexPatternField(spec as any, spec.name as string)));

    const buildSavedView = (
      fieldSpecs: Array<Record<string, unknown>> = [
        { name: 'message', type: 'string', esTypes: ['text'], searchable: true },
      ],
      extra: Record<string, unknown> = {}
    ) => ({
      id: 'saved-dataset',
      version: 'v1',
      fields: {
        getAll: () => fieldSpecs.map((spec) => ({ scripted: false, spec: toSavedSpec(spec) })),
      },
      ...extra,
    });

    const buildAdHocDataViews = (lookupError: Error) => ({
      get: jest
        .fn()
        .mockImplementation((_id: string, onlyCheckCache?: boolean) =>
          onlyCheckCache ? Promise.resolve(undefined) : Promise.reject(lookupError)
        ),
      clearCache: jest.fn(),
    });

    beforeEach(() => {
      mockType.fetchFields.mockClear();
      service.registerType(mockType);
    });

    test('loads the saved object instead of caching a temporary view', async () => {
      const dataViews = {
        get: jest.fn().mockResolvedValueOnce(undefined).mockResolvedValueOnce(buildSavedView()),
        clearCache: jest.fn(),
        refreshFields: jest.fn(),
      };

      await service.cacheDataset(savedDataset, buildServices(dataViews));

      expect(dataViews.get).toHaveBeenNthCalledWith(1, 'saved-dataset', true);
      expect(dataViews.clearCache).toHaveBeenCalledWith('saved-dataset', false);
      expect(dataViews.get).toHaveBeenNthCalledWith(2, 'saved-dataset');
      expect(dataViews.refreshFields).not.toHaveBeenCalled();
      expect(mockType.fetchFields).not.toHaveBeenCalled();
      expect(indexPatterns.create).not.toHaveBeenCalled();
    });

    test('keeps an already cached saved-object view without refetching', async () => {
      const dataViews = {
        get: jest.fn().mockResolvedValue(buildSavedView()),
        clearCache: jest.fn(),
      };

      await service.cacheDataset(savedDataset, buildServices(dataViews));

      expect(dataViews.get).toHaveBeenCalledTimes(1);
      expect(dataViews.clearCache).not.toHaveBeenCalled();
      expect(indexPatterns.create).not.toHaveBeenCalled();
    });

    test('refreshes saved fields in memory when they were saved from stripped fetchFields', async () => {
      // What the INDEXES fetchFields output used to be: no searchable, no esTypes.
      const savedView = buildSavedView([
        { name: 'message', type: 'string', aggregatable: false },
        { name: 'level', type: 'string', aggregatable: true },
      ]);
      expect(savedView.fields.getAll()[0].spec).toMatchObject({ searchable: false });
      const dataViews = {
        get: jest.fn().mockResolvedValueOnce(undefined).mockResolvedValueOnce(savedView),
        clearCache: jest.fn(),
        refreshFields: jest.fn(),
      };

      await service.cacheDataset(savedDataset, buildServices(dataViews));

      expect(dataViews.refreshFields).toHaveBeenCalledWith(savedView);
      expect(indexPatterns.create).not.toHaveBeenCalled();
    });

    test('does not refresh saved fields that carry real mapping types', async () => {
      const savedView = buildSavedView([
        { name: 'payload', type: 'object', esTypes: ['object'], searchable: false },
      ]);
      const dataViews = {
        get: jest.fn().mockResolvedValueOnce(undefined).mockResolvedValueOnce(savedView),
        clearCache: jest.fn(),
        refreshFields: jest.fn(),
      };

      await service.cacheDataset(savedDataset, buildServices(dataViews));

      expect(dataViews.refreshFields).not.toHaveBeenCalled();
    });

    test('fills in signalType when the saved object has none', async () => {
      const savedView = buildSavedView();
      const dataViews = {
        get: jest.fn().mockResolvedValue(savedView),
        clearCache: jest.fn(),
      };

      await service.cacheDataset(savedDataset, buildServices(dataViews), true, 'logs');

      expect(savedView).toHaveProperty('signalType', 'logs');
    });

    test('keeps the saved signalType over the caller value', async () => {
      const savedView = buildSavedView(undefined, { signalType: 'traces' });
      const dataViews = {
        get: jest.fn().mockResolvedValue(savedView),
        clearCache: jest.fn(),
      };

      await service.cacheDataset(savedDataset, buildServices(dataViews), true, 'logs');

      expect(savedView).toHaveProperty('signalType', 'traces');
    });

    test("gives the saved view the meta fields the dataset's type names", async () => {
      const savedView = buildSavedView(undefined, { setMetaFields: jest.fn() });
      const dataViews = {
        get: jest.fn().mockResolvedValue(savedView),
        clearCache: jest.fn(),
      };
      service.registerType({ ...mockType, meta: { ...mockType.meta, metaFields: [] } });

      await service.cacheDataset(savedDataset, buildServices(dataViews));

      expect(savedView.setMetaFields).toHaveBeenCalledWith([]);
      expect(indexPatterns.create).not.toHaveBeenCalled();
    });

    test('leaves the saved view meta fields alone when the type names none', async () => {
      const savedView = buildSavedView(undefined, { setMetaFields: jest.fn() });
      const dataViews = {
        get: jest.fn().mockResolvedValue(savedView),
        clearCache: jest.fn(),
      };

      await service.cacheDataset(savedDataset, buildServices(dataViews));

      expect(savedView.setMetaFields).not.toHaveBeenCalled();
    });

    test('remembers datasets without a saved object and skips the lookup next time', async () => {
      const dataViews = buildAdHocDataViews(
        new SavedObjectNotFound('index-pattern', 'saved-dataset')
      );
      const services = buildServices(dataViews);

      await service.cacheDataset(savedDataset, services);
      expect(indexPatterns.create).toHaveBeenCalledTimes(1);
      expect(dataViews.get).toHaveBeenCalledTimes(2);

      await service.cacheDataset(savedDataset, services);
      expect(indexPatterns.create).toHaveBeenCalledTimes(2);
      expect(dataViews.get).toHaveBeenCalledTimes(2);
    });

    test('retries the lookup after a transient failure', async () => {
      const dataViews = buildAdHocDataViews(new Error('Internal Server Error'));
      const services = buildServices(dataViews);

      await service.cacheDataset(savedDataset, services);
      expect(indexPatterns.create).toHaveBeenCalledTimes(1);

      await service.cacheDataset(savedDataset, services);
      expect(indexPatterns.create).toHaveBeenCalledTimes(2);
      expect(dataViews.get).toHaveBeenCalledTimes(4);
    });

    test('skips the lookup for ad-hoc selector ids', async () => {
      const dataViews = buildAdHocDataViews(new Error('should not be called'));

      await service.cacheDataset(
        { ...savedDataset, id: 'data-source-id::logs-2026' },
        buildServices(dataViews)
      );

      expect(dataViews.get).not.toHaveBeenCalled();
      expect(indexPatterns.create).toHaveBeenCalledTimes(1);
    });
  });

  test('cacheDataset passes signalType and schemaMappings to index pattern spec', async () => {
    const mockDataset = {
      id: 'test-dataset',
      title: 'Test Dataset',
      type: mockType.id,
      schemaMappings: { otelLogs: { traceId: 'trace.id' } },
    } as Dataset;
    service.registerType(mockType);

    await service.cacheDataset(mockDataset, mockDataPluginServices, true, 'logs');
    expect(indexPatterns.create).toHaveBeenCalledWith(
      expect.objectContaining({
        signalType: 'logs',
        schemaMappings: { otelLogs: { traceId: 'trace.id' } },
      }),
      true
    );
  });

  test('cacheDataset passes dataSourceMeta when dataSource has meta', async () => {
    const mockDataset = {
      id: 'test-dataset',
      title: 'Test Dataset',
      type: mockType.id,
      dataSource: {
        id: 'ds-1',
        title: 'Data Source 1',
        type: 'OpenSearch',
        version: '1.0',
        meta: { prometheusUrl: 'http://localhost:9090', customField: 'value' },
      },
    } as Dataset;
    service.registerType(mockType);

    await service.cacheDataset(mockDataset, mockDataPluginServices);
    expect(indexPatterns.create).toHaveBeenCalledWith(
      expect.objectContaining({
        dataSourceMeta: { prometheusUrl: 'http://localhost:9090', customField: 'value' },
      }),
      true
    );
  });

  test('cacheDataset sets dataSourceMeta to undefined when dataSource has no meta', async () => {
    const mockDataset = {
      id: 'test-dataset',
      title: 'Test Dataset',
      type: mockType.id,
      dataSource: {
        id: 'ds-1',
        title: 'Data Source 1',
        type: 'OpenSearch',
        version: '1.0',
      },
    } as Dataset;
    service.registerType(mockType);

    await service.cacheDataset(mockDataset, mockDataPluginServices);
    expect(indexPatterns.create).toHaveBeenCalledWith(
      expect.objectContaining({
        dataSourceMeta: undefined,
      }),
      true
    );
  });

  test('saveDataset creates and saves a new dataset without data source', async () => {
    const mockDataset = {
      id: 'test-dataset',
      title: 'Test Dataset',
      displayName: 'My Dataset',
      description: 'Test description',
      type: mockType.id,
      timeFieldName: 'timestamp',
      schemaMappings: { otelLogs: { spanId: 'span.id' } },
      // No dataSource property
    } as Dataset;

    const mockCreatedDataView = {
      id: 'generated-uuid-1234',
    };

    const mockDataViews = {
      createAndSave: jest.fn().mockResolvedValue(mockCreatedDataView),
    };

    const servicesWithDataViews = {
      ...mockDataPluginServices,
      data: {
        ...dataPluginMock.createStartContract(),
        dataViews: mockDataViews as any,
      },
    };

    service.registerType(mockType);
    await service.saveDataset(mockDataset, servicesWithDataViews, 'metrics');

    // Should call createAndSave without the ID to allow UUID generation
    expect(mockDataViews.createAndSave).toHaveBeenCalledWith(
      expect.objectContaining({
        id: undefined, // Should be undefined for datasets without data source
        title: 'Test Dataset',
        displayName: 'My Dataset',
        description: 'Test description',
        timeFieldName: 'timestamp',
        signalType: 'metrics',
        schemaMappings: { otelLogs: { spanId: 'span.id' } },
      }),
      undefined,
      false,
      false
    );

    // Should update the dataset with the generated UUID
    expect(mockDataset.id).toBe('generated-uuid-1234');
  });

  test('saveDataset creates and saves a new dataset with data source', async () => {
    const mockDataset = {
      id: 'test-dataset',
      title: 'Test Dataset',
      displayName: 'My Dataset',
      description: 'Test description',
      type: mockType.id,
      timeFieldName: 'timestamp',
      schemaMappings: { otelLogs: { spanId: 'span.id' } },
      dataSource: {
        id: 'data-source-123',
        title: 'My Data Source',
        type: 'OpenSearch',
        version: '1.0',
      },
    } as Dataset;

    const mockCreatedDataView = {
      id: 'data-source-123_generated-uuid-5678',
    };

    const mockDataViews = {
      createAndSave: jest.fn().mockResolvedValue(mockCreatedDataView),
    };

    const servicesWithDataViews = {
      ...mockDataPluginServices,
      data: {
        ...dataPluginMock.createStartContract(),
        dataViews: mockDataViews as any,
      },
    };

    service.registerType(mockType);
    await service.saveDataset(mockDataset, servicesWithDataViews, 'metrics');

    // Should call createAndSave with data source prefixed ID
    expect(mockDataViews.createAndSave).toHaveBeenCalledWith(
      expect.objectContaining({
        id: expect.stringMatching(/^data-source-123_[0-9a-f-]{36}$/), // Should match data-source-id_uuid pattern
        title: 'Test Dataset',
        displayName: 'My Dataset',
        description: 'Test description',
        timeFieldName: 'timestamp',
        signalType: 'metrics',
        schemaMappings: { otelLogs: { spanId: 'span.id' } },
        dataSourceRef: {
          id: 'data-source-123',
          name: 'My Data Source',
          type: 'OpenSearch',
          version: '1.0',
        },
      }),
      undefined,
      false,
      false
    );

    // Should update the dataset with the generated UUID
    expect(mockDataset.id).toBe('data-source-123_generated-uuid-5678');
  });

  test('saveDataset does not save index pattern datasets', async () => {
    const mockDataset = {
      id: 'test-index-pattern',
      title: 'Test Index Pattern',
      type: DEFAULT_DATA.SET_TYPES.INDEX_PATTERN,
    } as Dataset;

    const mockDataViews = {
      createAndSave: jest.fn(),
    };

    const servicesWithDataViews = {
      ...mockDataPluginServices,
      data: {
        ...dataPluginMock.createStartContract(),
        dataViews: mockDataViews as any,
      },
    };

    service.registerType(indexPatternTypeConfig);
    await service.saveDataset(mockDataset, servicesWithDataViews);

    expect(mockDataViews.createAndSave).not.toHaveBeenCalled();
  });

  describe('saveDataset fields', () => {
    const fields = [{ name: 'Time', type: 'date', searchable: true, aggregatable: true }];
    let mockDataViews: { createAndSave: jest.Mock };
    let servicesWithDataViews: Partial<IDataPluginServices>;

    beforeEach(() => {
      mockDataViews = { createAndSave: jest.fn().mockResolvedValue({ id: 'saved-id' }) };
      servicesWithDataViews = {
        ...mockDataPluginServices,
        data: { ...dataPluginMock.createStartContract(), dataViews: mockDataViews as any },
      };
    });

    test('leaves the fields of OpenSearch index datasets to the server', async () => {
      const indexType = { ...mockType, id: DEFAULT_DATA.SET_TYPES.INDEX, fetchFields: jest.fn() };
      service.registerType(indexType);

      await service.saveDataset(
        { id: 'logs', title: 'logs-*', type: DEFAULT_DATA.SET_TYPES.INDEX } as Dataset,
        servicesWithDataViews
      );

      expect(indexType.fetchFields).not.toHaveBeenCalled();
      expect(mockDataViews.createAndSave).toHaveBeenCalledWith(
        expect.objectContaining({ fields: {} }),
        undefined,
        false,
        false
      );
    });

    test('saves the fields that other dataset types provide', async () => {
      const otherType = { ...mockType, fetchFields: jest.fn().mockResolvedValue(fields) };
      service.registerType(otherType);

      await service.saveDataset(
        { id: 'metrics', title: 'metrics', type: otherType.id } as Dataset,
        servicesWithDataViews
      );

      expect(otherType.fetchFields).toHaveBeenCalled();
      expect(mockDataViews.createAndSave).toHaveBeenCalledWith(
        expect.objectContaining({ fields }),
        undefined,
        false,
        false
      );
    });
  });

  test('addRecentDataset adds a dataset', () => {
    const mockDataset1: Dataset = {
      id: 'dataset1',
      title: 'Dataset 1',
      type: 'test-type',
      timeFieldName: 'timestamp',
    };

    service.addRecentDataset(mockDataset1);
    const recents = service.getRecentDatasets();
    // TODO: https://github.com/opensearch-project/OpenSearch-Dashboards/issues/8814
    expect(recents.length).toEqual(0);
    // expect(recents).toContainEqual(mockDataset1);
    // expect(recents.length).toEqual(1);
    // expect(sessionStorage.get('recentDatasets')).toContainEqual(mockDataset1);
  });

  test('getRecentDatasets returns all datasets', () => {
    for (let i = 0; i < 4; i++) {
      service.addRecentDataset({
        id: `dataset${i}`,
        title: `Dataset ${i}`,
        type: 'test-type',
        timeFieldName: 'timestamp',
      });
    }
    // TODO: https://github.com/opensearch-project/OpenSearch-Dashboards/issues/8814
    expect(service.getRecentDatasets().length).toEqual(0);
    // expect(service.getRecentDatasets().length).toEqual(4);
    // for (let i = 0; i < 4; i++) {
    //   const mockDataset = {
    //     id: `dataset${i}`,
    //     title: `Dataset ${i}`,
    //     type: 'test-type',
    //     timeFieldName: 'timestamp',
    //   };
    //   expect(service.getRecentDatasets()).toContainEqual(mockDataset);
    //   expect(sessionStorage.get('recentDatasets')).toContainEqual(mockDataset);
    // }
  });

  test('addRecentDatasets respects max size', () => {
    for (let i = 0; i < 5; i++) {
      service.addRecentDataset({
        id: `dataset${i}`,
        title: `Dataset ${i}`,
        type: 'test-type',
        timeFieldName: 'timestamp',
      });
    }
    // TODO: https://github.com/opensearch-project/OpenSearch-Dashboards/issues/8814
    expect(service.getRecentDatasets().length).toEqual(0);
    // expect(service.getRecentDatasets().length).toEqual(4);
  });

  test('fetchDefaultDataset preserves the saved object type for non-INDEX_PATTERN datasets', async () => {
    jest.clearAllMocks();
    uiSettings = coreMock.createSetup().uiSettings;
    uiSettings.get = jest.fn().mockImplementation((setting: string) => {
      if (setting === UI_SETTINGS.SEARCH_MAX_RECENT_DATASETS) return 4;
      if (setting === 'defaultIndex') return 'id';
      if (setting === UI_SETTINGS.QUERY_ENHANCEMENTS_ENABLED) return true;
    });
    sessionStorage = new DataStorage(window.sessionStorage, 'opensearchDashboards.');
    service = new DatasetService(uiSettings, sessionStorage);

    indexPatterns = {
      ...dataPluginMock.createStartContract().indexPatterns,
      get: jest.fn().mockResolvedValue({
        id: 'id',
        title: 'my-index-*',
        type: DEFAULT_DATA.SET_TYPES.INDEX,
        dataSourceRef: { id: 'datasource-id' },
      }),
      getDataSource: jest.fn().mockResolvedValue({
        id: 'datasource-id',
        attributes: {
          title: 'DataSource',
          dataSourceEngineType: 'OpenSearch',
          dataSourceVersion: '2.17.0',
        },
      }),
    } as unknown as IndexPatternsContract;
    service.init(indexPatterns);

    await waitFor(() => {
      const def = service.getDefault();
      expect(def?.type).toBe(DEFAULT_DATA.SET_TYPES.INDEX);
      expect(def?.dataSource).toMatchObject({
        id: 'datasource-id',
        title: 'DataSource',
        type: 'OpenSearch',
        engineType: 'OpenSearch',
        version: '2.17.0',
      });
    });
  });

  test('fetchDefaultDataset defaults to INDEX_PATTERN when saved object type is missing', async () => {
    jest.clearAllMocks();
    uiSettings = coreMock.createSetup().uiSettings;
    uiSettings.get = jest.fn().mockImplementation((setting: string) => {
      if (setting === UI_SETTINGS.SEARCH_MAX_RECENT_DATASETS) return 4;
      if (setting === 'defaultIndex') return 'id';
      if (setting === UI_SETTINGS.QUERY_ENHANCEMENTS_ENABLED) return true;
    });
    sessionStorage = new DataStorage(window.sessionStorage, 'opensearchDashboards.');
    service = new DatasetService(uiSettings, sessionStorage);

    indexPatterns = {
      ...dataPluginMock.createStartContract().indexPatterns,
      get: jest.fn().mockResolvedValue({
        id: 'id',
        title: 'my-index-*',
      }),
      getDataSource: jest.fn().mockResolvedValue(undefined),
    } as unknown as IndexPatternsContract;
    service.init(indexPatterns);

    await waitFor(() => {
      const def = service.getDefault();
      expect(def?.type).toBe(DEFAULT_DATA.SET_TYPES.INDEX_PATTERN);
    });
  });

  test('refreshDefault resolves a default index pattern changed after initialization', async () => {
    let defaultIndex = 'logs';
    uiSettings = coreMock.createSetup().uiSettings;
    uiSettings.get = jest.fn().mockImplementation((setting: string) => {
      if (setting === UI_SETTINGS.SEARCH_MAX_RECENT_DATASETS) return 4;
      if (setting === UI_SETTINGS.QUERY_ENHANCEMENTS_ENABLED) return true;
      if (setting === 'defaultIndex') return defaultIndex;
    });
    sessionStorage = new DataStorage(window.sessionStorage, 'opensearchDashboards.');
    service = new DatasetService(uiSettings, sessionStorage);
    indexPatterns = {
      ...dataPluginMock.createStartContract().indexPatterns,
      get: jest.fn().mockImplementation(async (id: string) => ({
        id,
        title: id,
        type: DEFAULT_DATA.SET_TYPES.INDEX_PATTERN,
      })),
    } as unknown as IndexPatternsContract;

    await service.init(indexPatterns);
    expect(service.getDefault()?.id).toBe('logs');
    expect(indexPatterns.get).toHaveBeenCalledTimes(1);

    await service.refreshDefault();
    expect(indexPatterns.get).toHaveBeenCalledTimes(1);

    defaultIndex = 'ecommerce';
    await service.refreshDefault();

    expect(service.getDefault()?.id).toBe('ecommerce');
    expect(indexPatterns.get).toHaveBeenCalledTimes(2);
  });

  test('test get default dataset ', async () => {
    jest.clearAllMocks();
    uiSettings = coreMock.createSetup().uiSettings;
    uiSettings.get = jest.fn().mockImplementation((setting: string) => {
      if (setting === UI_SETTINGS.SEARCH_MAX_RECENT_DATASETS) {
        return 4;
      } else if (setting === 'defaultIndex') {
        return 'id';
      } else if (setting === UI_SETTINGS.QUERY_ENHANCEMENTS_ENABLED) {
        return true;
      }
    });
    sessionStorage = new DataStorage(window.sessionStorage, 'opensearchDashboards.');
    mockDataPluginServices = {} as jest.Mocked<IDataPluginServices>;
    service = new DatasetService(uiSettings, sessionStorage);
    indexPatterns = {
      ...dataPluginMock.createStartContract().indexPatterns,
      getDataSource: jest.fn().mockReturnValue(
        Promise.resolve({
          id: 'id',
          attributes: {
            title: 'datasource',
            dataSourceEngineType: 'OpenSearch',
          },
        })
      ),
    };
    service.init(indexPatterns);

    await waitFor(() => {
      expect(service.getDefault()?.dataSource).toMatchObject({
        id: 'id',
        title: 'datasource',
        type: 'OpenSearch',
      });
    });

    indexPatterns = {
      ...dataPluginMock.createStartContract().indexPatterns,
      getDataSource: jest.fn().mockReturnValue(Promise.resolve()),
    };
    service.init(indexPatterns);

    await waitFor(() => {
      expect(service.getDefault()?.dataSource).toBe(undefined);
    });
  });

  describe('saveDataset error handling', () => {
    test('re-throws DuplicateDataViewError without wrapping by error name', async () => {
      const mockDataset = {
        id: 'test-dataset',
        title: 'Test Dataset',
        type: mockType.id,
      } as Dataset;

      const duplicateError = new DuplicateDataViewError('Duplicate data view: Test Dataset');

      const mockDataViews = {
        createAndSave: jest.fn().mockRejectedValue(duplicateError),
      };

      const servicesWithDataViews = {
        ...mockDataPluginServices,
        data: {
          ...dataPluginMock.createStartContract(),
          dataViews: mockDataViews as any,
        },
      };

      service.registerType(mockType);

      await expect(service.saveDataset(mockDataset, servicesWithDataViews)).rejects.toThrow(
        DuplicateDataViewError
      );
      await expect(service.saveDataset(mockDataset, servicesWithDataViews)).rejects.toThrow(
        'Duplicate data view: Test Dataset'
      );
    });

    test('re-throws DuplicateDataViewError without wrapping by message pattern', async () => {
      const mockDataset = {
        id: 'test-dataset',
        title: 'Test Dataset',
        type: mockType.id,
      } as Dataset;

      const duplicateError = new Error('Duplicate data view: Test Dataset');

      const mockDataViews = {
        createAndSave: jest.fn().mockRejectedValue(duplicateError),
      };

      const servicesWithDataViews = {
        ...mockDataPluginServices,
        data: {
          ...dataPluginMock.createStartContract(),
          dataViews: mockDataViews as any,
        },
      };

      service.registerType(mockType);

      await expect(service.saveDataset(mockDataset, servicesWithDataViews)).rejects.toThrow(
        'Duplicate data view: Test Dataset'
      );
    });

    test('wraps other errors in "Failed to save dataset" error', async () => {
      const mockDataset = {
        id: 'test-dataset',
        title: 'Test Dataset',
        type: mockType.id,
      } as Dataset;

      const networkError = new Error('Network connection failed');

      const mockDataViews = {
        createAndSave: jest.fn().mockRejectedValue(networkError),
      };

      const servicesWithDataViews = {
        ...mockDataPluginServices,
        data: {
          ...dataPluginMock.createStartContract(),
          dataViews: mockDataViews as any,
        },
      };

      service.registerType(mockType);

      await expect(service.saveDataset(mockDataset, servicesWithDataViews)).rejects.toThrow(
        'Failed to save dataset: test-dataset'
      );
    });

    test('throws "Failed to save dataset" when createAndSave throws generic error', async () => {
      const mockDataset = {
        id: 'test-dataset',
        title: 'Test Dataset',
        type: mockType.id,
      } as Dataset;

      const mockDataViews = {
        createAndSave: jest.fn().mockRejectedValue(new Error('Unknown error')),
      };

      const servicesWithDataViews = {
        ...mockDataPluginServices,
        data: {
          ...dataPluginMock.createStartContract(),
          dataViews: mockDataViews as any,
        },
      };

      service.registerType(mockType);

      await expect(service.saveDataset(mockDataset, servicesWithDataViews)).rejects.toThrow(
        'Failed to save dataset'
      );
    });

    test('does not update dataset ID when createAndSave returns undefined', async () => {
      const originalId = 'test-dataset';
      const mockDataset = {
        id: originalId,
        title: 'Test Dataset',
        type: mockType.id,
      } as Dataset;

      const mockDataViews = {
        createAndSave: jest.fn().mockResolvedValue(undefined),
      };

      const servicesWithDataViews = {
        ...mockDataPluginServices,
        data: {
          ...dataPluginMock.createStartContract(),
          dataViews: mockDataViews as any,
        },
      };

      service.registerType(mockType);
      await service.saveDataset(mockDataset, servicesWithDataViews);

      // Dataset ID should remain unchanged when no ID is returned
      expect(mockDataset.id).toBe(originalId);
    });

    test('does not update dataset ID when createAndSave returns object without ID', async () => {
      const originalId = 'test-dataset';
      const mockDataset = {
        id: originalId,
        title: 'Test Dataset',
        type: mockType.id,
      } as Dataset;

      const mockDataViews = {
        createAndSave: jest.fn().mockResolvedValue({}),
      };

      const servicesWithDataViews = {
        ...mockDataPluginServices,
        data: {
          ...dataPluginMock.createStartContract(),
          dataViews: mockDataViews as any,
        },
      };

      service.registerType(mockType);
      await service.saveDataset(mockDataset, servicesWithDataViews);

      // Dataset ID should remain unchanged when no ID is returned
      expect(mockDataset.id).toBe(originalId);
    });
  });

  describe('features', () => {
    const acmeLogs = {
      ...mockType,
      id: 'acme-logs',
      title: 'acme-logs',
      meta: {
        icon: { type: 'test' },
        features: {
          supported: ['visualization'],
          except: ['visualization.styleOptions'],
          unsupported: {
            'dashboard.queryBar': { reason: 'acme-logs panels run their own query.' },
          },
        },
      },
    };

    test('registers the built-in features with titles and default reasons', () => {
      const ids = service.getFeatures().map((feature) => feature.id);
      expect(ids).toEqual(
        expect.arrayContaining([
          'dashboard.queryBar',
          'dashboard.filters',
          'dashboard.clickToFilter',
          'dashboard.selectRange',
          'dashboard.variables',
          'visualization.transformations',
          'visualization.styleOptions',
        ])
      );
      for (const feature of service.getFeatures()) {
        expect(feature.title).toBeTruthy();
        expect(feature.defaultReason).toBeTruthy();
      }
    });

    test('registerFeature and getFeature', () => {
      const feature = { id: 'acme.export', title: 'Export', defaultReason: 'No export.' };
      service.registerFeature(feature);
      expect(service.getFeature('acme.export')).toBe(feature);
      expect(service.getFeatures()).toContain(feature);
    });

    test("getFeatureSupport answers from the dataset's registered type", () => {
      service.registerType(acmeLogs);
      const dataset = { type: 'acme-logs' };

      expect(service.getFeatureSupport(dataset, 'visualization.transformations')).toEqual({
        supported: true,
      });
      expect(service.getFeatureSupport(dataset, 'dashboard.queryBar')).toEqual({
        supported: false,
        display: 'disabled',
        reason: 'acme-logs panels run their own query.',
      });
    });

    test("getFeatureSupport falls back to the feature's default reason", () => {
      service.registerType(acmeLogs);

      expect(
        service.getFeatureSupport({ type: 'acme-logs' }, 'visualization.styleOptions')
      ).toEqual({
        supported: false,
        display: 'disabled',
        reason: "This dataset doesn't support these style options.",
      });
    });

    test('getFeatureSupport uses the closest registered feature above an unregistered one', () => {
      service.registerType(acmeLogs);
      service.registerFeature({ id: 'acme', title: 'Acme', defaultReason: 'No acme features.' });

      expect(
        service.getFeatureSupport({ type: 'acme-logs' }, 'visualization.styleOptions.legend')
      ).toEqual({
        supported: false,
        display: 'disabled',
        reason: "This dataset doesn't support these style options.",
      });
      expect(service.getFeatureSupport({ type: 'acme-logs' }, 'acme.export.csv')).toEqual({
        supported: false,
        display: 'disabled',
        reason: 'No acme features.',
      });
      expect(service.getFeatureSupport({ type: 'acme-logs' }, 'other.feature')).toEqual({
        supported: false,
        display: 'disabled',
        reason: "This dataset doesn't support this feature.",
      });
    });

    test('getFeatureSupport supports every feature without a dataset or a registered type', () => {
      expect(service.getFeatureSupport(undefined, 'dashboard.queryBar')).toEqual({
        supported: true,
      });
      expect(service.getFeatureSupport({ type: 'acme-unknown' }, 'dashboard.queryBar')).toEqual({
        supported: true,
      });
    });

    test('the built-in OpenSearch types support every feature, including ones added later', () => {
      uiSettings.get = jest.fn().mockImplementation((setting: string) => {
        if (setting === UI_SETTINGS.SEARCH_MAX_RECENT_DATASETS) return 4;
        if (setting === UI_SETTINGS.QUERY_ENHANCEMENTS_ENABLED) return true;
      });
      service = new DatasetService(uiSettings, sessionStorage);

      for (const type of [DEFAULT_DATA.SET_TYPES.INDEX_PATTERN, DEFAULT_DATA.SET_TYPES.INDEX]) {
        expect(service.getType(type)?.meta.features).toEqual({ supported: 'all' });
        for (const featureId of [
          ...service.getFeatures().map((feature) => feature.id),
          'acme.export',
        ]) {
          expect(service.getFeatureSupport({ type }, featureId)).toEqual({ supported: true });
        }
      }
    });
  });
});
