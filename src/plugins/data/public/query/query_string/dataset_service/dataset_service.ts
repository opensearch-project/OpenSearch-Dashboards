/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { v4 as uuidv4 } from 'uuid';
import LRUCache from 'lru-cache';
import { CoreStart } from 'opensearch-dashboards/public';
import { i18n } from '@osd/i18n';
import {
  CachedDataStructure,
  DATA_STRUCTURE_META_TYPES,
  Dataset,
  DatasetFeatureConfig,
  datasetFeatureCovers,
  DatasetFeatureId,
  getDatasetFeatureSupport,
  ResolvedDatasetFeatureSupport,
  DataStorage,
  DataStructure,
  DEFAULT_DATA,
  IndexPatternFieldMap,
  IndexPatternSpec,
  UI_SETTINGS,
} from '../../../../common';
import { SavedObjectNotFound } from '../../../../../opensearch_dashboards_utils/common';
import { IndexPatternsContract } from '../../../index_patterns';
import { IDataPluginServices } from '../../../types';
import { getDefaultDatasetFeatures, indexPatternTypeConfig, indexTypeConfig } from './lib';
import { DatasetTypeConfig, DataStructureFetchOptions } from './types';

export type DatasetFilter = (dataset: Dataset) => boolean;

interface AppDatasetFilter {
  appId: string;
  filter: DatasetFilter;
}

export class DatasetService {
  private indexPatterns?: IndexPatternsContract;
  private defaultDataset?: Dataset;
  private defaultDatasetId?: string;
  private typesRegistry: Map<string, DatasetTypeConfig> = new Map();
  private featuresRegistry: Map<string, DatasetFeatureConfig> = new Map();
  private recentDatasets: LRUCache<string, Dataset>;
  private datasetFilters: AppDatasetFilter[] = [];
  // Dataset ids confirmed to have no saved object, so cacheDataset skips the lookup next time.
  private adHocDatasetIds: Set<string> = new Set();

  constructor(
    private readonly uiSettings: CoreStart['uiSettings'],
    private readonly sessionStorage: DataStorage
  ) {
    if (this.uiSettings.get(UI_SETTINGS.QUERY_ENHANCEMENTS_ENABLED)) {
      this.registerDefaultTypes();
    }
    getDefaultDatasetFeatures().forEach((feature) => this.registerFeature(feature));
    this.recentDatasets = new LRUCache({
      max: this.uiSettings.get(UI_SETTINGS.SEARCH_MAX_RECENT_DATASETS),
    });
    this.deserializeRecentDatasets();
  }

  /**
   * Registers default handlers for index patterns and indices.
   */
  private registerDefaultTypes() {
    this.registerType(indexPatternTypeConfig);
    this.registerType(indexTypeConfig);
  }

  public async init(indexPatterns: IndexPatternsContract): Promise<void> {
    this.indexPatterns = indexPatterns;
    const defaultDatasetId = this.uiSettings.get('defaultIndex');
    const defaultDataset = await this.fetchDefaultDataset(defaultDatasetId);
    this.defaultDataset = defaultDataset;
    this.defaultDatasetId = defaultDatasetId;
  }

  public registerType(handlerConfig: DatasetTypeConfig): void {
    this.typesRegistry.set(handlerConfig.id, handlerConfig);
  }

  public registerDatasetFilter(appId: string, filter: DatasetFilter): void {
    this.datasetFilters.push({ appId, filter });
  }

  public isDatasetAllowed(dataset: Dataset, appId?: string): boolean {
    if (!appId) return true;
    return this.datasetFilters.filter((f) => f.appId === appId).every((f) => f.filter(dataset));
  }

  public getType(type: string): DatasetTypeConfig | undefined {
    return this.typesRegistry.get(type);
  }

  public getTypes(): DatasetTypeConfig[] {
    return Array.from(this.typesRegistry.values());
  }

  /**
   * Registers a feature that dataset types can declare support for (`meta.features`), with its
   * title and default reason. Gating a feature doesn't require registering it. Registering an id
   * again replaces it, built-in ones included.
   */
  public registerFeature(feature: DatasetFeatureConfig): void {
    this.featuresRegistry.set(feature.id, feature);
  }

  public getFeature(featureId: DatasetFeatureId): DatasetFeatureConfig | undefined {
    return this.featuresRegistry.get(featureId);
  }

  public getFeatures(): DatasetFeatureConfig[] {
    return Array.from(this.featuresRegistry.values());
  }

  /**
   * Whether the dataset supports a feature (`getDatasetFeatureSupport` on its registered type),
   * and if not, how to show it and why: the type's reason, or else the default reason of the
   * feature or of the closest registered feature above it.
   */
  public getFeatureSupport(
    dataset: Pick<Dataset, 'type'> | undefined,
    featureId: DatasetFeatureId
  ): ResolvedDatasetFeatureSupport {
    const typeConfig = dataset?.type ? this.getType(dataset.type) : undefined;
    const support = getDatasetFeatureSupport(typeConfig, featureId, dataset);
    if (support.supported) return support;
    return { ...support, reason: support.reason ?? this.getDefaultReason(featureId) };
  }

  private getDefaultReason(featureId: DatasetFeatureId): string {
    let closest: DatasetFeatureConfig | undefined;
    for (const feature of this.featuresRegistry.values()) {
      if (
        feature.defaultReason &&
        datasetFeatureCovers(feature.id, featureId) &&
        (!closest || feature.id.length > closest.id.length)
      ) {
        closest = feature;
      }
    }
    return (
      closest?.defaultReason ??
      i18n.translate('data.datasetFeatures.unsupportedReason', {
        defaultMessage: "This dataset doesn't support this feature.",
      })
    );
  }

  public getDefault(): Dataset | undefined {
    return this.defaultDataset;
  }

  public async refreshDefault(): Promise<Dataset | undefined> {
    const defaultDatasetId = this.uiSettings.get('defaultIndex');
    if (defaultDatasetId === this.defaultDatasetId) {
      return this.defaultDataset;
    }

    // defaultIndex can change after the Data plugin starts. Re-fetch only when its ID changes so
    // application initialization sees the current default without repeating the startup request.
    const defaultDataset = await this.fetchDefaultDataset(defaultDatasetId);
    this.defaultDataset = defaultDataset;
    this.defaultDatasetId = defaultDatasetId;
    return this.defaultDataset;
  }

  private serializeRecentDatasets(): void {
    this.sessionStorage.set('recentDatasets', this.getRecentDatasets());
  }

  private deserializeRecentDatasets(): void {
    const cacheData = this.sessionStorage.get('recentDatasets');
    if (cacheData) {
      cacheData.forEach((dataset: Dataset) => this.addRecentDataset(dataset, false));
    }
  }

  public getRecentDatasets(): Dataset[] {
    // TODO: https://github.com/opensearch-project/OpenSearch-Dashboards/issues/8814
    return [];
    // return this.recentDatasets.values();
  }

  public addRecentDataset(dataset: Dataset | undefined, serialize: boolean = true): void {
    if (dataset) {
      this.recentDatasets.set(dataset.id, dataset);
    }
    if (serialize) {
      this.serializeRecentDatasets();
    }
  }

  public async cacheDataset(
    dataset: Dataset,
    services: Partial<IDataPluginServices>,
    defaultCache: boolean = true,
    signalType?: string
  ): Promise<void> {
    const type = this.getType(dataset?.type);
    try {
      const asyncType = type?.meta.isFieldLoadAsync ?? false;
      if (dataset && dataset.type !== DEFAULT_DATA.SET_TYPES.INDEX_PATTERN) {
        // A saved dataset must be served from its saved object; a temporary view rebuilt from
        // type.fetchFields would drop persisted field metadata and shadow it in the shared cache.
        if (await this.loadPersistedDataView(dataset, services, signalType)) {
          return;
        }

        const fetchedFields = asyncType
          ? ({} as IndexPatternFieldMap)
          : await type?.fetchFields(dataset, services);
        const spec = {
          id: dataset.id,
          type: dataset.type,
          title: dataset.title,
          displayName: dataset.displayName,
          timeFieldName: dataset.timeFieldName,
          fields: fetchedFields,
          fieldsLoading: asyncType,
          // Fall back to the dataset's own signalType so cache-hydrated views (e.g. the default
          // dataset, where no signalType arg is passed) keep it instead of showing Type: N/A.
          signalType: signalType ?? dataset.signalType,
          schemaMappings: dataset.schemaMappings,
          dataSourceRef: dataset.dataSource
            ? {
                id: dataset.dataSource.id!,
                name: dataset.dataSource.title,
                type: dataset.dataSource.type,
                version: dataset.dataSource.version,
              }
            : undefined,
          dataSourceMeta: dataset.dataSource ? dataset.dataSource.meta : undefined,
        } as IndexPatternSpec;

        // The type's own meta fields, when it names them (none for data outside OpenSearch).
        const typeMetaFields = type?.meta.metaFields;

        if (defaultCache) {
          const temporaryIndexPattern = await this.indexPatterns?.create(spec, true);
          if (temporaryIndexPattern && typeMetaFields) {
            temporaryIndexPattern.setMetaFields(typeMetaFields);
          }

          // Load schema asynchronously if it's an async index pattern
          if (asyncType && temporaryIndexPattern) {
            type!
              .fetchFields(dataset, services)
              .then((fields) => {
                temporaryIndexPattern.fields.replaceAll([...fields] as any);
                this.indexPatterns?.saveToCache(dataset.id, temporaryIndexPattern);
              })
              .catch(() => {
                throw new Error(`Error while fetching fields for dataset ${dataset.id}:`);
              })
              .finally(() => {
                temporaryIndexPattern.setFieldsLoading(false);
              });
          }

          if (temporaryIndexPattern) {
            this.indexPatterns?.saveToCache(dataset.id, temporaryIndexPattern);
          }
        } else {
          const temporaryDataView = await services.data?.dataViews.create(spec, true);
          if (temporaryDataView && typeMetaFields) {
            temporaryDataView.setMetaFields(typeMetaFields);
          }

          if (asyncType && temporaryDataView) {
            type!
              .fetchFields(dataset, services)
              .then((fields) => {
                temporaryDataView.fields.replaceAll([...fields] as any);
                services.data?.dataViews?.saveToCache(dataset.id, temporaryDataView);
              })
              .catch(() => {
                throw new Error(`Error while fetching fields for dataset ${dataset.id}:`);
              })
              .finally(() => {
                temporaryDataView.setFieldsLoading(false);
              });
          }

          if (temporaryDataView) {
            services.data?.dataViews.saveToCache(dataset.id, temporaryDataView);
          }
        }
      }
    } catch (error) {
      throw new Error(`Failed to load dataset: ${dataset?.id}`);
    }
  }

  /**
   * Ensures the cache holds the saved-object-backed data view when the dataset has been saved.
   * Returns false for ad-hoc datasets that have no saved object.
   * Applies the dataset type's meta fields to the saved view when the type sets them.
   */
  private async loadPersistedDataView(
    dataset: Dataset,
    services: Partial<IDataPluginServices>,
    signalType?: string
  ): Promise<boolean> {
    const dataViews = services.data?.dataViews;
    // Ids built by the dataset selector (`<dataSourceId>::<index>`) can never be saved-object ids.
    if (
      !dataViews ||
      !dataset.id ||
      dataset.id.includes('::') ||
      this.adHocDatasetIds.has(dataset.id)
    ) {
      return false;
    }

    // Saved-object-backed views carry a version; temporary cached views do not.
    let persisted = await dataViews.get(dataset.id, true);
    if (!persisted?.version) {
      try {
        // Evict any temporary view so get() loads the saved object instead of returning it.
        dataViews.clearCache(dataset.id, false);
        persisted = await dataViews.get(dataset.id);
      } catch (error) {
        // Only a missing saved object marks the id as ad-hoc; transient failures are retried on
        // the next call and use the temporary view meanwhile.
        if (error instanceof SavedObjectNotFound) {
          this.adHocDatasetIds.add(dataset.id);
        }
        return false;
      }
      if (!persisted?.version) {
        return false;
      }

      // Datasets saved from the stripped fetchFields output persist every field as
      // `searchable: false` with no `esTypes`; refresh them in memory so filtering works without
      // a manual "Refresh field list". Real mappings always carry esTypes.
      const savedFields = persisted.fields.getAll().filter((field) => !field.scripted);
      if (
        savedFields.length &&
        savedFields.every((field) => !field.spec.searchable && !field.spec.esTypes?.length)
      ) {
        await dataViews.refreshFields(persisted);
      }
    }

    // Older saved objects may predate persisted signalType; keep the caller's value in that case.
    if (!persisted.signalType && (signalType ?? dataset.signalType)) {
      persisted.signalType = signalType ?? dataset.signalType;
    }

    // The type's own meta fields apply to its saved views too; saved objects don't store them.
    const metaFields = this.getType(dataset.type)?.meta.metaFields;
    if (metaFields) {
      persisted.setMetaFields(metaFields);
    }
    return true;
  }

  public async saveDataset(
    dataset: Dataset,
    services: Partial<IDataPluginServices>,
    signalType?: string,
    // Re-selection flows set this to reuse an existing dataset; creates leave it false so a
    // real conflict still surfaces.
    reuseExisting: boolean = false
  ): Promise<void> {
    const type = this.getType(dataset?.type);
    try {
      const asyncType = type?.meta.isFieldLoadAsync ?? false;
      if (dataset && dataset.type !== DEFAULT_DATA.SET_TYPES.INDEX_PATTERN) {
        // createAndSave has the server discover and save OpenSearch index fields, so they are
        // not fetched here and uploaded with the create request.
        const fieldsFromServer = dataset.type === DEFAULT_DATA.SET_TYPES.INDEX;
        const fetchedFields =
          asyncType || fieldsFromServer
            ? ({} as IndexPatternFieldMap)
            : await type?.fetchFields(dataset, services);
        const spec = {
          // Generate ID with data source prefix if data source exists, otherwise allow UUID generation
          id: dataset.dataSource?.id ? `${dataset.dataSource.id}_${uuidv4()}` : undefined,
          type: dataset.type,
          displayName: dataset.displayName,
          title: dataset.title,
          timeFieldName: dataset.timeFieldName,
          description: dataset.description,
          signalType,
          schemaMappings: dataset.schemaMappings,
          fields: fetchedFields,
          fieldsLoading: asyncType,
          dataSourceRef: dataset.dataSource
            ? {
                id: dataset.dataSource.id!,
                name: dataset.dataSource.title,
                type: dataset.dataSource.type,
                version: dataset.dataSource.version,
              }
            : undefined,
        } as IndexPatternSpec;

        // TODO: For async field loading (when asyncType is true), the data view is created
        // with skipFetchFields=true, meaning fields will be empty initially. The fields will
        // be loaded asynchronously when the data view is first accessed. However, this means
        // the saved data view object won't have field metadata until it's loaded.
        // Consider fetching fields after createAndSave and updating the saved object:
        //   const dataView = await createAndSave(...);
        //   if (asyncType) { await type.fetchFields(...); await dataViews.updateSavedObject(dataView); }
        const createdDataView = await services.data?.dataViews.createAndSave(
          spec,
          undefined,
          asyncType,
          reuseExisting
        );

        // Update the dataset with the id of the saved (or reused) data view.
        if (createdDataView?.id) {
          dataset.id = createdDataView.id;
        }
      }
    } catch (error) {
      // Re-throw DuplicateDataViewError without wrapping to preserve error type
      if (
        error?.name === 'DuplicateDataViewError' ||
        error?.message?.includes('Duplicate data view')
      ) {
        throw error;
      }
      throw new Error(`Failed to save dataset: ${dataset?.id}`);
    }
  }

  public async fetchOptions(
    services: IDataPluginServices,
    path: DataStructure[],
    dataType: string,
    options?: DataStructureFetchOptions
  ): Promise<DataStructure> {
    const type = this.typesRegistry.get(dataType);
    if (!type) {
      throw new Error(`No handler found for type: ${dataType}`);
    }

    const lastPathItem = path[path.length - 1];
    const fetchOptionsKey = Object.entries(options || {})
      .sort(([keyA], [keyB]) => keyA.localeCompare(keyB))
      .map(([key, value]) => `${key}=${value}`)
      .join('&');
    const cacheKey =
      `${dataType}.${lastPathItem.id}` + (fetchOptionsKey.length ? `?${fetchOptionsKey}` : '');
    if (type.meta.cacheOptions) {
      const cachedDataStructure = this.sessionStorage.get<CachedDataStructure>(cacheKey);
      if (cachedDataStructure?.children?.length > 0) {
        return this.cacheToDataStructure(dataType, cachedDataStructure);
      }
    }

    const fetchedDataStructure = await type.fetch(services, path, options);
    if (type.meta.cacheOptions) {
      this.cacheDataStructure(dataType, fetchedDataStructure);
    }
    return fetchedDataStructure;
  }

  private cacheToDataStructure(
    dataType: string,
    cachedDataStructure: CachedDataStructure
  ): DataStructure {
    const reconstructed: DataStructure = {
      ...cachedDataStructure,
      parent: undefined,
      children: cachedDataStructure.children
        .map((childId) => {
          const cachedChild = this.sessionStorage.get<CachedDataStructure>(
            `${dataType}.${childId}`
          );
          if (!cachedChild) return;
          return {
            id: cachedChild.id,
            title: cachedChild.title,
            type: cachedChild.type,
            description: cachedChild.description,
            meta: cachedChild.meta,
          } as DataStructure;
        })
        .filter((child): child is DataStructure => !!child),
    };

    return reconstructed;
  }

  private cacheDataStructure(dataType: string, dataStructure: DataStructure) {
    this.setLastCacheTime(Date.now());
    const cachedDataStructure: CachedDataStructure = {
      id: dataStructure.id,
      title: dataStructure.title,
      type: dataStructure.type,
      description: dataStructure.description,
      parent: dataStructure.parent?.id || '',
      children: dataStructure.children?.map((child) => child.id) || [],
      hasNext: dataStructure.hasNext,
      paginationToken: dataStructure.paginationToken,
      multiSelect: dataStructure.multiSelect,
      columnHeader: dataStructure.columnHeader,
      meta: dataStructure.meta,
    };

    this.sessionStorage.set(`${dataType}.${dataStructure.id}`, cachedDataStructure);

    dataStructure.children?.forEach((child) => {
      const cachedChild: CachedDataStructure = {
        id: child.id,
        title: child.title,
        type: child.type,
        description: child.description,
        parent: dataStructure.id,
        children: [],
        meta: child.meta,
      };
      this.sessionStorage.set(`${dataType}.${child.id}`, cachedChild);
    });
  }

  public clearCache(): void {
    this.sessionStorage.clear();
  }

  public getLastCacheTime(): number | undefined {
    return Number(this.sessionStorage.get('lastCacheTime')) || undefined;
  }

  public removeFromRecentDatasets(datasetId: string): void {
    this.recentDatasets.del(datasetId);
    this.serializeRecentDatasets();
  }

  private setLastCacheTime(time: number): void {
    this.sessionStorage.set('lastCacheTime', time);
  }

  private async fetchDefaultDataset(
    defaultIndexPatternId: string | undefined
  ): Promise<Dataset | undefined> {
    if (!defaultIndexPatternId) {
      return undefined;
    }

    const indexPattern = await this.indexPatterns?.get(defaultIndexPatternId);
    if (!indexPattern || !indexPattern.id) {
      return undefined;
    }

    let dataSource;
    if (indexPattern.dataSourceRef) {
      dataSource = await this.indexPatterns?.getDataSource(indexPattern.dataSourceRef?.id);
    }

    const actualType = indexPattern.type || DEFAULT_DATA.SET_TYPES.INDEX_PATTERN;
    const dataType =
      this.typesRegistry.get(actualType) ??
      this.typesRegistry.get(DEFAULT_DATA.SET_TYPES.INDEX_PATTERN);
    if (dataType) {
      const dataset = dataType.toDataset([
        {
          id: indexPattern.id,
          title: indexPattern.title,
          type: actualType,
          meta: {
            type: DATA_STRUCTURE_META_TYPES.CUSTOM,
            ...(indexPattern.displayName && { displayName: indexPattern.displayName }),
            ...(indexPattern.signalType && { signalType: indexPattern.signalType }),
            ...(indexPattern.schemaMappings && { schemaMappings: indexPattern.schemaMappings }),
          },
          parent: dataSource
            ? {
                id: dataSource.id,
                title: dataSource.attributes?.title,
                type:
                  dataSource.attributes?.dataSourceEngineType ||
                  DEFAULT_DATA.SOURCE_TYPES.OPENSEARCH,
                meta: {
                  type: DATA_STRUCTURE_META_TYPES.CUSTOM,
                  dataSourceEngineType: dataSource.attributes?.dataSourceEngineType,
                  dataSourceVersion: dataSource.attributes?.dataSourceVersion,
                },
              }
            : undefined,
        },
      ]);

      return { ...dataset, timeFieldName: indexPattern.timeFieldName };
    }

    return undefined;
  }
}

export type DatasetServiceContract = PublicMethodsOf<DatasetService>;
