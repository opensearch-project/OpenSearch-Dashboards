/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { useMemo } from 'react';
import { EuiFlexGroup, EuiFlexItem } from '@elastic/eui';
import { SearchProps } from './agent_traces_embeddable';
import { VisualizationNoResults } from '../../../visualizations/public';
// TODO: refactor it to now use legacy getServices
import {
  getDocViewsRegistry,
  getServices,
} from '../application/legacy/discover/opensearch_dashboards_services';
import { DataTable } from '../components/data_table/data_table';
import { getLegacyDisplayedColumns } from '../helpers/data_table_helper';
import { SAMPLE_SIZE_SETTING } from '../../common';
import { AgentViewPanel } from './agent_view_panel';
import { PartialResultIcon, hasPartialResult } from '../../../explore/public';

interface AgentTracesEmbeddableProps {
  searchProps: SearchProps;
}

export const AgentTracesEmbeddableComponent = ({ searchProps }: AgentTracesEmbeddableProps) => {
  const services = getServices();

  // Get docViewsRegistry for DataTable
  const docViewsRegistry = useMemo(() => getDocViewsRegistry(), []);

  // Convert columns to LegacyDisplayedColumn format for DataTable
  const displayedColumns = useMemo(() => {
    if (!searchProps.columns || !searchProps.indexPattern) {
      return [];
    }
    return getLegacyDisplayedColumns(
      searchProps.columns,
      searchProps.indexPattern,
      !searchProps.displayTimeColumn,
      false // isShortDots
    );
  }, [searchProps.columns, searchProps.indexPattern, searchProps.displayTimeColumn]);

  // Get sample size from UI settings
  const sampleSize = services.uiSettings.get(SAMPLE_SIZE_SETTING);

  // Create an adapter function to convert between the two filter function signatures
  const handleFilter = useMemo(() => {
    if (!searchProps.onFilter || !searchProps.indexPattern) {
      return () => {};
    }

    return (mapping: any, value: unknown, mode: '+' | '-') => {
      // Convert FieldMapping to IFieldType
      let fieldName: string;
      if (typeof mapping === 'string') {
        fieldName = mapping;
      } else if (mapping && typeof mapping === 'object' && 'name' in mapping) {
        fieldName = mapping.name;
      } else {
        return;
      }

      const field = searchProps.indexPattern?.getFieldByName(fieldName);
      if (!field) {
        return;
      }

      // Convert value to string array
      const values = Array.isArray(value) ? value.map(String) : [String(value)];

      // Convert mode to operator
      const operator = mode === '+' ? '+' : '-';

      searchProps.onFilter!(field, values, operator);
    };
  }, [searchProps]);

  const getEmbeddableContent = () => {
    // Saved from Traces, Spans or Sessions: the agent table for that tab (not raw spans).
    if (searchProps.agentView && (searchProps.agentError || searchProps.rows?.length)) {
      return (
        <AgentViewPanel
          view={searchProps.agentView}
          rows={searchProps.agentRows}
          sessions={searchProps.sessions}
          total={searchProps.agentTotal}
          error={searchProps.agentError}
          warnings={searchProps.agentWarnings}
          formatTs={searchProps.formatTs ?? ((ts) => ts)}
          onOpenTrace={searchProps.onOpenTrace ?? (() => {})}
          onOpenSession={searchProps.onOpenSession ?? (() => {})}
        />
      );
    }

    if (searchProps?.rows?.length === 0) {
      return (
        <EuiFlexItem>
          <VisualizationNoResults />
        </EuiFlexItem>
      );
    }

    // Render visualization chart if saved from a visualization tab
    if (searchProps.visualizationBuilder) {
      const visElement = searchProps.visualizationBuilder.renderVisualization({
        // @ts-expect-error TS2353 TODO(ts-error): fixme
        searchContext: searchProps.searchContext,
      });
      if (visElement) {
        return <EuiFlexItem style={{ minHeight: 0, flex: '1 1 auto' }}>{visElement}</EuiFlexItem>;
      }
    }

    return (
      <DataTable
        columns={displayedColumns}
        rows={searchProps.rows || []}
        dataset={searchProps.indexPattern!}
        hits={searchProps.hits}
        sampleSize={sampleSize}
        isShortDots={false}
        showPagination={true}
        docViewsRegistry={docViewsRegistry}
        onRemoveColumn={searchProps.onRemoveColumn}
        onAddColumn={searchProps.onAddColumn}
        onFilter={handleFilter}
      />
    );
  };

  return (
    <EuiFlexGroup
      gutterSize="xs"
      direction="column"
      responsive={false}
      data-test-subj="embeddedSavedAgentTraces"
      style={{ overflowX: 'auto' }}
    >
      {/* The agent tables carry their own icon; any other panel body gets one here. */}
      {!searchProps.agentView && hasPartialResult(searchProps.agentWarnings) && (
        <EuiFlexItem grow={false} data-test-subj="agentTracesEmbeddablePartial">
          <PartialResultIcon warnings={searchProps.agentWarnings} />
        </EuiFlexItem>
      )}
      <EuiFlexItem style={{ minHeight: 0 }} data-test-subj="osdAgentTracesContainer">
        {getEmbeddableContent()}
      </EuiFlexItem>
    </EuiFlexGroup>
  );
};
