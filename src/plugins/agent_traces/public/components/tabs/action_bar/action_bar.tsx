/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */
import { memo, useMemo } from 'react';
import { useObservable } from 'react-use';
import { of } from 'rxjs';
import { DiscoverResultsActionBar } from './results_action_bar/results_action_bar';
import { AgentTracesServices } from '../../../types';
import { useOpenSearchDashboards } from '../../../../../opensearch_dashboards_react/public';
import { useSelector } from '../../../application/legacy/discover/application/utils/state_management';
import { selectSavedSearch } from '../../../application/utils/state_management/selectors';
import { useDatasetContext } from '../../../application/context';
import { AgentTracesFlavor } from '../../../../common';
import { useTabResults } from '../../../application/utils/hooks/use_tab_results';
import { useHistogramResults } from '../../../application/utils/hooks/use_histogram_results';

interface ActionBarProps {
  filteredRowsCount?: number;
}

/**
 * Logs tab component for displaying log entries
 * Uses legacy components from discover and handles all content states
 */
const ActionBarComponent = ({ filteredRowsCount }: ActionBarProps = {}) => {
  const { services } = useOpenSearchDashboards<AgentTracesServices>();
  const { dataset } = useDatasetContext();
  const { results } = useTabResults();
  const { results: histogramResults } = useHistogramResults();
  const { core, inspector, inspectorAdapters, slotRegistry } = services;
  const savedSearch = useSelector(selectSavedSearch);

  const sortedSlotItems$ = useMemo(() => {
    return slotRegistry?.getSortedItems$('resultsActionBar') ?? of([]);
  }, [slotRegistry]);
  const slotItems = useObservable(sortedSlotItems$, []);

  const openInspector = () => {
    if (inspector) {
      inspector.open(inspectorAdapters, {
        title: savedSearch,
      });
    }
  };

  const rows = results?.hits?.hits || [];
  const totalHits = histogramResults?.hits.total;
  const elapsedMs = results?.elapsedMs;
  // The total next to the count comes from the histogram query, so its warnings count too.
  const warnings = useMemo(
    () => [...(results?.warnings ?? []), ...(histogramResults?.warnings ?? [])],
    [results?.warnings, histogramResults?.warnings]
  );

  return (
    <DiscoverResultsActionBar
      hits={totalHits}
      showResetButton={!!savedSearch}
      resetQuery={() => {
        core.application.navigateToApp('agentTraces', {
          path: `${AgentTracesFlavor.Traces}#/view/${savedSearch}`,
        });
      }}
      rows={rows}
      elapsedMs={elapsedMs}
      warnings={warnings}
      dataset={dataset}
      inspectionHanlder={openInspector}
      extraActions={slotItems}
      rowsCountOverride={filteredRowsCount}
    />
  );
};

export const ActionBar = memo<ActionBarProps>(ActionBarComponent);
