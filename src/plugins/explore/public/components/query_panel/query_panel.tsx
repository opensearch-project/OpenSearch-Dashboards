/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { useSelector } from 'react-redux';
import { EuiPanel, EuiProgress } from '@elastic/eui';
import { ExploreQueryPanelEditor } from './query_panel_editor';
import { QueryPanelWidgets } from './query_panel_widgets';
import {
  selectIsLoading,
  selectPromptToQueryIsLoading,
} from '../../application/utils/state_management/selectors';
import { QueryPanelGeneratedQuery } from './query_panel_generated_query';
import { usePPLExecuteQueryAction } from './actions/ppl_execute_query_action';
import { usePPLLintFixAction } from './actions/ppl_lint_fix_action';
import { useSetEditorTextWithQuery } from '../../application/hooks';
import { usePageStreamingStatus } from '../streaming/use_streaming_status';
import { StreamingAnnouncer, StreamingProgressBar } from '../streaming/streaming_progress';
import './query_panel.scss';

interface QueryPanelProps {
  analyzeIsOpen?: boolean;
  onToggleAnalyze?: () => void;
  hasAnalyzeResult?: boolean;
}

const QueryPanel = ({ analyzeIsOpen, onToggleAnalyze, hasAnalyzeResult }: QueryPanelProps) => {
  const queryIsLoading = useSelector(selectIsLoading);
  const promptToQueryIsLoading = useSelector(selectPromptToQueryIsLoading);
  const isLoading = queryIsLoading || promptToQueryIsLoading;
  const { streaming, isPolling: isStreaming } = usePageStreamingStatus();

  // Hook for updating editor text with query
  const setEditorTextWithQuery = useSetEditorTextWithQuery();

  // Register the PPL execute query action for assistant integration
  usePPLExecuteQueryAction(setEditorTextWithQuery);
  usePPLLintFixAction(setEditorTextWithQuery);

  return (
    <EuiPanel paddingSize="s" borderRadius="none" className="exploreQueryPanel">
      {/* The resizable container measures this row to size the panel, so a toolbar that wraps
          to more rows grows the panel instead of shrinking the editor. */}
      <div className="exploreQueryPanel__widgetsRow">
        <QueryPanelWidgets
          analyzeIsOpen={analyzeIsOpen}
          onToggleAnalyze={onToggleAnalyze}
          hasAnalyzeResult={hasAnalyzeResult}
        />
      </div>
      <div className="exploreQueryPanel__editorsWrapper">
        <ExploreQueryPanelEditor />
        <QueryPanelGeneratedQuery />
      </div>
      {isStreaming ? (
        <StreamingProgressBar streaming={streaming} />
      ) : (
        isLoading && (
          <EuiProgress
            size="xs"
            color="accent"
            position="absolute"
            data-test-subj="exploreQueryPanelIsLoading"
          />
        )
      )}
      <StreamingAnnouncer streaming={streaming} />
    </EuiPanel>
  );
};

export { QueryPanel };
