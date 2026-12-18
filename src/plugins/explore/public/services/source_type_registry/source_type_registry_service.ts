/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import type { ComponentType, ReactNode } from 'react';
import { Dataset } from '../../../../data/common';
import { DataPublicPluginStart } from '../../../../data/public';
import {
  ExploreFlavor,
  EXPLORE_LOGS_TAB_ID,
  EXPLORE_METRICS_TABLE_TAB_ID,
  EXPLORE_VISUALIZATION_TAB_ID,
} from '../../../common';
import { getServices } from '../services';
import { openSearchSourceType, OPENSEARCH_SOURCE_TYPE_ID } from './opensearch_source_type';
import { BUILT_IN_LANGUAGE_GUIDES } from './built_in_language_guides';
import type { SourceTypeVisualBuilder } from './visual_builder';

export { OPENSEARCH_SOURCE_TYPE_ID };
export { HISTOGRAM_RESULT_COLUMNS, SourceTypeHistogramColumns } from './histogram_columns';

/** Languages Explore supports itself; their default behavior applies unless a source lists them. */
const BUILT_IN_LANGUAGES = ['PPL', 'SQL', 'PROMQL'];

/** The results tabs a language joins on each flavor when its settings don't list `tabs`. */
const DEFAULT_TABS: Record<ExploreFlavor, string[]> = {
  [ExploreFlavor.Logs]: [EXPLORE_LOGS_TAB_ID],
  [ExploreFlavor.Traces]: [EXPLORE_LOGS_TAB_ID],
  [ExploreFlavor.Metrics]: [EXPLORE_METRICS_TABLE_TAB_ID, EXPLORE_VISUALIZATION_TAB_ID],
};

/** A sample query the query panel offers for a language. */
export interface SourceTypeSampleQuery {
  label: string;
  query: string;
}

/**
 * How the query panel introduces a language on a source, so users can tell the same language
 * apart across sources (for example SQL on OpenSearch versus SQL on another store).
 */
export interface SourceTypeLanguageGuide {
  /** The language's name on this source. Defaults to the language's registered title. */
  label?: string;
  /**
   * A short qualifier shown next to the label in the language picker, e.g. which of the source's
   * data the language reaches.
   */
  tag?: string;
  /** One sentence on what the language queries on this source. */
  description?: string;
  /** The language's docs for this source; replaces the language's own "Learn more" link. */
  docLink?: { title: string; url: string };
  /** Examples shown where the Metrics page has no query yet. */
  sampleQueries?: SourceTypeSampleQuery[];
  /** Syntax highlighting for the sample queries (an EuiCode language). Defaults to plain text. */
  codeLanguage?: string;
}

/**
 * What a source type's callbacks receive. Kept to the data plugin's start contract so a plugin
 * registering a source type does not depend on Explore's internal services.
 */
export interface SourceTypeDependencies {
  data: DataPublicPluginStart;
  /** The Explore flavor the user is switching in (null while it is still being resolved). */
  flavor?: ExploreFlavor | null;
}

/** Props Explore passes to a source type's own dataset selector. */
export interface SourceTypeDatasetSelectorProps {
  /** The active dataset (one of this source's). */
  dataset?: Dataset;
  /** Call with the chosen dataset; Explore applies it like a pick from its own dataset picker. */
  onSelect: (dataset: Dataset) => void;
  data: DataPublicPluginStart;
  flavor?: ExploreFlavor | null;
}

/**
 * How Explore treats one of a source's languages. The language itself is registered with the data
 * plugin's LanguageService and declared by the dataset type's `supportedLanguages`; these are the
 * Explore-only parts. Explore uses the language's query text as typed (no source clause, no stats
 * stripping).
 */
export interface SourceTypeLanguageSettings extends SourceTypeLanguageGuide {
  /**
   * Tabs that can render this language's results. Defaults to the results tabs of the flavor the
   * page shows: the Logs tab on Logs and Traces, the Table and Visualization tabs on Metrics.
   */
  tabs?: string[];
  /**
   * Run Explore's built-in histogram query. Off by default. It is built in PPL or SQL, so it only
   * applies to those languages; any other language provides `buildHistogramQuery` instead.
   */
  supportsHistogram?: boolean;
  /**
   * Builds the histogram query for a query as typed, or returns undefined to show no histogram for
   * it (for example when the query already aggregates). The query returns the columns named by
   * {@link SourceTypeHistogramColumns}. Setting it enables the histogram for this language on this
   * source's datasets and replaces Explore's built-in one, also for a built-in language id.
   */
  buildHistogramQuery?: (query: string, config: SourceTypeHistogramConfig) => string | undefined;
  /** Offer the Logs page's visual query builder. Off by default: the builder emits PPL. */
  supportsVisualBuilder?: boolean;
  /**
   * Translates the Logs page's visual query builder to and from this language. Setting it enables
   * the builder for this language on this source's datasets, in place of the PPL translation.
   */
  visualBuilder?: SourceTypeVisualBuilder;
  /**
   * Replaces the Metrics page's query rows while this language is active on one of this source's
   * datasets, for example a builder of the source's own. Without it, PromQL keeps the PromQL rows
   * and any other language gets a single code editor.
   */
  metricsQueryEditor?: ComponentType<SourceTypeQueryEditorProps>;
}

/** What a source's `buildHistogramQuery` receives. */
export interface SourceTypeHistogramConfig {
  /** The bucket interval Explore resolved for the time range, e.g. `30s`, `5m`, `1d`, `1M`. */
  interval: string;
  /** The dataset's time field. */
  timeFieldName: string;
  /** The field the user broke the histogram down by, if any. */
  breakdownField?: string;
}

/** Where the last run of the query stands, for a source's own query editor. */
export interface SourceTypeQueryStatus {
  /** Whether a run is in progress. */
  isRunning: boolean;
  /** Why the last run failed, if it did. */
  error?: string;
}

/**
 * Props Explore passes to a source type's own query editor. The time range is the data plugin's
 * (`data.query.timefilter`); Explore sends it with every run.
 */
export interface SourceTypeQueryEditorProps {
  /** The query text to show. */
  query: string;
  /** Call with the full query text on every edit. */
  onChange: (query: string) => void;
  /** Runs `query` when given (it is applied first), else the query last passed to `onChange`. */
  onRun: (query?: string) => void;
  /** The language being edited. */
  languageId: string;
  /** The active dataset (one of this source's). */
  dataset?: Dataset;
  data: DataPublicPluginStart;
  /** The query's options (`query.queryOptions`), sent with every run. */
  queryOptions?: Record<string, unknown>;
  /** Merges options into `query.queryOptions`. */
  onQueryOptionsChange: (options: Record<string, unknown>) => void;
  /** The last run's status. */
  status: SourceTypeQueryStatus;
}

/**
 * Where Explore asks a source for an empty state of its own:
 * - `logsResults`: the results area of the Logs and Traces pages (`flavor` says which), in place
 *   of everything Explore shows there (the "Start searching" prompt, no results, the results).
 * - `metricsExplore`: the Metrics page's Explore tab (the metric browser, or a metric's detail).
 * - `visualizationEditor`: the visualization editor's chart area while it has no chart to show
 *   (the "Start searching" prompt, no results, searching, or the failed query's error). `flavor`
 *   is the flavor the editor charts the source on.
 * More may be added: render `children` for any location the source doesn't handle.
 */
export type SourceTypeEmptyStateLocation = 'logsResults' | 'metricsExplore' | 'visualizationEditor';

/** Props Explore passes to a source type's empty state. */
export interface SourceTypeEmptyStateProps {
  location: SourceTypeEmptyStateLocation;
  /** The active dataset (one of this source's). */
  dataset: Dataset;
  data: DataPublicPluginStart;
  flavor?: ExploreFlavor | null;
  /**
   * Does what the page's Refresh does: reruns the query, or reloads the Explore tab. At
   * `visualizationEditor` before a run, it is the "Start searching" prompt's button: for a dataset
   * type that requires an explicit Run, Update, which runs the text typed in the editor.
   */
  onRefresh: () => void;
  /** What Explore shows here otherwise. Render it to keep Explore's own content. */
  children: ReactNode;
}

/**
 * A kind of data source the query panel's "Source type" column offers (OpenSearch is built in).
 *
 * Dataset types (data plugin) describe how to list and query datasets. A source type is Explore's
 * view of a group of them: how the query panel presents the source, which dataset to open when
 * it's picked, an optional picker of its own, and how Explore treats its languages. Keeping that
 * here keeps Explore-only concerns out of the data plugin.
 *
 * Register from `setup`, or synchronously from `start` when registration depends on a capability
 * (capabilities only exist in `start`). Explore reads the registry when its app mounts.
 */
export interface SourceTypeDefinition {
  id: string;
  /** Shown in the query panel's "Source type" column. */
  label: string;
  /** A different label on some flavors (e.g. what the source means on the Metrics page). */
  flavorLabels?: Partial<Record<ExploreFlavor, string>>;
  /**
   * Icon on the query panel's language pill while this source is active: an EUI icon type or an
   * image URL. Defaults to the active dataset type's `meta.icon`.
   */
  icon?: string;
  /** Ids of the dataset types (registered with the data plugin's DatasetService) this source owns. */
  datasetTypes: string[];
  /** Flavors that offer this source type. Defaults to Logs. */
  flavors?: ExploreFlavor[];
  /** Position in the "Source type" column; lower first. OpenSearch is 0, the default is 100. */
  order?: number;
  /**
   * The dataset to switch to when this source type is picked in the query panel. Resolve to
   * undefined when there is nothing to query; Explore then warns instead of switching.
   */
  resolveDefaultDataset: (deps: SourceTypeDependencies) => Promise<Dataset | undefined>;
  /**
   * Replaces the data plugin's dataset picker while one of this source's datasets is active.
   * Omit it to use the generic picker, scoped to `datasetTypes`.
   */
  datasetSelector?: ComponentType<SourceTypeDatasetSelectorProps>;
  /**
   * Explore settings per language id, for each language this source's dataset types support that
   * Explore doesn't already know (`{}` takes the defaults). A language listed here applies these
   * settings only while one of this source's datasets is active.
   */
  languageSettings?: Record<string, SourceTypeLanguageSettings>;
  /**
   * Shows the source's own empty state while one of its datasets is active, for example when the
   * dataset has nothing to query and the source can say why. Explore renders it at each
   * {@link SourceTypeEmptyStateLocation} with its own content as `children`; render `children`
   * wherever the source has nothing to add. If it throws, Explore shows its own content there.
   */
  emptyState?: ComponentType<SourceTypeEmptyStateProps>;
  /**
   * Metrics page: the id of the data plugin resource client (`resourceClientFactory`) that the
   * Explore tab's metric browser and the PromQL builder use for this source's datasets. The client
   * implements {@link SourceTypeMetricsResourceClient} (metric metadata, labels, label values,
   * series). Without one, the Metrics page offers only its Query tab for this source, and PromQL
   * gets a single code editor instead of the builder rows. The built-in source uses `prometheus`.
   *
   * The PromQL itself (the browser's charts and the PromQL rows) runs through query_enhancements'
   * PromQL search strategy, which uses the server query manager registered with
   * `registerQueryManager` under the dataset's type, else the Prometheus manager. A source that
   * lists PromQL registers both.
   * PromQL autocomplete in the code editors lists metrics and labels through this client too.
   */
  metricsResourceClientId?: string;
  /**
   * Metrics page: the advice Explore gives when this source has no metrics to show for the time
   * range (the Explore tab's metric list, or a PromQL query that returns nothing), after a
   * sentence that names the source. For example, which of the source's metrics PromQL reaches.
   * Defaults to "Try adjusting the time range." Pass a translated string: it is placed into a
   * translated sentence.
   */
  metricsEmptyHint?: string;
  /**
   * Offers this source on the Explore logs page (the logs drilldown), next to OpenSearch's indexes.
   * Omit it to keep the source off that page. Applies to sources offered on the Logs flavor.
   */
  logsDrilldown?: SourceTypeLogsDrilldown;
}

/**
 * Where the Explore logs page lists a source's items, such as a zone or an account. JSON-safe: the page keeps it
 * in its URL (`_a`) and the tab's session, so it survives a reload and can be shared. That also
 * makes it user input: validate it before use, as any value from a URL.
 */
export type SourceTypeLogsDrilldownScope = Record<string, unknown>;

/** Props the Explore logs page passes to a source's scope picker. */
export interface SourceTypeLogsDrilldownScopeSelectorProps {
  /** The scope in use; undefined until the picker reports one. */
  scope?: SourceTypeLogsDrilldownScope;
  /**
   * Call with the scope to list. When `scope` is undefined on mount, call it once with a default
   * (as the data source picker auto-selects one), or the page waits for the user to pick one. Keep
   * a valid `scope` the page passed in as is: it may come from a shared link. A scope that's no
   * longer valid (e.g. it names something that was removed) may be replaced with a valid one.
   */
  onChange: (scope: SourceTypeLogsDrilldownScope) => void;
  data: DataPublicPluginStart;
}

/**
 * Props the Explore logs page passes to a source's empty state: shown when a scope lists nothing,
 * or its listing failed with nothing listed yet.
 */
export interface SourceTypeLogsDrilldownEmptyStateProps {
  scope: SourceTypeLogsDrilldownScope;
  /** The search the listing ran with; empty for none. */
  search: string;
  /** What `listItems` rejected with, as is (status, body…); undefined when it listed nothing. */
  error?: unknown;
  /** Lists the scope again, like the page's Retry. */
  onRefresh: () => void;
  /** What the page shows here otherwise. Render it for any case the source doesn't handle. */
  children: ReactNode;
}

/** One item the Explore logs page shows as a card, such as a stream. */
export interface SourceTypeLogsDrilldownItem {
  /** Unique within the scope; the page keys cards and selection on it. */
  id: string;
  name: string;
  /**
   * Free metadata shown on the card before anything runs, e.g. size or retention. Pass translated
   * strings.
   */
  details?: Array<{ label: string; value: string }>;
  /** The time field of the item's events, shown on the card and used to read preview rows. */
  timeFieldName?: string;
  /** The field the item's events keep their level in, if any (colours preview lines). */
  severityField?: string;
  /**
   * Set when the item can't be queried now, for example because the source already knows its
   * queries would be refused. The card shows `title` (and `reason`, if any) instead of running its
   * preview and histogram queries, has no Run button, and can't be newly ticked for the Logs page.
   * Omit it for an item that can be queried. Pass translated strings. A card whose query fails can
   * also become unavailable, through the source's `unavailableFor`.
   */
  unavailable?: SourceTypeLogsDrilldownItemUnavailable;
}

/** Why an item on the Explore logs page can't be queried now ({@link SourceTypeLogsDrilldownItem}). */
export interface SourceTypeLogsDrilldownItemUnavailable {
  /** A short line saying the item can't be queried, shown on its card and on its checkbox. */
  title: string;
  /** More about why, or what to do, shown under the title. */
  reason?: string;
}

/** One page of a source's items. */
export interface SourceTypeLogsDrilldownItemPage {
  items: SourceTypeLogsDrilldownItem[];
  /** Pass back to list the next page; undefined on the last page. */
  nextToken?: string;
}

/** What the page passes to a source's preview and histogram query builders. */
export interface SourceTypeLogsDrilldownQueryArgs {
  scope: SourceTypeLogsDrilldownScope;
  item: SourceTypeLogsDrilldownItem;
  /** The item's own dataset (`toDataset` with this item alone), which the query runs on. */
  dataset: Dataset;
}

/**
 * How the Explore logs page lists and previews a source's items. Listing must not run billed
 * queries: the page lists on every scope and search change, on "Load more", and on its Refresh
 * button (not on a time range change). Previews and histograms may: when the source's dataset
 * type sets `meta.requiresExplicitRun` (or isn't registered), the page runs them only when the user
 * presses a card's Run button, and a later time range change or Refresh marks the card stale
 * instead of running it again. Otherwise cards run as they scroll into view, like OpenSearch's.
 */
export interface SourceTypeLogsDrilldown {
  /** The page-level picker that sets the scope (replaces the data source picker). */
  ScopeSelector: ComponentType<SourceTypeLogsDrilldownScopeSelectorProps>;
  /**
   * Placeholder (and accessible name) for the page's search box, e.g. "Search streams…". Pass a
   * translated string.
   */
  searchPlaceholder?: string;
  /**
   * One page of items for a scope, filtered by the search text (the page doesn't filter them
   * again). Reject on failure: the page shows the error and a Retry.
   */
  listItems(args: {
    scope: SourceTypeLogsDrilldownScope;
    search: string;
    nextToken?: string;
    /** At most this many items per page; the page keeps only this many of a longer page. */
    pageSize: number;
    signal: AbortSignal;
  }): Promise<SourceTypeLogsDrilldownItemPage>;
  /**
   * A card's preview query, in the dataset's language: at most `size` events in the page's time
   * range, newest first. A source may ask for a sample rather than the newest events where reading
   * the newest would cost more (e.g. a scan of the whole range). The page runs it through the data
   * plugin's search service on `dataset` (the language's search interceptor, as on the Logs page),
   * keeps at most `size` rows, and shows them in the order returned.
   */
  buildPreviewQuery(args: SourceTypeLogsDrilldownQueryArgs & { size: number }): string;
  /**
   * A card's histogram query, in the dataset's language: event counts per `interval` bucket over
   * the page's time range, returning the columns named by {@link SourceTypeHistogramColumns}. The
   * page picks `interval` (in the form Explore's histogram uses, e.g. `30s`, `5m`, `1d`) for about
   * 20 bars, and runs it like the preview. Return undefined (or omit this) for no histogram.
   */
  buildHistogramQuery?(
    args: SourceTypeLogsDrilldownQueryArgs & { interval: string; timeFieldName: string }
  ): string | undefined;
  /**
   * Called when a card's preview query fails (it rejected, and wasn't stopped). Return why the item
   * can't be queried now when the error shows that, for example a query refused for it: the card
   * then shows it as for an item listed with `unavailable` (no Run, can't be newly ticked) until the
   * items are listed again. Return undefined to show the error as is. Pass translated strings.
   */
  unavailableFor?(args: {
    scope: SourceTypeLogsDrilldownScope;
    item: SourceTypeLogsDrilldownItem;
    /** What the query rejected with, as is (status, body…). */
    error: unknown;
  }): SourceTypeLogsDrilldownItemUnavailable | undefined;
  /**
   * The most items one dataset can hold (e.g. how many items one query can read). The page stops
   * further ticks at this many. Omit for no limit.
   */
  maxSelection?: number;
  /**
   * The dataset the selected items open as on the Logs page. Set `language` on it: the Logs page
   * switches to it. Its type must be one of the source's `datasetTypes`.
   */
  toDataset(args: {
    scope: SourceTypeLogsDrilldownScope;
    items: SourceTypeLogsDrilldownItem[];
  }): Promise<Dataset>;
  /**
   * The group an item belongs to for the page's Prefix grouping, e.g. `app/web/`. Omit to
   * offer A–Z only.
   */
  groupOf?(item: SourceTypeLogsDrilldownItem): string;
  /**
   * Replaces the page's empty and listing-failed states with the source's own, e.g. why a scope
   * lists nothing and what to do. It gets the page's own state as `children`.
   */
  EmptyState?: ComponentType<SourceTypeLogsDrilldownEmptyStateProps>;
}

/** A time range as the metric browser passes it (date math, e.g. `now-15m`). */
export interface SourceTypeMetricsTimeRange {
  from: string;
  to: string;
}

/**
 * The resource client a source registers in the data plugin's `resourceClientFactory` and names
 * with `metricsResourceClientId`: the Prometheus resource calls the metric browser and the PromQL
 * builder make for the source's datasets.
 */
export interface SourceTypeMetricsResourceClient {
  getMetrics(
    dataConnectionId: string,
    meta?: Record<string, unknown>,
    timeRange?: SourceTypeMetricsTimeRange
  ): Promise<string[]>;
  getMetricMetadata(
    dataConnectionId: string,
    meta: Record<string, unknown> | undefined,
    metric?: string,
    timeRange?: SourceTypeMetricsTimeRange
  ): Promise<Record<string, Array<{ type?: string; help?: string; unit?: string }>>>;
  getSeries(
    dataConnectionId: string,
    match: string,
    meta?: Record<string, unknown>,
    timeRange?: SourceTypeMetricsTimeRange
  ): Promise<Array<Record<string, string>>>;
  getLabels(
    dataConnectionId: string,
    meta?: Record<string, unknown>,
    metric?: string,
    timeRange?: SourceTypeMetricsTimeRange
  ): Promise<string[]>;
  getLabelValues(
    dataConnectionId: string,
    meta: Record<string, unknown> | undefined,
    label: string,
    timeRange?: SourceTypeMetricsTimeRange
  ): Promise<string[]>;
}

export interface SourceTypeRegistrySetup {
  register: (definition: SourceTypeDefinition) => void;
  /**
   * Names a registered source (the built-in one included) the way this deployment knows it.
   * With a flavor, the label replaces the source's label on that flavor, `flavorLabels`
   * included. Without one, it replaces `label` only: a flavor with its own `flavorLabels` entry
   * keeps it unless a label is also set for that flavor.
   */
  setLabel: (sourceTypeId: string, label: string, flavor?: ExploreFlavor) => void;
}

export class SourceTypeRegistryService {
  private readonly sourceTypes = new Map<string, SourceTypeDefinition>();
  // Labels set with `setLabel`, by source id, then by flavor ('' for every flavor).
  private readonly labelOverrides = new Map<string, Map<string, string>>();
  // Called with every source, already registered or still to come (see `onRegister`).
  private readonly registerListeners: Array<(definition: SourceTypeDefinition) => void> = [];

  constructor() {
    this.register(openSearchSourceType);
  }

  public register(definition: SourceTypeDefinition): void {
    if (this.sourceTypes.has(definition.id)) {
      throw new Error(`Explore source type "${definition.id}" is already registered`);
    }
    for (const existing of this.sourceTypes.values()) {
      const claimed = definition.datasetTypes.find((type) => existing.datasetTypes.includes(type));
      if (claimed) {
        throw new Error(
          `Dataset type "${claimed}" already belongs to Explore source type "${existing.id}"`
        );
      }
    }
    this.sourceTypes.set(definition.id, definition);
    this.registerListeners.forEach((listener) => listener(definition));
  }

  /**
   * Calls `listener` with each registered source now, and with each one registered later. Sources
   * may register from their plugin's `start`, which runs after Explore's, so anything Explore
   * derives from the registry at start has to follow later registrations too.
   */
  public onRegister(listener: (definition: SourceTypeDefinition) => void): void {
    this.registerListeners.push(listener);
    this.sourceTypes.forEach((definition) => listener(definition));
  }

  public get(id: string): SourceTypeDefinition | undefined {
    return this.sourceTypes.get(id);
  }

  /** Source types offered for a flavor (all of them when no flavor is given), sorted by order. */
  public getAll(flavor?: ExploreFlavor | null): SourceTypeDefinition[] {
    return Array.from(this.sourceTypes.values())
      .filter(
        (sourceType) => !flavor || (sourceType.flavors ?? [ExploreFlavor.Logs]).includes(flavor)
      )
      .sort((a, b) => (a.order ?? 100) - (b.order ?? 100));
  }

  /**
   * The source type that owns a dataset. OpenSearch owns every dataset type no other source
   * claims, so this never returns undefined.
   */
  public getForDataset(dataset?: { type?: string }): SourceTypeDefinition {
    const owner = Array.from(this.sourceTypes.values()).find(
      (sourceType) =>
        sourceType.id !== OPENSEARCH_SOURCE_TYPE_ID &&
        !!dataset?.type &&
        sourceType.datasetTypes.includes(dataset.type)
    );
    return owner ?? openSearchSourceType;
  }

  /** A source's label on a flavor. */
  public getLabel(sourceType: SourceTypeDefinition, flavor?: ExploreFlavor | null): string {
    const overrides = this.labelOverrides.get(sourceType.id);
    return (
      (flavor && overrides?.get(flavor)) ||
      (flavor && sourceType.flavorLabels?.[flavor]) ||
      overrides?.get('') ||
      sourceType.label
    );
  }

  /** See {@link SourceTypeRegistrySetup.setLabel}. */
  public setLabel(sourceTypeId: string, label: string, flavor?: ExploreFlavor): void {
    if (!this.sourceTypes.has(sourceTypeId)) {
      throw new Error(`Explore source type "${sourceTypeId}" is not registered`);
    }
    const overrides = this.labelOverrides.get(sourceTypeId) ?? new Map<string, string>();
    overrides.set(flavor ?? '', label);
    this.labelOverrides.set(sourceTypeId, overrides);
  }

  /** Whether a dataset belongs to a registered (non-OpenSearch) source offered on a flavor. */
  public isRegisteredSourceDataset(
    dataset: { type?: string } | undefined,
    flavor: ExploreFlavor
  ): boolean {
    const owner = this.getForDataset(dataset);
    return (
      owner.id !== OPENSEARCH_SOURCE_TYPE_ID &&
      (owner.flavors ?? [ExploreFlavor.Logs]).includes(flavor)
    );
  }

  /**
   * Explore settings for a language: the active dataset's source's entry when there is a dataset,
   * else the first source that lists it. Undefined for languages no source lists (built-ins).
   */
  public getLanguageSettings(
    languageId?: string,
    dataset?: { type?: string }
  ): SourceTypeLanguageSettings | undefined {
    if (!languageId) return undefined;
    if (dataset?.type) return this.getForDataset(dataset).languageSettings?.[languageId];
    // A source's settings for a built-in language apply only on that source's own datasets.
    if (BUILT_IN_LANGUAGES.includes(languageId)) return undefined;
    for (const sourceType of this.sourceTypes.values()) {
      const settings = sourceType.languageSettings?.[languageId];
      if (settings) return settings;
    }
    return undefined;
  }

  /**
   * How to introduce a language on the active dataset's source. A source that lists the language
   * describes it entirely (built-in wording would name the wrong store); otherwise a built-in
   * language gets Explore's own wording.
   */
  public getLanguageGuide(
    languageId?: string,
    dataset?: { type?: string }
  ): SourceTypeLanguageGuide {
    if (!languageId) return {};
    const settings = this.settingsFor(languageId, dataset);
    if (settings) {
      const { label, tag, description, docLink, sampleQueries, codeLanguage } = settings;
      return { label, tag, description, docLink, sampleQueries, codeLanguage };
    }
    return BUILT_IN_LANGUAGE_GUIDES[languageId] ?? {};
  }

  /**
   * What to call a language on the active dataset's source: its guide's label, else the title the
   * language is registered with in the data plugin, else its id.
   */
  public getLanguageLabel(
    languageId: string | undefined,
    dataset: { type?: string } | undefined
  ): string {
    if (!languageId) return '';
    return (
      this.getLanguageGuide(languageId, dataset).label ?? registeredTitle(languageId) ?? languageId
    );
  }

  /**
   * The resource client the Metrics page's metric browser and PromQL builder use for a dataset's
   * source, or undefined when the source has none (the page then offers only its Query tab).
   */
  public getMetricsResourceClientId(dataset?: { type?: string }): string | undefined {
    return this.getForDataset(dataset).metricsResourceClientId;
  }

  /**
   * Whether a metrics query editor shows the PromQL builder rows for a language: PromQL on a
   * source with a metrics resource client for the builder to call, unless the source brings its
   * own editor for PromQL. Otherwise the editor is the source's own or a single code editor.
   */
  public usesPromQLRows(languageId?: string, dataset?: { type?: string }): boolean {
    return (
      languageId === 'PROMQL' &&
      !this.getLanguageSettings(languageId, dataset)?.metricsQueryEditor &&
      !!this.getMetricsResourceClientId(dataset)
    );
  }

  /**
   * Whether a language queries metrics: PromQL, or a language a registered source offered on the
   * Metrics flavor lists. Such a query needs a metrics dataset and keeps its query options.
   */
  public isMetricsLanguage(languageId?: string): boolean {
    if (languageId === 'PROMQL') return true;
    if (!languageId || BUILT_IN_LANGUAGES.includes(languageId)) return false;
    return this.getAll(ExploreFlavor.Metrics).some(
      (sourceType) =>
        sourceType.id !== OPENSEARCH_SOURCE_TYPE_ID && !!sourceType.languageSettings?.[languageId]
    );
  }

  /**
   * Whether Explore should run a histogram query: the source's own, or for a built-in language
   * Explore's. Built-in languages no source lists keep their behavior.
   */
  public supportsHistogram(languageId?: string, dataset?: { type?: string }): boolean {
    const settings = this.settingsFor(languageId, dataset);
    if (!settings) return languageId !== 'PROMQL';
    if (settings.buildHistogramQuery) return true;
    // Explore's own histogram query is PPL or SQL, which no other language can run.
    return !!settings.supportsHistogram && ['PPL', 'SQL'].includes(languageId ?? '');
  }

  /** The source's own histogram query builder for a language, if it has one. */
  public getHistogramQueryBuilder(
    languageId?: string,
    dataset?: { type?: string }
  ): SourceTypeLanguageSettings['buildHistogramQuery'] {
    return this.settingsFor(languageId, dataset)?.buildHistogramQuery;
  }

  /** Whether the Logs page may show its visual builder. Built-in languages keep their behavior. */
  public supportsVisualBuilder(languageId?: string, dataset?: { type?: string }): boolean {
    const settings = this.settingsFor(languageId, dataset);
    return settings ? !!(settings.supportsVisualBuilder || settings.visualBuilder) : true;
  }

  /** The source's own visual builder translation for a language; undefined means PPL's. */
  public getVisualBuilder(
    languageId?: string,
    dataset?: { type?: string }
  ): SourceTypeVisualBuilder | undefined {
    return this.settingsFor(languageId, dataset)?.visualBuilder;
  }

  /** Whether Explore can run a language: a built-in one, or one a registered source lists. */
  public isExploreLanguage(languageId?: string): boolean {
    return (
      !!languageId &&
      (BUILT_IN_LANGUAGES.includes(languageId) || !!this.getLanguageSettings(languageId))
    );
  }

  /** Whether any of a source's languages can use the visual builder (OpenSearch's can). */
  public hasVisualBuilder(sourceType: SourceTypeDefinition): boolean {
    const settings = Object.values(sourceType.languageSettings ?? {});
    return (
      settings.length === 0 || settings.some((s) => s.supportsVisualBuilder || s.visualBuilder)
    );
  }

  // The active source's settings. For a non-built-in language seen briefly on another source's
  // dataset (mid-switch), use the settings of a source that lists it rather than PPL's behavior.
  private settingsFor(languageId?: string, dataset?: { type?: string }) {
    const settings = this.getLanguageSettings(languageId, dataset);
    if (settings || !dataset || !languageId || BUILT_IN_LANGUAGES.includes(languageId)) {
      return settings;
    }
    return this.getLanguageSettings(languageId);
  }

  /**
   * The flavor the visualization editor opens a source on, which is passed to its
   * `resolveDefaultDataset`: the first of the source's flavors where one of its languages shows on
   * the Visualization tab (its `tabs`, else that flavor's default tabs). A source that lists no
   * languages of its own runs only built-in ones, which Explore charts: its first flavor. Undefined
   * when none of its languages reaches the Visualization tab; the editor then doesn't offer it.
   */
  public getVisualizationFlavor(sourceType: SourceTypeDefinition): ExploreFlavor | undefined {
    const flavors = sourceType.flavors ?? [ExploreFlavor.Logs];
    const settings = Object.values(sourceType.languageSettings ?? {});
    if (settings.length === 0) return flavors[0];
    return flavors.find((flavor) =>
      settings.some((languageSettings) =>
        (languageSettings.tabs ?? DEFAULT_TABS[flavor]).includes(EXPLORE_VISUALIZATION_TAB_ID)
      )
    );
  }

  /** Languages sources list for a tab on a flavor, to add to that tab's supported languages. */
  public getLanguagesForTab(tabId: string, flavor: ExploreFlavor): string[] {
    const languages = new Set<string>();
    this.getAll(flavor).forEach((sourceType) => {
      Object.entries(sourceType.languageSettings ?? {}).forEach(([languageId, settings]) => {
        if ((settings.tabs ?? DEFAULT_TABS[flavor]).includes(tabId)) languages.add(languageId);
      });
    });
    return Array.from(languages);
  }

  public setup(): SourceTypeRegistrySetup {
    return {
      register: (definition) => this.register(definition),
      setLabel: (sourceTypeId, label, flavor) => this.setLabel(sourceTypeId, label, flavor),
    };
  }
}

// The title a language is registered with. Explore's services are unset in some unit tests.
const registeredTitle = (languageId: string): string | undefined => {
  try {
    return getServices().data.query.queryString.getLanguageService().getLanguage(languageId)?.title;
  } catch {
    return undefined;
  }
};

// Read from components and query actions that have no services handle. Falls back to a registry
// holding only the built-in OpenSearch source, which is also what unit tests get.
let activeRegistry: SourceTypeRegistryService | undefined;
export const setSourceTypeRegistry = (registry: SourceTypeRegistryService) => {
  activeRegistry = registry;
};
export const getSourceTypeRegistry = (): SourceTypeRegistryService => {
  if (!activeRegistry) activeRegistry = new SourceTypeRegistryService();
  return activeRegistry;
};
