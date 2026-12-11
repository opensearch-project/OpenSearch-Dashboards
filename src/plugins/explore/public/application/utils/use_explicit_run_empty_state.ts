/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { useDispatch, useSelector } from 'react-redux';
import { useOpenSearchDashboards } from '../../../../opensearch_dashboards_react/public';
import { ExploreServices } from '../../types';
import { RootState } from './state_management/store';
import { useEditorRef } from '../hooks';
import { datasetRequiresExplicitRun } from './requires_explicit_run';
import { runEditorQuery } from './run_editor_query';
import { getSourceTypeRegistry } from '../../services/source_type_registry';

export interface ExplicitRunEmptyState {
  /** The dataset's type requires an explicit Run, so the empty state asks for Update. */
  requiresExplicitRun: boolean;
  /**
   * For such a dataset, the text its source type supplies (`explicitRunEmptyStateText`);
   * undefined for the default text.
   */
  explicitRunText?: string;
  /** The empty state's button: the editor's text for such a dataset, else `onDefaultRefresh`. */
  onRefresh: () => void;
}

/**
 * The "Start searching" empty state's copy and button, for every caller that renders it. A
 * dataset type that requires an explicit Run (DatasetTypeConfig meta.requiresExplicitRun) only
 * stages its query in the editor, so the button runs the editor's text as TopNav's Update does.
 * This follows the dataset, on every flavor, like the rest of the explicit-run rule. Any other
 * dataset keeps the caller's own refresh.
 */
export const useExplicitRunEmptyState = (onDefaultRefresh: () => void): ExplicitRunEmptyState => {
  const dispatch = useDispatch();
  const { services } = useOpenSearchDashboards<ExploreServices>();
  const editorRef = useEditorRef();
  const dataset = useSelector((state: RootState) => state.query?.dataset);
  const requiresExplicitRun = datasetRequiresExplicitRun(
    services?.data?.query?.queryString,
    dataset
  );
  const explicitRunText = requiresExplicitRun
    ? getSourceTypeRegistry().getForDataset(dataset).explicitRunEmptyStateText
    : undefined;
  const onRefresh = () => {
    if (!services || !requiresExplicitRun) {
      onDefaultRefresh();
      return;
    }
    runEditorQuery(dispatch, services, editorRef, { foldBuilder: true });
  };
  return { requiresExplicitRun, explicitRunText, onRefresh };
};
