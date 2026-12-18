/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { isEqual } from 'lodash';
import { merge, Subscription } from 'rxjs';
import React from 'react';
import { createRoot, Root } from 'react-dom/client';
import { i18n } from '@osd/i18n';
import { RequestAdapter, Adapters } from '../../../inspector/public';
import {
  opensearchFilters,
  Filter,
  TimeRange,
  FilterManager,
  getTime,
  Query,
  UI_SETTINGS,
  IFieldType,
} from '../../../data/public';
import { Container, Embeddable, IEmbeddable } from '../../../embeddable/public';
import { AgentTracesInput, AgentTracesOutput } from './types';
import {
  getRequestInspectorStats,
  getResponseInspectorStats,
  getServices,
  IndexPattern,
  ISearchSource,
} from '../application/legacy/discover/opensearch_dashboards_services';
import { AGENT_TRACES_EMBEDDABLE_TYPE } from './constants';
import { SortOrder } from '../types/saved_agent_traces_types';
import { SavedAgentTraces } from '../saved_agent_traces';
import { AgentTracesEmbeddableComponent } from './agent_traces_embeddable_component';
import { AgentTracesServices } from '../types';
import { DOC_HIDE_TIME_COLUMN_SETTING, SAMPLE_SIZE_SETTING } from '../../common';
import * as columnActions from '../application/legacy/discover/application/utils/state_management/common';
import { buildColumns } from '../application/legacy/discover/application/utils/columns';
import { UiActionsStart, APPLY_FILTER_TRIGGER } from '../../../ui_actions/public';
import { defaultPrepareQueryString } from '../application/utils/state_management/actions/query_actions';
import { addPPLSourceClause } from '../application/utils/languages/ppl/get_query_string_with_source';
import { VisualizationBuilder } from '../../../explore/public';
import { ExecutionContextSearch } from '../../../expressions/common';
import { setStateToOsdUrl } from '../../../opensearch_dashboards_utils/public';
import { PLUGIN_ID, AGENT_TRACES_SESSION_ID_FIELD } from '../../common';
import { TraceRow } from '../application/pages/traces/hooks/tree_utils';
import {
  getTimestampFormatters,
  TimestampFormatters,
} from '../application/pages/traces/hooks/timestamp_formatters';
import { hitToBaseRow } from '../application/pages/traces/table_shared';
import {
  PPLService,
  escapePPLValue,
} from '../application/pages/traces/trace_details/data_fetching/ppl_request_helpers';
import { fetchSessions } from '../application/pages/sessions/fetch_sessions';
import { SessionRow } from '../application/pages/sessions/session_utils';
import { AgentView, isAgentView } from './agent_view_panel';
import { OpenSearchSearchHit } from '../types/doc_views_types';
import type { QueryWarning } from '../../../explore/public';
import { prepareAgentSpansQuery, prepareRootSpansQuery } from '../application/tab_queries';
import { nestedAiRunsAmong, runKey } from '../application/pages/traces/hooks/shadowed_ai_roots';
import { dropShadowedAiRoots, ensureAiRootFieldChecked } from '../application/utils/ai_root';

export interface SearchProps {
  description?: string;
  sort?: SortOrder[];
  inspectorAdapters?: Adapters;
  rows?: any[];
  indexPattern?: IndexPattern;
  hits?: number;
  isLoading?: boolean;
  services: AgentTracesServices;
  sharedItemTitle?: string;
  displayTimeColumn: boolean;
  title: string;
  columns?: string[];
  onSort?: (sort: SortOrder[]) => void;
  onAddColumn?: (column: string) => void;
  onRemoveColumn?: (column: string) => void;
  onReorderColumn?: (col: string, source: number, destination: number) => void;
  onMoveColumn?: (column: string, index: number) => void;
  onSetColumns?: (columns: string[]) => void;
  onFilter?: (field: IFieldType, value: string[], operator: string) => void;
  visualizationBuilder?: VisualizationBuilder;
  searchContext?: ExecutionContextSearch;
  /** Saved from the Traces, Spans or Sessions tab: render the agent table for that tab. */
  agentView?: AgentView;
  agentRows?: TraceRow[];
  sessions?: SessionRow[];
  agentTotal?: number | null;
  agentError?: string;
  /** Partial-result warnings of the query behind the agent table. */
  agentWarnings?: QueryWarning[];
  formatTs?: (ts: string) => string;
  onOpenTrace?: (row: TraceRow) => void;
  onOpenSession?: (session: SessionRow) => void;
}

/** Read the tab a saved search was saved from (its `uiState.activeTab`). */
const savedActiveTab = (uiState: unknown): string | undefined => {
  try {
    const parsed = typeof uiState === 'string' ? JSON.parse(uiState || '{}') : uiState;
    return (parsed as { activeTab?: string })?.activeTab;
  } catch {
    return undefined;
  }
};

interface AgentTracesEmbeddableConfig {
  savedAgentTraces: SavedAgentTraces;
  editUrl: string;
  editPath: string;
  indexPatterns?: IndexPattern[];
  editable: boolean;
  filterManager: FilterManager;
  services: AgentTracesServices;
  editApp: string;
}

export class AgentTracesEmbeddable
  extends Embeddable<AgentTracesInput, AgentTracesOutput>
  implements IEmbeddable<AgentTracesInput, AgentTracesOutput>
{
  private abortController?: AbortController;
  private readonly savedAgentTraces: SavedAgentTraces;
  private inspectorAdaptors: Adapters;
  private searchProps?: SearchProps;
  private filtersSearchSource?: ISearchSource;
  private subscription: Subscription;
  private autoRefreshFetchSubscription?: Subscription;
  public readonly type = AGENT_TRACES_EMBEDDABLE_TYPE;
  private panelTitle: string = '';
  private filterManager: FilterManager;
  private services: AgentTracesServices;
  private prevState = {
    filters: undefined as Filter[] | undefined,
    query: undefined as Query | undefined,
    timeRange: undefined as TimeRange | undefined,
  };
  private node?: HTMLElement;
  private root?: Root;
  private visualizationBuilder?: VisualizationBuilder;
  private agentView?: AgentView;
  /** Base PPL query (source + user query) for the Sessions view, which runs its own queries. */
  private sessionsBaseQuery?: string;
  private savedQuery?: Query;

  constructor(
    {
      savedAgentTraces,
      editUrl,
      editPath,
      indexPatterns,
      editable,
      filterManager,
      services,
      editApp,
    }: AgentTracesEmbeddableConfig,
    initialInput: AgentTracesInput,
    private readonly executeTriggerActions: UiActionsStart['executeTriggerActions'],
    parent?: Container
  ) {
    super(
      initialInput,
      {
        defaultTitle: savedAgentTraces.title,
        editUrl,
        editPath,
        editApp,
        indexPatterns,
        editable,
      },
      parent
    );
    this.services = services;
    this.filterManager = filterManager;
    this.savedAgentTraces = savedAgentTraces;
    this.inspectorAdaptors = {
      requests: new RequestAdapter(),
    };
    this.initializeSearchProps();

    this.subscription = merge(this.getOutput$(), this.getInput$()).subscribe(() => {
      this.panelTitle = this.output.title || '';
      if (this.searchProps) {
        this.updateHandler(this.searchProps);
      }
    });
    this.autoRefreshFetchSubscription = getServices()
      .timefilter.getAutoRefreshFetch$()
      .subscribe(() => {
        if (this.searchProps) {
          this.updateHandler(this.searchProps, true);
        }
      });
  }

  private initializeSearchProps() {
    const { searchSource } = this.savedAgentTraces;
    const indexPattern = searchSource.getField('index');

    // Parse saved visualization config
    const visualization = JSON.parse(this.savedAgentTraces.visualization || '{}');
    const isVisualizationTab = visualization.chartType && visualization.axesMapping;

    // Set up VisualizationBuilder for visualization tabs
    if (isVisualizationTab) {
      this.visualizationBuilder = new VisualizationBuilder({
        // @ts-expect-error TS2353 TODO(ts-error): fixme
        getExpressions: () => this.services.expressions,
      });
      this.visualizationBuilder.setVisConfig({
        type: visualization.chartType,
        styles: visualization.params,
        axesMapping: visualization.axesMapping,
      });
    }

    const searchProps: SearchProps = {
      inspectorAdapters: this.inspectorAdaptors,
      rows: [],
      description: this.savedAgentTraces.description,
      services: this.services,
      indexPattern,
      isLoading: false,
      displayTimeColumn: this.services.uiSettings.get(DOC_HIDE_TIME_COLUMN_SETTING, false),
      title: this.savedAgentTraces.title,
      visualizationBuilder: this.visualizationBuilder,
      formatTs: this.formatTs,
      onOpenTrace: (row) =>
        this.openInAgentTraces('traces', `| where traceId = ${escapePPLValue(row.traceId)}`),
      onOpenSession: (session) =>
        this.openInAgentTraces(
          'sessions',
          `| where \`${AGENT_TRACES_SESSION_ID_FIELD}\` = ${escapePPLValue(session.sessionId)}`
        ),
    };
    const timeRangeSearchSource = searchSource.create();
    timeRangeSearchSource.setField('filter', () => {
      if (!this.searchProps || !this.input.timeRange) return;
      return getTime(indexPattern, this.input.timeRange);
    });
    this.filtersSearchSource = searchSource.create();
    this.filtersSearchSource.setParent(timeRangeSearchSource);
    searchSource.setParent(this.filtersSearchSource);
    const activeTab = savedActiveTab(this.savedAgentTraces.uiState);
    this.agentView = !isVisualizationTab && isAgentView(activeTab) ? activeTab : undefined;
    searchProps.agentView = this.agentView;
    const query = this.savedAgentTraces.searchSource.getField('query');
    this.savedQuery = query ? { ...query } : undefined;
    if (query && this.agentView) {
      // Same query the tab runs in the app (e.g. Traces = root agent spans).
      this.sessionsBaseQuery = defaultPrepareQueryString(query);
      // The tab registry is only filled when the app mounts, so use the tab queries directly.
      query.query =
        this.agentView === 'traces'
          ? prepareRootSpansQuery(query)
          : this.agentView === 'spans'
            ? prepareAgentSpansQuery(query)
            : this.sessionsBaseQuery;
    } else if (query) {
      if (isVisualizationTab) {
        // Visualization tabs keep the full query (including stats) to get aggregated data.
        // Only add the source clause without stripping stats.
        query.query = addPPLSourceClause(query).query;
      } else {
        // Data tabs (logs, traces, spans) strip stats to fetch raw rows.
        query.query = defaultPrepareQueryString(query);
      }
    }
    searchSource.setFields({
      index: indexPattern,
      query,
      highlightAll: true,
      version: true,
    });

    searchProps.onSort = (newSort) => {
      this.updateInput({ sort: newSort });
    };

    searchProps.onAddColumn = (columnName: string) => {
      if (!searchProps.columns) {
        return;
      }
      const updatedColumns = buildColumns(
        columnActions.addColumn(searchProps.columns, { column: columnName })
      );
      this.updateInput({ columns: updatedColumns });
    };

    searchProps.onRemoveColumn = (columnName: string) => {
      if (!searchProps.columns) {
        return;
      }
      const updatedColumns = columnActions.removeColumn(searchProps.columns, columnName);
      const updatedSort =
        searchProps.sort && searchProps.sort.length
          ? searchProps.sort.filter((s) => s[0] !== columnName)
          : [];
      this.updateInput({ sort: updatedSort, columns: updatedColumns });
    };

    searchProps.onMoveColumn = (columnName, newIndex: number) => {
      if (!searchProps.columns) {
        return;
      }
      const oldIndex = searchProps.columns.indexOf(columnName);
      const updatedColumns = columnActions.reorderColumn(searchProps.columns, oldIndex, newIndex);
      this.updateInput({ columns: updatedColumns });
    };

    searchProps.onSetColumns = (columnNames: string[]) => {
      const columns = buildColumns(columnNames);
      this.updateInput({ columns });
    };

    searchProps.onFilter = async (field, value, operator) => {
      let filters = opensearchFilters.generateFilters(
        this.filterManager,
        field,
        value,
        operator,
        indexPattern?.id!
      );
      filters = filters.map((filter) => ({
        ...filter,
        $state: { store: opensearchFilters.FilterStateStore.APP_STATE },
      }));
      await this.executeTriggerActions(APPLY_FILTER_TRIGGER, {
        embeddable: this,
        filters,
      });
    };

    this.updateHandler(searchProps);
  }

  private async updateHandler(searchProps: SearchProps, force = false) {
    const { filters, query, timeRange } = this.input;
    const needFetch =
      force ||
      !opensearchFilters.onlyDisabledFiltersChanged(filters, this.prevState.filters) ||
      !isEqual(query, this.prevState.query) ||
      !isEqual(timeRange, this.prevState.timeRange);

    // If there is column or sort data on the panel, that means the original columns or sort settings have
    // been overridden in a dashboard.
    searchProps.columns = this.input.columns || this.savedAgentTraces.columns;
    searchProps.sort = this.input.sort || this.savedAgentTraces.sort;
    searchProps.sharedItemTitle = this.panelTitle;

    if (needFetch) {
      this.prevState = { filters, query, timeRange };
      this.searchProps = searchProps;
      try {
        await this.fetch();
      } catch (error: any) {
        this.updateOutput({
          loading: false,
          error: {
            name: error?.body?.error,
            message: error?.body?.message,
          },
        });
        throw error;
      }
    } else if (searchProps) {
      this.searchProps = searchProps;
    }
    if (this.node && this.searchProps) {
      this.renderComponent(this.node, this.searchProps);
    }
  }

  public reload() {
    if (this.searchProps) {
      this.updateHandler(this.searchProps, true);
    }
  }

  private tsFormatters?: TimestampFormatters;

  // The embeddable only shows list tables (opening a row goes to the app), so
  // its rows use the list format: to the second, like the app's lists. The
  // formatters are built once, not for every timestamp.
  private formatTs = (ts: string) => {
    if (!this.tsFormatters) {
      this.tsFormatters = getTimestampFormatters(this.services.uiSettings);
    }
    return this.tsFormatters.formatListTs(ts);
  };

  /** Open a trace or session in the Agent Traces app, with the dashboard's time range. */
  private openInAgentTraces(tab: AgentView, filter: string) {
    const query = this.savedQuery;
    let path = '#/';
    path = setStateToOsdUrl('_a', { ui: { activeTabId: tab } }, { useHash: false }, path);
    path = setStateToOsdUrl(
      '_q',
      { dataset: query?.dataset, language: query?.language ?? 'PPL', query: filter },
      { useHash: false },
      path
    );
    path = setStateToOsdUrl('_g', { time: this.input.timeRange }, { useHash: false }, path);
    this.services.core.application.navigateToApp(PLUGIN_ID, { path });
  }

  /** Sessions run their own queries (matching ids, per-session stats, root spans). */
  private fetchSessionsView = async () => {
    if (!this.searchProps) return;
    const dataset = this.savedQuery?.dataset;
    // Like fetch(): a newer refresh cancels this one, so a slow response cannot overwrite it.
    if (this.abortController) this.abortController.abort();
    const abortController = new AbortController();
    this.abortController = abortController;
    this.updateOutput({ loading: true, error: undefined });
    this.searchProps.isLoading = true;
    try {
      if (!dataset || !this.sessionsBaseQuery) throw new Error('Saved search has no dataset');
      const result = await fetchSessions(
        // The panel's time range (dashboard time or a per-panel override), as fetch() uses.
        new PPLService(this.services.data, {
          timeRange: this.input.timeRange,
          signal: abortController.signal,
        }),
        dataset,
        this.sessionsBaseQuery,
        this.formatTs
      );
      if (abortController.signal.aborted) return;
      this.searchProps.sessions = result.sessions;
      this.searchProps.agentTotal = result.totalSessions;
      this.searchProps.agentError = undefined;
      this.searchProps.agentWarnings = result.warnings;
      this.searchProps.rows = result.sessions;
      this.searchProps.hits = result.sessions.length;
    } catch (error: unknown) {
      if (abortController.signal.aborted) return;
      this.searchProps.sessions = [];
      this.searchProps.agentWarnings = undefined;
      this.searchProps.agentError = error instanceof Error ? error.message : String(error);
    }
    this.searchProps.isLoading = false;
    this.updateOutput({ loading: false, error: undefined });
  };

  /** Drops agent runs nested in another run of the rows; keeps every row if the lookup fails. */
  private dropNestedAiRuns = async <T extends { _source?: Record<string, unknown> }>(
    hits: T[],
    savedQuery: Query
  ): Promise<T[]> => {
    if (!savedQuery.dataset) return hits;
    try {
      const nested = await nestedAiRunsAmong(
        new PPLService(this.services.data, { signal: this.abortController?.signal }),
        savedQuery.dataset,
        defaultPrepareQueryString({ ...savedQuery, query: '' }),
        hits.map((hit) => ({
          traceId: String(hit._source?.traceId ?? ''),
          spanId: String(hit._source?.spanId ?? ''),
          parentSpanId: String(hit._source?.parentSpanId ?? ''),
        }))
      );
      return nested.size > 0
        ? hits.filter(
            (h) =>
              !nested.has(runKey(String(h._source?.traceId ?? ''), String(h._source?.spanId ?? '')))
          )
        : hits;
    } catch {
      return hits;
    }
  };

  private fetch = async () => {
    if (!this.searchProps) return;
    if (this.agentView === 'sessions') {
      await this.fetchSessionsView();
      return;
    }
    const { searchSource } = this.savedAgentTraces;
    if (this.abortController) this.abortController.abort();
    this.abortController = new AbortController();
    searchSource.setField('size', getServices().uiSettings.get(SAMPLE_SIZE_SETTING));

    this.inspectorAdaptors.requests.reset();
    const title = i18n.translate('agentTraces.embeddable.inspectorRequestDataTitle', {
      defaultMessage: 'Data',
    });
    const description = i18n.translate('agentTraces.embeddable.inspectorRequestDescription', {
      defaultMessage: 'This request queries OpenSearch to fetch the data for the agent traces.',
    });
    const inspectorRequest = this.inspectorAdaptors.requests.start(title, { description });
    inspectorRequest.stats(getRequestInspectorStats(searchSource));
    searchSource.getSearchRequestBody().then((body: Record<string, unknown>) => {
      inspectorRequest.json(body);
    });
    this.updateOutput({ loading: true, error: undefined });
    this.searchProps.isLoading = true;
    if (this.agentView === 'traces' && this.savedQuery) {
      // The Traces query names the AI-root marker only once it is known to be mapped.
      await ensureAiRootFieldChecked(
        new PPLService(this.services.data),
        this.savedQuery.dataset,
        defaultPrepareQueryString({ ...this.savedQuery, query: '' })
      );
      const currentQuery = searchSource.getField('query');
      if (currentQuery) {
        searchSource.setField('query', {
          ...currentQuery,
          query: prepareRootSpansQuery(this.savedQuery),
        });
      }
    }
    const query = searchSource.getField('query');
    const languageConfig = this.services.data.query.queryString
      .getLanguageService()
      .getLanguage(query!.language);
    const resp = await searchSource.fetch({
      abortSignal: this.abortController.signal,
      withLongNumeralsSupport: await getServices().uiSettings.get(
        UI_SETTINGS.DATA_WITH_LONG_NUMERALS
      ),
      ...(languageConfig &&
        languageConfig.fields?.formatter && {
          formatter: languageConfig.fields.formatter,
        }),
    });
    const rows =
      this.agentView === 'traces' && this.savedQuery
        ? await this.dropNestedAiRuns(dropShadowedAiRoots(resp.hits.hits), this.savedQuery)
        : resp.hits.hits;

    // Feed data to VisualizationBuilder for visualization tabs
    if (this.visualizationBuilder) {
      const fieldSchema = searchSource.getDataFrame()?.schema ?? [];
      this.visualizationBuilder.handleData(rows, fieldSchema);
      this.searchProps.searchContext = {
        query: this.input.query,
        filters: this.input.filters,
        timeRange: this.input.timeRange,
      };
    }

    this.updateOutput({ loading: false, error: undefined });
    inspectorRequest.stats(getResponseInspectorStats(resp, searchSource)).ok({ json: resp });
    this.searchProps.rows = rows;
    this.searchProps.agentWarnings = searchSource.getDataFrame()?.meta?.warnings;
    if (this.agentView) {
      this.searchProps.agentRows = rows.map(
        (hit: OpenSearchSearchHit<Record<string, unknown>>) =>
          hitToBaseRow(hit, this.formatTs) as TraceRow
      );
    }
    // NOTE: PPL response is not the same as OpenSearch response, resp.hits.total here is 0.
    this.searchProps.hits = resp.hits.hits.length;
    this.searchProps.isLoading = false;
  };

  private renderComponent(node: HTMLElement, searchProps: SearchProps) {
    if (!this.searchProps || !this.root) return;
    const MemorizedAgentTracesEmbeddableComponent = React.memo(AgentTracesEmbeddableComponent);
    this.root.render(<MemorizedAgentTracesEmbeddableComponent searchProps={searchProps} />);
  }

  public destroy() {
    super.destroy();
    if (this.subscription) {
      this.subscription.unsubscribe();
    }

    if (this.autoRefreshFetchSubscription) {
      this.autoRefreshFetchSubscription.unsubscribe();
    }

    if (this.abortController) {
      this.abortController.abort();
    }
    if (this.visualizationBuilder) {
      this.visualizationBuilder.reset();
    }
    if (this.searchProps) {
      delete this.searchProps;
    }
    if (this.root) {
      this.root.unmount();
    }
  }

  public render(node: HTMLElement) {
    if (!this.searchProps) {
      throw new Error('Search scope not defined');
    }
    if (this.root) {
      this.root.unmount();
    }
    this.node = node;
    this.node.style.height = '100%';
    this.root = createRoot(node);
  }

  public getInspectorAdapters() {
    return this.inspectorAdaptors;
  }
}
