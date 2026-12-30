/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { i18n } from '@osd/i18n';
import { EuiTabs, EuiTab, EuiBadge } from '@elastic/eui';
import {
  PartialResultIcon,
  hasPartialResult,
} from '../../../../../../components/data_table/query_warnings_callout';
import { QueryWarning } from '../../../../../utils/state_management/slices';
import { TraceDetailTab } from '../../constants/trace_detail_tabs';

export interface TraceDetailTabsProps {
  activeTab: string;
  setActiveTab: (tabId: string) => void;
  transformedHits: any[];
  logDatasets?: any[];
  logCount: number;
  isLogsLoading?: boolean;
  /** Partial-result warnings of the queries behind the Related logs tab. */
  logWarnings?: QueryWarning[];
}

export const TraceDetailTabs: React.FC<TraceDetailTabsProps> = ({
  activeTab,
  setActiveTab,
  transformedHits,
  logDatasets = [],
  logCount = 0,
  isLogsLoading = false,
  logWarnings = [],
}) => {
  const tabs = [
    {
      id: TraceDetailTab.TIMELINE,
      name: i18n.translate('explore.traceView.tab.timeline', {
        defaultMessage: 'Timeline',
      }),
    },
    {
      id: TraceDetailTab.SPAN_LIST,
      name: (
        <>
          {transformedHits.length > 0 && (
            <>
              <EuiBadge color="default">{transformedHits.length}</EuiBadge>{' '}
            </>
          )}
          {i18n.translate('explore.traceView.tab.spanList', {
            defaultMessage: 'Span list',
          })}
        </>
      ),
    },
    {
      id: TraceDetailTab.SERVICE_MAP,
      name: i18n.translate('explore.traceView.tab.traceMap', {
        defaultMessage: 'Trace map',
      }),
    },
  ];

  tabs.push({
    id: TraceDetailTab.LOGS,
    name: (
      <>
        {!isLogsLoading && (
          <>
            <EuiBadge color="default">{logCount}</EuiBadge>{' '}
          </>
        )}
        {i18n.translate('explore.traceView.tab.logs', {
          defaultMessage: 'Related logs',
        })}
        {hasPartialResult(logWarnings) && (
          <span className="exploreTraceView__tabWarning">
            <PartialResultIcon warnings={logWarnings} />
          </span>
        )}
      </>
    ),
  });

  return (
    <EuiTabs display="condensed">
      {tabs.map((tab) => (
        <EuiTab key={tab.id} isSelected={activeTab === tab.id} onClick={() => setActiveTab(tab.id)}>
          {tab.name}
        </EuiTab>
      ))}
    </EuiTabs>
  );
};
