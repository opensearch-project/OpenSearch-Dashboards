/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo } from 'react';
import { EuiFlexGroup, EuiFlexItem, EuiLoadingChart } from '@elastic/eui';
import { VisualizationNoResults, VisualizationRequestError } from '../../../visualizations/public';
import {
  getDocViewsRegistry,
  getServices,
  IndexPattern,
} from '../application/legacy/discover/opensearch_dashboards_services';
import { DataTable } from '../components/data_table/data_table';
import { TableVis } from '../components/visualizations/table/table_vis';
import { TableChartStyle } from '../components/visualizations/table/table_vis_config';
import { CommonVisualizationRender } from '../components/visualizations/visualization_render';
import { processDisplayedColumns } from '../helpers/use_displayed_columns';
import { getLegacyDisplayedColumns } from '../helpers/data_table_helper';
import { UI_SETTINGS } from '../../../data/common';
import {
  ExploreEmbeddableContent,
  ExploreEmbeddableViewProps,
  hasResults,
} from './explore_embeddable_state';

type LogsContent = Extract<ExploreEmbeddableContent, { kind: 'logs' }>;

/** How many rows carry each field, as Discover counts them for its fields list. */
const getFieldCounts = (rows: LogsContent['rows'], indexPattern: IndexPattern) => {
  const fieldCounts: Record<string, number> = {};
  for (const row of rows) {
    const flattened =
      typeof indexPattern.flattenHit === 'function'
        ? indexPattern.flattenHit(row)
        : (row?._source ?? {});
    for (const fieldName of Object.keys(flattened)) {
      fieldCounts[fieldName] = (fieldCounts[fieldName] || 0) + 1;
    }
  }
  return fieldCounts;
};

type ExploreEmbeddableDataTableProps = Pick<
  ExploreEmbeddableViewProps,
  | 'selectedColumns'
  | 'hideTimeColumn'
  | 'requiresExplicitRun'
  | 'onAddColumn'
  | 'onRemoveColumn'
  | 'onFilter'
> & {
  content: LogsContent;
};

const ExploreEmbeddableDataTable = ({
  content,
  selectedColumns,
  hideTimeColumn,
  requiresExplicitRun,
  onAddColumn,
  onRemoveColumn,
  onFilter,
}: ExploreEmbeddableDataTableProps) => {
  const { uiSettings } = getServices();
  const docViewsRegistry = useMemo(() => getDocViewsRegistry(), []);
  // For a dataset that needs an explicit Run, process the saved columns the way Discover's table
  // does: drop columns that neither the dataset nor the returned rows have, falling back to
  // _source, so a panel never shows only "-". Other sources show the saved columns as before.
  const { dataset, rows } = content;
  const displayedColumns = useMemo(() => {
    if (!selectedColumns) {
      return [];
    }
    if (!requiresExplicitRun) {
      // As Discover's legacy table: no column left shows the document (_source), and the
      // shortDots:enable and doc_table:hideTimeColumn settings apply.
      return getLegacyDisplayedColumns(
        selectedColumns.length ? selectedColumns : ['_source'],
        dataset,
        !!uiSettings.get(UI_SETTINGS.SHORT_DOTS_ENABLE),
        hideTimeColumn
      );
    }
    return processDisplayedColumns(
      selectedColumns,
      dataset,
      uiSettings,
      rows.length ? { fieldCounts: getFieldCounts(rows, dataset) } : undefined
    );
  }, [selectedColumns, dataset, rows, requiresExplicitRun, hideTimeColumn, uiSettings]);

  return (
    <DataTable
      columns={displayedColumns}
      rows={content.rows}
      dataset={content.dataset}
      hits={content.hits}
      sampleSize={content.sampleSize}
      isShortDots={false}
      showPagination={true}
      docViewsRegistry={docViewsRegistry}
      onRemoveColumn={onRemoveColumn}
      onAddColumn={onAddColumn}
      onFilter={onFilter}
    />
  );
};

const renderContent = (
  content: ExploreEmbeddableContent,
  {
    onAddColumn,
    onRemoveColumn,
    onFilter,
    selectedColumns,
    hideTimeColumn,
    requiresExplicitRun,
    variables,
    onSelectTimeRange,
    crosshairGroup,
  }: ExploreEmbeddableViewProps
) => {
  if (!hasResults(content)) {
    return <VisualizationNoResults />;
  }

  switch (content.kind) {
    case 'logs':
      return (
        <ExploreEmbeddableDataTable
          content={content}
          selectedColumns={selectedColumns}
          hideTimeColumn={hideTimeColumn}
          requiresExplicitRun={requiresExplicitRun}
          onAddColumn={onAddColumn}
          onRemoveColumn={onRemoveColumn}
          onFilter={onFilter}
        />
      );
    case 'table':
      return (
        <TableVis
          columns={content.columns}
          rows={content.rows}
          styleOptions={content.config.styles as TableChartStyle}
          variables={variables}
          disableActions={true}
        />
      );
    case 'chart':
      return (
        <CommonVisualizationRender
          query={content.query}
          visualizationData={content.data}
          visConfig={content.config}
          showRawTable={false}
          timeRange={content.timeRange}
          onSelectTimeRange={onSelectTimeRange}
          crosshairGroup={crosshairGroup}
        />
      );
  }
};

const ExploreEmbeddableView = (props: ExploreEmbeddableViewProps) => {
  const { state } = props;

  let content: React.ReactNode = null;
  if (state.status === 'loading') {
    content = (
      <EuiFlexGroup
        justifyContent="center"
        alignItems="center"
        responsive={false}
        data-test-subj="exploreEmbeddableLoading"
      >
        <EuiFlexItem grow={false}>
          <EuiLoadingChart size="xl" />
        </EuiFlexItem>
      </EuiFlexGroup>
    );
  } else if (state.status === 'error') {
    content = (
      <VisualizationRequestError
        error={state.error.message || state.error.name || 'An error occurred'}
      />
    );
  } else {
    content = renderContent(state.content, props);
  }

  return (
    <EuiFlexGroup
      gutterSize="xs"
      direction="column"
      responsive={false}
      data-test-subj="embeddedSavedExplore"
      style={{ overflowX: 'auto' }}
    >
      <EuiFlexItem style={{ minHeight: 0 }} data-test-subj="osdExploreContainer">
        {content}
      </EuiFlexItem>
    </EuiFlexGroup>
  );
};

export const ExploreEmbeddableComponent = React.memo(ExploreEmbeddableView);
