/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { ReactNode, useEffect, useCallback, useState } from 'react';
import { useObservable } from 'react-use';
import moment from 'moment';
import { i18n } from '@osd/i18n';
import {
  EuiFlexGroup,
  EuiResizableContainer,
  EuiTitle,
  EuiErrorBoundary,
  EuiIcon,
  EuiTabs,
  EuiTab,
  EuiPanel,
} from '@elastic/eui';
import { TimeRange } from 'src/plugins/data/common';
import { QueryExecutionStatus } from '../../utils/state_management/types';
import { VisEditorUninitialized } from './vis_editor_uninitialized';
import { VisEditorNoResults } from './vis_editor_no_results';
import { VisEditorLoadingState } from './vis_editor_loading_state';
import { useSearchContext } from '../../../components/query_panel/utils/use_search_context';
import { QueryPanel } from './visualization_editor_query_panel';
import { useQueryBuilderState } from '../hooks/use_query_builder_state';
import { ErrorCodeBlock } from '../../../components/tabs/error_guard/error_code_block';
import { EditorPanel } from './editor_panel';
import { useVisualizationBuilder } from '../hooks/use_visualization_builder';
import { useRunEditorQuery } from '../hooks/use_run_editor_query';
import { useOpenSearchDashboards } from '../../../../../opensearch_dashboards_react/public';
import { ExploreServices } from '../../../types';
import {
  getSourceTypeRegistry,
  OPENSEARCH_SOURCE_TYPE_ID,
} from '../../../services/source_type_registry';
import { DiscoverUninitialized } from '../../legacy/discover/application/components/uninitialized/uninitialized';
import { DiscoverNoResults } from '../../legacy/discover/application/components/no_results/no_results';
import { LoadingSpinner } from '../../legacy/discover/application/components/loading_spinner/loading_spinner';
import { QueryErrorPanel } from '../../../components/tabs/error_guard/query_error_panel';
import { SourceEmptyState } from '../../../components/source_empty_state/source_empty_state';
import { StaleSelectionCallout } from '../../../components/tabs/stale_selection_callout/stale_selection_callout';

import '../visualization_editor.scss';
import { useTransformationService, TransformPanel } from '../../../components/data_transformations';

type ActiveTab = 'QUERY_TAB' | 'TRANSFORM_TAB';

const errorDefaultTitle = i18n.translate('explore.errorPanel.defaultTitle', {
  defaultMessage: 'An error occurred while executing the query',
});
const detailsText = i18n.translate('explore.errorPanel.details', {
  defaultMessage: 'Details',
});
const typeText = i18n.translate('explore.errorPanel.type', {
  defaultMessage: 'Type',
});

const queryTabLabel = i18n.translate('explore.bottomPanel.queryTab', {
  defaultMessage: 'Query',
});
const transformTabLabel = i18n.translate('explore.bottomPanel.transformTab', {
  defaultMessage: 'Transform',
});

export const ResizableQueryPanelAndVisualization = () => {
  const { services } = useOpenSearchDashboards<ExploreServices>();
  const { queryBuilder, queryEditorState, queryState, datasetView } = useQueryBuilderState();
  const queryStatus = queryEditorState.queryStatus;
  const runEditorQuery = useRunEditorQuery();
  const [activeTab, setActiveTab] = useState<ActiveTab>(
    queryEditorState.activeBottomPanelTab ?? 'QUERY_TAB'
  );
  const { visualizationBuilderForEditor } = useVisualizationBuilder();

  const transformServices = useTransformationService(visualizationBuilderForEditor, {
    onPipelineChange: useCallback(() => {
      queryBuilder.updateQueryEditorState({ isQueryEditorDirty: true });
    }, [queryBuilder]),
  });

  useEffect(() => {
    queryBuilder.updateQueryEditorState({ activeBottomPanelTab: activeTab });
  }, [activeTab, queryBuilder]);

  // A registered source's dataset gets the query states of Explore's Logs and Metrics pages: the
  // "Start searching" prompt (with Update for an explicit-run dataset), no results, searching and
  // the error panel, any of which the source may replace with an empty state of its own. An
  // OpenSearch dataset keeps the editor's own.
  const sourceType = getSourceTypeRegistry().getForDataset(queryState.dataset);
  const showsExploreStates = sourceType.id !== OPENSEARCH_SOURCE_TYPE_ID;

  // As Explore's prompt: its Update runs what is typed in the editor, where an explicit-run
  // dataset's query is only staged; any other dataset reruns its query.
  const requiresExplicitRun = showsExploreStates && queryBuilder.requiresExplicitRun();
  // As Explore's tabs: results kept for the previous selection of an explicit-run dataset, until
  // the query runs on the new one, say so above the chart or the error.
  const showsStaleNotice = showsExploreStates && queryBuilder.isSelectionStale();
  const onRefresh = () => {
    queryBuilder.onQueryExecutionSubmit();
  };
  const onUninitializedRefresh = requiresExplicitRun
    ? () => {
        runEditorQuery();
      }
    : onRefresh;

  const renderExploreState = (): ReactNode => {
    if (queryStatus.status === QueryExecutionStatus.NO_RESULTS) {
      return (
        <DiscoverNoResults
          queryString={services?.data?.query?.queryString}
          query={queryState}
          savedQuery={services?.data?.query?.savedQueries}
          timeFieldName={datasetView?.dataView?.timeFieldName}
        />
      );
    }

    if (queryStatus.status === QueryExecutionStatus.UNINITIALIZED) {
      return (
        <DiscoverUninitialized
          onRefresh={onUninitializedRefresh}
          requiresExplicitRun={requiresExplicitRun}
        />
      );
    }

    if (queryStatus.status === QueryExecutionStatus.LOADING) {
      return <LoadingSpinner />;
    }

    if (queryStatus.status === QueryExecutionStatus.ERROR && queryStatus.error) {
      return <QueryErrorPanel error={queryStatus.error} />;
    }
    return null;
  };

  const renderSourceState = () => {
    const state = renderExploreState();
    if (!state) return null;
    return (
      <EuiErrorBoundary>
        <EditorPanel
          notice={
            showsStaleNotice && queryStatus.status === QueryExecutionStatus.ERROR ? (
              <StaleSelectionCallout />
            ) : undefined
          }
        >
          <SourceEmptyState
            location="visualizationEditor"
            dataset={queryState.dataset}
            data={services?.data}
            flavor={getSourceTypeRegistry().getVisualizationFlavor(sourceType)}
            // A source's replacement for the "Start searching" prompt gets the prompt's own Update.
            onRefresh={
              queryStatus.status === QueryExecutionStatus.UNINITIALIZED
                ? onUninitializedRefresh
                : onRefresh
            }
          >
            {state}
          </SourceEmptyState>
        </EditorPanel>
      </EuiErrorBoundary>
    );
  };

  const renderVis = () => {
    const sourceState = showsExploreStates ? renderSourceState() : null;
    if (sourceState) return sourceState;

    if (queryStatus.status === QueryExecutionStatus.NO_RESULTS) {
      return (
        <EditorPanel>
          <VisEditorNoResults />
        </EditorPanel>
      );
    }

    if (queryStatus.status === QueryExecutionStatus.UNINITIALIZED) {
      return (
        <EditorPanel>
          <VisEditorUninitialized />
        </EditorPanel>
      );
    }

    if (queryStatus.status === QueryExecutionStatus.LOADING) {
      return (
        <EditorPanel>
          <VisEditorLoadingState />
        </EditorPanel>
      );
    }

    if (queryStatus.status === QueryExecutionStatus.ERROR) {
      const error = queryStatus.error;
      return (
        <EuiErrorBoundary>
          <EditorPanel>
            <EuiFlexGroup direction="column" alignItems="center" className="exploreErrorGuard">
              <EuiIcon type="alert" size="xl" color="red" />
              <EuiTitle size="l">
                <h1>{error?.message.reason || errorDefaultTitle}</h1>
              </EuiTitle>
              <div className="exploreErrorGuard__errorsSection">
                {error?.message.details ? (
                  <ErrorCodeBlock title={detailsText} text={error.message.details} />
                ) : null}
                {error?.message.type ? (
                  <ErrorCodeBlock title={typeText} text={error?.message.type} />
                ) : null}
              </div>
            </EuiFlexGroup>
          </EditorPanel>
        </EuiErrorBoundary>
      );
    }
    return <VisualizationContainer isStale={showsStaleNotice} />;
  };
  return (
    <EuiResizableContainer direction="vertical">
      {(EuiResizablePanel, EuiResizableButton) => {
        return (
          <>
            <EuiResizablePanel initialSize={70} minSize="0%" paddingSize="none">
              {renderVis()}
            </EuiResizablePanel>

            <EuiResizableButton />

            <EuiResizablePanel initialSize={30} minSize="20%" paddingSize="none" hasBorder={false}>
              <EuiPanel
                paddingSize="none"
                className="multiTabsPanel"
                style={{
                  height: '100%',
                  display: 'flex',
                  flexDirection: 'column',
                }}
              >
                <EuiTabs size="s">
                  <EuiTab
                    isSelected={activeTab === 'QUERY_TAB'}
                    onClick={() => setActiveTab('QUERY_TAB')}
                    data-test-subj="queryPanelTab"
                  >
                    {queryTabLabel}
                  </EuiTab>
                  <EuiTab
                    isSelected={activeTab === 'TRANSFORM_TAB'}
                    onClick={() => setActiveTab('TRANSFORM_TAB')}
                    data-test-subj="transformPanelTab"
                  >
                    {transformTabLabel}
                  </EuiTab>
                </EuiTabs>

                {activeTab === 'QUERY_TAB' ? (
                  <QueryPanel queryEditorState$={queryBuilder.queryEditorState$} />
                ) : (
                  <EuiPanel hasBorder={false} hasShadow={false} paddingSize="s">
                    <TransformPanel transformationService={transformServices} />
                  </EuiPanel>
                )}
              </EuiPanel>
            </EuiResizablePanel>
          </>
        );
      }}
    </EuiResizableContainer>
  );
};

export const VisualizationContainer = React.memo(({ isStale }: { isStale?: boolean }) => {
  const searchContext = useSearchContext();

  const { visualizationBuilderForEditor: visualizationBuilder } = useVisualizationBuilder();
  const { queryBuilder } = useQueryBuilderState();

  const resultState = useObservable(queryBuilder.resultState$, undefined);

  useEffect(() => {
    if (!resultState) return;
    const rows = resultState.hits?.hits || [];
    const fieldSchema = resultState.fieldSchema || [];
    // meta data seriesDisplayNames stores the map between originSeries and displayName
    const seriesDisplayNames = resultState.frameMeta?.seriesDisplayNames as Record<string, string>;
    visualizationBuilder.handleData(rows, fieldSchema, seriesDisplayNames);
  }, [visualizationBuilder, resultState]);

  const onSelectTimeRange = useCallback(
    (timeRange?: TimeRange) => {
      if (timeRange) {
        queryBuilder.updateQueryEditorState({
          dateRange: {
            from: moment(timeRange.from).toISOString(),
            to: moment(timeRange.to).toISOString(),
          },
        });

        queryBuilder.clearResultState();
        queryBuilder.updateQueryEditorState({
          queryStatus: {
            status: QueryExecutionStatus.UNINITIALIZED,
            elapsedMs: undefined,
            startTime: undefined,
            error: undefined,
          },
        });
        queryBuilder.executeQuery();
      }
    },
    [queryBuilder]
  );

  return (
    <EditorPanel notice={isStale ? <StaleSelectionCallout /> : undefined}>
      {visualizationBuilder.renderVisualization({
        timeRange: searchContext?.timeRange,
        onSelectTimeRange,
      })}
    </EditorPanel>
  );
});
