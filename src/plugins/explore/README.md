# Explore Plugin (experimental)

This plugin is experimental and will change in future releases.

The Explore plugin represents an evolution of the Discover experience in OpenSearch Dashboards, providing enhanced query capabilities and multi-dataset support.

## Overview

This plugin introduces a query-driven data exploration experience while maintaining compatibility with the existing Discover functionality. It serves as a forward-looking replacement for Discover that will eventually become the primary data exploration interface.

## Why a New Plugin?

Creating a separate plugin instead of directly modifying Discover allows us to:

1. Prevent regression on the existing Discover plugin while implementing new features
2. Build a new architecture for a query-driven experience
3. Enable incremental adoption as users transition to the new experience

## Relationship to Other Plugins

### Discover Plugin
Explore builds upon Discover's core functionality while enhancing it with multi-dataset support and flexible query capabilities. Eventually, Explore will replace Discover entirely as a backward-compatible upgrade.

### Data Explorer Plugin
While Data Explorer provides a consolidated view of all data exploration tools, Explore focuses specifically on the search and analysis experience within that broader ecosystem.

## Running the Plugin

To run the Explore plugin:

```bash
yarn start:explore
```

## For OpenSearch Dashboards 3.3 Docker and Binary Releases

For OpenSearch Dashboards 3.3 Docker and binary releases, follow these steps:

Update your `config/opensearch_dashboards.yml` file with the following configuration block enabled:

```yaml
# ===========================================
# The new OpenSearch Dashboards Experience
# Enable the following three flags together for the new OpenSearch Dashboards discover features
# ===========================================

# Set the value of this setting to true to enable multiple data source feature.
# data_source.enabled: true

# Set the value to true to enable workspace feature
# Please note, workspace will not work with multi-tenancy. To enable workspace feature, you need to disable multi-tenancy first with `opensearch_security.multitenancy.enabled: false`
# workspace.enabled: true

# explore.enabled: true
```

Once the above flags are enabled, when users visit the home page, they will see the workspace page.

### Creating a Data Source

![Workspace Page](img/workspace.png)

1. Click "Data administration" to navigate to the Data administration overview page

![Data Administration Page](img/data_admin_page.png)

2. Click "Data sources" and then "Create direct query connection"

![Data Sources Page](img/data_sources.png)

3. Follow the creation workflow and fill in the required connection details

![Create Data Source Step 1](img/create_data_source.png)

![Create Data Source Step 2](img/create_data_source_2.png)

4. After receiving a successful "Test connection" result, click "Connect to OpenSearch Cluster"

5. Once the data source is created, click the "Home" button to return to the workspace page

![Home Page](img/home.png)

### Creating an Observability Workspace

![Workspace Page](img/workspace1.png)

1. From the workspace page, click "Observability" and then "+ Create workspace"

![Workspace Creation](img/workspace_creation.png)

2. Fill out the information and associate the data source you just created, then press "Create workspace"

![Landing Page](img/landing_page.png)

3. You will be automatically entered into your new workspace where you can create or select an index pattern to explore your data.

## Enhanced Trace Observability in OpenSearch Dashboards 3.3

Built on the Discover interface and new in 3.3, Discover Traces provides a central interface for querying and exploring traces across large distributed systems. Traces includes a click-to-filter interface, allowing construction of complex PPL queries without having to write them. When a trace requires deeper investigation, a new trace details page reveals individual trace journeys, displaying complete metadata, attributes, and execution context for that specific operation.
A
To enable the Discover Traces functionality, enable the following experimental setting in your `config/opensearch_dashboards.yml` file:

```yaml
# @experimental Set the value to true to enable discover traces
# explore.discoverTraces.enabled: true
```

For detailed setup instructions and configuration guidance for the Discover Traces feature, please refer to the [Traces Setup Documentation](https://github.com/opensearch-project/OpenSearch-Dashboards/blob/main/src/plugins/explore/public/application/pages/traces/README.md).

## Visual query builder for a source type's language

A plugin that registers a source type (`explore.sourceTypes.register(...)` in `setup`) can let one of its languages use the Logs page's visual builder: the Code / Builder toggle with search, filter, aggregation, group-by and sort rows. The builder keeps its own rows and controls; the language supplies the translation, as a `SourceTypeVisualBuilder` (exported from `explore/public`) on `languageSettings[<language>].visualBuilder`. PPL uses the same contract.

```ts
explore.sourceTypes.register({
  id: 'my-source',
  // ...
  languageSettings: {
    MyQL: {
      visualBuilder: {
        build: (state, getFieldType) => '...', // rows -> query text
        parse: (query) => ({ canBuild: false, state }), // query text -> rows, or Code only
        aggregationColumn: (agg) => '...', // a metric's result column, for sort
        filterText: (filter, getFieldType) => '...', // one filter as written, for its tooltip
        // Optional:
        aggregations: ['count', 'sum', 'avg'], // narrow the menus
        filterOperators: ['is', 'is_not', 'is_one_of', 'exists', 'matches'], // `matches` is opt-in
        filtersText: (filters, getFieldType) => '...', // several filters as one condition (else one per line)
        timeBucketText: (field, interval) => '...', // a time bucket as written, for its tooltip
        valueSuggestions: false, // typed filter values instead of suggestions
        getFields: async (dataset) => [{ name: 'service', type: 'string' }],
        profile: MY_PROFILE, // a BuilderProfile: quick filters, measures, placeholder; null for none
      },
    },
  },
});
```

- `parse` returns `canBuild: false` for anything the rows can't show exactly, so switching to Builder never drops part of a query.
- `build` gets values as typed: quote them unless `getFieldType` says the field is numeric. A time bucket's interval can be one the user typed; write the language's form of it or skip the bucket.
- `getFields` adds fields the dataset doesn't list (called on open, on a dataset change and after each query). A field it returns without a type is offered for numeric aggregations and every filter operator.
- `matches` (a pattern in the language's own regex dialect) is offered only by a language that lists it in `filterOperators`. Its value is always typed.
- `profile` replaces the page's builder profile (Logs, Traces) for this language. Those are written for OpenSearch field names and PPL, so a source with its own language should usually set one, or `null` for no curated controls. A profile's `filtersHint` is a line of help at the end of the Filters row.
- Without `visualBuilder` (or `supportsVisualBuilder`, which uses PPL's translation), a language other than PPL stays code only. The search box has PPL autocomplete only for PPL.

See the TSDoc in `public/services/source_type_registry/visual_builder.ts` for the full contract.

## A source type in the visualization editor

The visualization editor (Add > Visualization editor on a dashboard) offers a registered source type when one of its languages shows the Visualization tab (`explore_visualization_tab` in `languageSettings[<language>].tabs`, or in the flavor's default tabs when the language sets none). Its language pill then opens the picker of Explore's query panel (`LanguagePicker` in `public/components/query_panel/query_panel_widgets/language_toggle`): the "Source type" column (OpenSearch, those sources, and the active source), and the active source's languages under "Query language for <source>". With no such source registered and an OpenSearch dataset active, the editor keeps its own language menu, which lists the languages only.

Picking a source opens its default dataset (`resolveDefaultDataset`, on the first of its `flavors` where a language shows the Visualization tab) in that dataset's language, with an empty editor. Nothing runs until the user selects Update or Refresh in the top nav. The dataset picker and the language picker then offer the source's own datasets and languages (its `datasetSelector` and its dataset type's `supportedLanguages`).

A dataset type with `meta.requiresExplicitRun` runs nothing on its own in the editor either: not on page load (opening a saved visualization or a reloaded URL) and not when a dashboard variable's value changes. After a run, a changed value stages the query instead: the button reads "Update".

While one of a registered source's datasets is active, the chart area shows the query states of Explore's Logs and Metrics pages: the "Start searching" prompt (for an explicit-run dataset its Update runs the text typed in the editor, as the top nav's Update does), Explore's no results (for PromQL, with the source's `metricsEmptyHint`), "Searching", and Explore's error panel. The source's `emptyState` can replace any of them at the `visualizationEditor` location, as it does Explore's results area at `logsResults`. An OpenSearch dataset keeps the editor's own states.

Picking another selection of an explicit-run dataset (another dataset of the same source that runs the current query) keeps the query for the user to run there, as Explore's pages do. A query still running stops. The chart stays, under "Results are from the previous selection. Run the query to update them." (`StaleSelectionCallout`), until the query runs on the new selection; text edited since the last run is staged instead, with the "Start searching" prompt and no chart.

## Future Plans

The long-term goal is for Explore to completely replace the Discover plugin. This transition will happen gradually while maintaining backward compatibility to ensure a smooth transition for users and developers who have built workflows around Discover.