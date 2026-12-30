/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */
import { EuiIconProps } from '@elastic/eui';
import {
  Dataset,
  DatasetField,
  DatasetSearchOptions,
  DataStructure,
  Query,
  SavedObject,
} from '../../../../common';
import { IDataPluginServices } from '../../../types';

/**
 * Options for fetching the data structure.
 */
export interface DataStructureFetchOptions {
  /** Search string to filter results */
  search?: string;
  /** Token for paginated results */
  paginationToken?: string;
  /**
   * Skip enriching results with query-editor extension meta (e.g. available languages).
   * Those extensions may issue their own network calls; consumers that only need core dataset
   * metadata (title, time field, signal type, description, type) can set this to avoid them.
   */
  skipQueryEditorMeta?: boolean;
}

export interface DatasetIndexedView {
  name: string;
}

export interface DatasetIndexedViewsService {
  getIndexedViews: (dataset: Dataset) => Promise<DatasetIndexedView[]>;
  /**
   * Returns the data source saved object connected with the data connection object
   */
  getConnectedDataSource: (dataset: Dataset) => Promise<SavedObject>;
}

/**
 * Configuration for handling dataset operations.
 */
export interface DatasetTypeConfig {
  /** Unique identifier for the dataset handler */
  id: string;
  /** Human-readable title for the dataset type */
  title: string;
  languageOverrides?: {
    [language: string]: {
      /** The override transfers the responsibility of handling the input from
       * the language interceptor to the dataset type search strategy. */
      hideDatePicker?: boolean;
    };
  };
  /** Metadata for UI representation */
  meta: {
    /** Icon to represent the dataset type */
    icon: EuiIconProps;
    /** Optional tooltip text */
    tooltip?: string;
    /** Optional preference for search on page load else defaulted to true */
    searchOnLoad?: boolean;
    /**
     * Optional. When true, Explore never runs a query for a dataset of this type on its own: not on
     * page load, when the dataset is selected or switched (including a source type or query
     * language switch), on a new search, when a saved search or saved query is opened, when a
     * field's "filter for value" or "filter out value" is clicked, or for the Metrics page's
     * previews. Queries run only when the user asks (Run, a time range update, a tab switch, or
     * "filter for pattern"). Use it for engines where every query has a cost. Defaults to false.
     *
     * It overrides `searchOnLoad` and the `discover:searchOnPageLoad` advanced setting: a type with
     * both set to true still never runs on page load, in Explore, Discover and Agent Traces. In
     * Explore an auto-refresh tick refreshes only a query the user has run, picking a recent query
     * stages it, and the Metrics page's previews, metric charts and breakdowns load on request.
     * Read it through `datasetTypeRequiresExplicitRun`, not this field, so it can later depend on
     * the dataset.
     */
    requiresExplicitRun?: boolean;
    /**
     * Optional: datasets of this type never have a saved object. A saved search or visualization
     * on one then keeps the dataset id in its search source instead of an `index-pattern`
     * reference, which import would reject as a missing index pattern. When unset, the reference
     * is written as for any other dataset.
     */
    noSavedObject?: boolean;
    /** Optional supportsTimeFilter determines if a time field is supported */
    supportsTimeFilter?: boolean;
    /**
     * Optional. When true, a filter on a column that the dataset's data view doesn't list still
     * selects rows in the type's searches, as for a type that learns its fields from each query. A
     * dashboard panel's "Filter for value" on such a column then filters by the column's name, and
     * the filter bar shows such a filter with its value rather than as an error or a warning.
     * Leave it unset when such columns are usually computed by the query (an eval or stats alias),
     * since a filter can't select on those; the panel then filters only on the data view's fields.
     * The type's searches must apply such filters also when the advanced setting
     * `courier:ignoreFilterIfFieldNotInIndex` is on, since Explore's built-in PPL search then drops
     * a filter on a field that the data view lacks. Defaults to false.
     */
    supportsResultColumnFilters?: boolean;
    /** Optional isFieldLoadAsync determines if field loads are async */
    isFieldLoadAsync?: boolean;
    /**
     * Optional. The meta fields (`_id`, `_index`, `_score`, ...) of the data views the dataset
     * service caches for datasets of this type, both the temporary views it builds and saved
     * data views it loads; defaults to the `metaFields` advanced setting. A type whose data
     * doesn't come from OpenSearch documents sets `[]`, so its results show no OpenSearch meta
     * fields (in the field list, the document views and their field counts).
     */
    metaFields?: string[];
    /** Optional cacheOptions determines if the data structure is cacheable. Defaults to false */
    cacheOptions?: boolean;
    /** Optional list of supported apps. If undefined, it will show up in all apps */
    supportedAppNames?: string[];
  };
  /**
   * Converts a DataStructure to a Dataset.
   * @param {DataStructure} dataStructure - The data structure to convert.
   * @returns {Dataset} Dataset.
   */
  toDataset: (path: DataStructure[]) => Dataset;
  /**
   * Fetches child data structures and populates corresponding properties for a given DataStructure.
   * @param {IDataPluginServices} services - The data plugin services.
   * @param {DataStructure} dataStructure - The parent DataStructure.
   * @param {DataStructureFetchOptions} options - The fetch options for pagination and search.
   * @returns {Promise<DataStructure>} A promise that resolves to the updated DataStructure.
   */
  fetch: (
    services: IDataPluginServices,
    path: DataStructure[],
    options?: DataStructureFetchOptions
  ) => Promise<DataStructure>;
  /**
   * Fetches fields for the dataset.
   * @returns {Promise<DatasetField[]>} A promise that resolves to an array of DatasetFields.
   */
  fetchFields: (
    dataset: Dataset,
    services?: Partial<IDataPluginServices>
  ) => Promise<DatasetField[]>;
  /**
   * Retrieves the supported query languages for this dataset type.
   * @returns {Promise<string[]>} A promise that resolves to an array of supported language ids.
   */
  supportedLanguages: (dataset: Dataset) => string[];
  /**
   * Retrieves the search options to be used for running the query on the data connection associated
   * with this Dataset
   */
  getSearchOptions?: (dataset: Dataset) => DatasetSearchOptions;
  /**
   * Combines a list of user selected data structures into a single one to use in discover.
   * @see https://github.com/opensearch-project/OpenSearch-Dashboards/issues/8362.
   */
  combineDataStructures?: (dataStructures: DataStructure[]) => DataStructure | undefined;
  /**
   * Returns a list of sample queries for this dataset type
   */
  getSampleQueries?: (dataset?: Dataset, language?: string) => Promise<any> | any;
  /**
   * Service used for indexedViews related operations
   */
  indexedViewsService?: DatasetIndexedViewsService;
  /**
   * Returns the initial query that is added to the query editor when a dataset is selected.
   */
  getInitialQueryString?: (query: Query) => string | void;
}
