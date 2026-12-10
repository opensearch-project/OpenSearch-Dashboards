/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { SavedObjectsClientContract } from 'opensearch-dashboards/public';
import { i18n } from '@osd/i18n';
import { DataSourceAttributes } from '../../../../../../data_source/common/data_sources';
import {
  DEFAULT_DATA,
  DataStructure,
  DatasetField,
  Dataset,
  IIndexPattern,
  DATA_STRUCTURE_META_TYPES,
  DataStructureCustomMeta,
  getDataSourceIdFromIndexPattern,
} from '../../../../../common';
import { DatasetTypeConfig } from '../types';
import { getIndexPatterns } from '../../../../services';
import { injectMetaToDataStructures } from './utils';

export const indexPatternTypeConfig: DatasetTypeConfig = {
  id: DEFAULT_DATA.SET_TYPES.INDEX_PATTERN,
  title: 'Index Patterns',
  meta: {
    icon: { type: 'indexPatternApp' },
    tooltip: 'OpenSearch Index Patterns',
    searchOnLoad: true,
    features: { supported: 'all' },
  },

  toDataset: (path) => {
    const pattern = path[path.length - 1];
    const patternMeta = pattern.meta as DataStructureCustomMeta;

    const parentMeta = pattern.parent?.meta as DataStructureCustomMeta | undefined;

    return {
      id: pattern.id,
      title: pattern.title,
      ...(patternMeta?.displayName && { displayName: patternMeta.displayName }),
      // Dataset type from the saved object's `type` attribute (e.g. a rollup index pattern),
      // defaulting to INDEX_PATTERN. Preserves downstream type-config routing for
      // non-standard index patterns rather than flattening every dataset to INDEX_PATTERN.
      type: patternMeta?.datasetType || DEFAULT_DATA.SET_TYPES.INDEX_PATTERN,
      timeFieldName: patternMeta?.timeFieldName,
      // Signal type (traces/metrics/logs) drives flavor routing for consumers like Explore.
      ...(patternMeta?.signalType && { signalType: patternMeta.signalType }),
      ...(patternMeta?.schemaMappings && { schemaMappings: patternMeta.schemaMappings }),
      ...(patternMeta?.description && { description: patternMeta.description }),
      isRemoteDataset: pattern?.title?.includes(':') ?? false,
      dataSource: pattern.parent
        ? {
            id: pattern.parent.id,
            title: pattern.parent.title,
            type: pattern.parent.type,
            engineType: pattern.parent.type,
            version: parentMeta?.dataSourceVersion ?? '',
          }
        : undefined,
    } as Dataset;
  },

  fetch: async (services, path, options) => {
    const dataStructure = path[path.length - 1];
    const indexPatterns = await fetchIndexPatterns(
      services.savedObjects.client,
      options?.skipQueryEditorMeta
    );
    return {
      ...dataStructure,
      columnHeader: 'Index patterns',
      children: indexPatterns,
      hasNext: false,
    };
  },

  fetchFields: async (dataset: Dataset): Promise<DatasetField[]> => {
    const indexPattern = await getIndexPatterns().get(dataset.id);
    return indexPattern.fields.map((field: any) => ({
      name: field.name,
      type: field.type,
      aggregatable: field?.aggregatable,
      searchable: field?.searchable,
      subType: field?.subType,
    }));
  },

  supportedLanguages: (dataset): string[] => {
    return ['kuery', 'lucene', 'PPL', 'SQL'];
  },

  // @ts-expect-error TS2322 TODO(ts-error): fixme
  getSampleQueries: (dataset: Dataset, language: string) => {
    switch (language) {
      case 'PPL':
        return [
          {
            title: i18n.translate('data.indexPatternType.sampleQuery.basicPPLQuery', {
              defaultMessage: 'Sample query for PPL',
            }),
            query: `source = ${dataset.title}`,
          },
        ];
      case 'SQL':
        return [
          {
            title: i18n.translate('data.indexPatternType.sampleQuery.basicSQLQuery', {
              defaultMessage: 'Sample query for SQL',
            }),
            query: `SELECT * FROM ${dataset.title} LIMIT 10`,
          },
        ];
    }
  },
};

const fetchIndexPatterns = async (
  client: SavedObjectsClientContract,
  skipQueryEditorMeta: boolean = false
): Promise<DataStructure[]> => {
  const resp = await client.find<IIndexPattern>({
    type: 'index-pattern',
    fields: [
      'title',
      'displayName',
      'timeFieldName',
      'references',
      'signalType',
      'schemaMappings',
      'description',
      'type',
    ],
    search: `*`,
    searchFields: ['title', 'displayName'],
    perPage: 10000,
  });

  // Get all unique data source ids from both references and index pattern IDs
  const datasourceIds = Array.from(
    new Set(
      resp.savedObjects
        .map((savedObject) => getDataSourceIdFromIndexPattern(savedObject))
        .filter(Boolean)
    )
  ) as string[];

  const dataSourceMap: Record<string, DataSourceAttributes> = {};
  if (datasourceIds.length > 0) {
    const dataSourceResp = await client.bulkGet<DataSourceAttributes>(
      datasourceIds.map((id) => ({ id, type: 'data-source' }))
    );

    dataSourceResp.savedObjects.forEach((savedObject) => {
      dataSourceMap[savedObject.id] = savedObject.attributes;
    });
  }

  const dataStructures = resp.savedObjects.map((savedObject): DataStructure => {
    const dataSourceId = getDataSourceIdFromIndexPattern(savedObject);
    const dataSource = dataSourceId ? dataSourceMap[dataSourceId] : undefined;

    // schemaMappings is stored as a JSON string; parse it so toDataset emits an object.
    // Guarded: a malformed value degrades to "no mappings" for that dataset instead of
    // throwing and taking down the whole dataset-list build.
    const rawSchemaMappings = (savedObject.attributes as { schemaMappings?: string })
      .schemaMappings;
    let schemaMappings: Record<string, unknown> | undefined;
    if (rawSchemaMappings) {
      try {
        schemaMappings = JSON.parse(rawSchemaMappings);
      } catch {
        schemaMappings = undefined;
      }
    }

    const indexPatternDataStructure: DataStructure = {
      id: savedObject.id,
      title: savedObject.attributes.title,
      type: DEFAULT_DATA.SET_TYPES.INDEX_PATTERN,
      meta: {
        type: DATA_STRUCTURE_META_TYPES.CUSTOM,
        timeFieldName: savedObject.attributes.timeFieldName,
        displayName: savedObject.attributes.displayName,
        signalType: savedObject.attributes.signalType,
        ...(schemaMappings && { schemaMappings }),
        description: savedObject.attributes.description,
        // Saved-object `type` attribute (distinct from the CUSTOM meta discriminator above),
        // carried so toDataset can preserve a non-INDEX_PATTERN dataset type.
        datasetType: savedObject.attributes.type,
      },
    };

    if (dataSource) {
      indexPatternDataStructure.parent = {
        id: dataSourceId!, // Since we know it exists
        title: dataSource.title,
        type: dataSource.dataSourceEngineType ?? DEFAULT_DATA.SOURCE_TYPES.OPENSEARCH,
        // Carry the data-source version through CUSTOM meta so `toDataset` can populate
        // `dataSource.version` for per-dataset language gating. Engine type stays in `type`.
        meta: {
          type: DATA_STRUCTURE_META_TYPES.CUSTOM,
          dataSourceVersion: dataSource.dataSourceVersion,
        } as DataStructureCustomMeta,
      };
    }
    return indexPatternDataStructure;
  });

  // Query-editor extension meta (e.g. available languages) can trigger per-data-source network
  // calls; skip it for callers that only need core dataset metadata (e.g. the dataset selector
  // list), which would otherwise block on those lookups.
  if (skipQueryEditorMeta) {
    return dataStructures;
  }

  return injectMetaToDataStructures(dataStructures, (dataStructure) => dataStructure.parent?.id);
};
