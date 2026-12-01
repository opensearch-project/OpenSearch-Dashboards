/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useCallback, useState } from 'react';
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

import '../visualization_editor.scss';
import { useTransformationService, TransformPanel } from '../../../components/data_transformations';
import { useDatasetFeatureSupport } from '../../utils/hooks/use_dataset_feature_support';
import { UnsupportedFeatureTooltip } from '../../../components/unsupported_feature/unsupported_feature_tooltip';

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
  const { queryBuilder, queryEditorState, queryState } = useQueryBuilderState();
  const queryStatus = queryEditorState.queryStatus;
  const [activeTab, setActiveTab] = useState<ActiveTab>(
    queryEditorState.activeBottomPanelTab ?? 'QUERY_TAB'
  );
  // Only editing is blocked: a saved pipeline still applies to the visualization.
  const transformations = useDatasetFeatureSupport(
    queryState?.dataset,
    'visualization.transformations'
  );
  const showTransformTab = transformations.supported && activeTab === 'TRANSFORM_TAB';
  const { visualizationBuilderForEditor } = useVisualizationBuilder();

  const transformServices = useTransformationService(visualizationBuilderForEditor, {
    onPipelineChange: useCallback(() => {
      queryBuilder.updateQueryEditorState({ isQueryEditorDirty: true });
    }, [queryBuilder]),
  });

  useEffect(() => {
    // A dataset that doesn't support Transformations opens on the Query tab.
    if (!transformations.supported && activeTab === 'TRANSFORM_TAB') {
      setActiveTab('QUERY_TAB');
      return;
    }
    queryBuilder.updateQueryEditorState({ activeBottomPanelTab: activeTab });
  }, [activeTab, queryBuilder, transformations.supported]);

  const renderVis = () => {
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
    return <VisualizationContainer />;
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
                    isSelected={!showTransformTab}
                    onClick={() => setActiveTab('QUERY_TAB')}
                    data-test-subj="queryPanelTab"
                  >
                    {queryTabLabel}
                  </EuiTab>
                  {transformations.supported ? (
                    <EuiTab
                      isSelected={showTransformTab}
                      onClick={() => setActiveTab('TRANSFORM_TAB')}
                      data-test-subj="transformPanelTab"
                    >
                      {transformTabLabel}
                    </EuiTab>
                  ) : (
                    <UnsupportedFeatureTooltip reason={transformations.reason}>
                      <EuiTab data-test-subj="transformPanelTab">{transformTabLabel}</EuiTab>
                    </UnsupportedFeatureTooltip>
                  )}
                </EuiTabs>

                {showTransformTab ? (
                  <EuiPanel hasBorder={false} hasShadow={false} paddingSize="s">
                    <TransformPanel transformationService={transformServices} />
                  </EuiPanel>
                ) : (
                  <QueryPanel queryEditorState$={queryBuilder.queryEditorState$} />
                )}
              </EuiPanel>
            </EuiResizablePanel>
          </>
        );
      }}
    </EuiResizableContainer>
  );
};

export const VisualizationContainer = React.memo(() => {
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
    <EditorPanel>
      {visualizationBuilder.renderVisualization({
        timeRange: searchContext?.timeRange,
        onSelectTimeRange,
      })}
    </EditorPanel>
  );
});
