/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import './_histogram.scss';

import React, { useCallback, useMemo, useState } from 'react';
import moment from 'moment';
import dateMath from '@elastic/datemath';
import { EuiButtonIcon, EuiFlexGroup, EuiFlexItem, EuiToolTip } from '@elastic/eui';
import { i18n } from '@osd/i18n';
import { IUiSettingsClient } from 'opensearch-dashboards/public';
import { useDispatch, useSelector } from 'react-redux';
import { euiThemeVars } from '@osd/ui-shared-deps/theme';
import { DataPublicPluginStart, search } from '../../../../data/public';
import { TimechartHeader, TimechartHeaderBucketInterval } from './timechart_header';
import { DiscoverHistogram } from './histogram/histogram';
import { ExploreServices } from '../../types';
import { Chart } from './utils';
import {
  setInterval,
  clearResults,
  clearResultsByKey,
  clearQueryStatusMap,
  clearQueryStatusMapByKey,
  setShowHistogram,
  setDateRange,
} from '../../application/utils/state_management/slices';
import { RootState } from '../../application/utils/state_management/store';
import { supersedeStreamingQuery } from '../../application/utils/streaming/streaming_abort_registry';
import {
  executeQueries,
  executeHistogramQuery,
  prepareHistogramCacheKey,
  defaultPrepareQueryString,
} from '../../application/utils/state_management/actions/query_actions';
import { ResultsSummary } from '../results_summary/results_summary';
import { PartialResultIcon } from '../data_table/query_warnings_callout';
import { QueryWarning } from '../../application/utils/state_management/slices';
import { selectSummaryAgentIsAvailable } from '../../application/utils/state_management/selectors';
import { usePersistedChartState } from './utils/use_persist_chart_state';
import { getUsageCollector } from '../../services/usage_collector';
import { useMetrics } from '../results_summary/use_metrics';
import { ToggleButtonGroup } from './timechart_header/toggle_button_group';
import { ActionButtons } from '../results_summary/action_buttons';

interface ExploreLogsChartProps {
  bucketInterval?: TimechartHeaderBucketInterval;
  chartData?: Chart;
  config: IUiSettingsClient;
  data: DataPublicPluginStart;
  services: ExploreServices;
  showHistogram: boolean;
  warnings?: QueryWarning[];
}

export const ExploreLogsChart = ({
  bucketInterval,
  chartData,
  config,
  data,
  services,
  showHistogram,
  warnings,
}: ExploreLogsChartProps) => {
  const { from, to } = data.query.timefilter.timefilter.getTime();
  const timeRange = useMemo(() => {
    return {
      from: dateMath.parse(from)?.format('YYYY-MM-DDTHH:mm:ss.SSSZ') || '',
      to: dateMath.parse(to, { roundUp: true })?.format('YYYY-MM-DDTHH:mm:ss.SSSZ') || '',
    };
  }, [from, to]);
  const { interval } = useSelector((state: RootState) => state.legacy);
  const query = useSelector((state: RootState) => state.query);
  const breakdownField = useSelector((state: RootState) => state.queryEditor.breakdownField);
  const dispatch = useDispatch();
  const histogramCacheKey = prepareHistogramCacheKey(query, !!breakdownField);
  const onChangeInterval = (newInterval: string) => {
    // Otherwise a streamed histogram for the old setting keeps writing into the chart.
    const streamedHistogramKey = prepareHistogramCacheKey(query);
    if (supersedeStreamingQuery(streamedHistogramKey)) {
      dispatch(clearQueryStatusMapByKey(streamedHistogramKey));
    }
    dispatch(setInterval(newInterval));
    dispatch(clearResultsByKey(histogramCacheKey));
    dispatch(clearQueryStatusMapByKey(histogramCacheKey));
    dispatch(
      // @ts-expect-error TS2345 TODO(ts-error): fixme
      executeHistogramQuery({
        services,
        cacheKey: histogramCacheKey,
        interval: newInterval,
        queryString: defaultPrepareQueryString(query),
      })
    );
  };
  const timefilterUpdateHandler = useCallback(
    (ranges: { from: number; to: number }) => {
      dispatch(
        setDateRange({
          from: moment(ranges.from).toISOString(),
          to: moment(ranges.to).toISOString(),
        })
      );
      dispatch(clearResults());
      dispatch(clearQueryStatusMap());
      // @ts-expect-error TS2345 TODO(ts-error): fixme
      dispatch(executeQueries({ services }));
    },
    [dispatch, services]
  );

  const [summary, setSummary] = useState('');
  const { toggleIdSelected: savedToggleId, updateToggleId } = usePersistedChartState('histogram');

  const assistantEnabled = services.core.application.capabilities?.assistant?.enabled;
  const isSummaryAgentAvailable = useSelector(selectSummaryAgentIsAvailable);
  const isSummaryAvailable = isSummaryAgentAvailable && Boolean(assistantEnabled);

  // The summary check runs in the background, so it may not have passed yet. Show the histogram
  // meanwhile, but keep the saved choice so the summary comes back once it is available.
  const toggleIdSelected = isSummaryAvailable ? savedToggleId : 'histogram';

  const usageCollection = getUsageCollector();
  const { reportMetric, reportCountMetric } = useMetrics(usageCollection);

  const buttonGroup = (
    <>
      <ActionButtons
        toggleIdSelected={toggleIdSelected}
        summary={summary}
        reportMetric={reportMetric}
      />

      <ToggleButtonGroup
        toggleIdSelected={toggleIdSelected}
        onToggleChange={updateToggleId}
        isSummaryAvailable={isSummaryAvailable || false}
      />
    </>
  );

  const timeChartHeader = (
    <div className="exploreChart__TimechartHeader" data-test-subj="dscChartTimechartHeader">
      <TimechartHeader
        title={i18n.translate('explore.discover.timechartHeader.logCount', {
          defaultMessage: 'Log count',
        })}
        titleAppend={<PartialResultIcon warnings={warnings} />}
        bucketInterval={bucketInterval}
        dateFormat={config.get('dateFormat')}
        timeRange={timeRange}
        options={search.aggs.intervalOptions}
        onChangeInterval={onChangeInterval}
        stateInterval={interval || ''}
        toggleIdSelected={toggleIdSelected}
        additionalControl={buttonGroup}
        services={services}
      />
    </div>
  );

  const toggleLabel = i18n.translate('explore.discover.histogram.collapse', {
    defaultMessage: 'Toggle histogram',
  });

  const toggle = (
    <EuiToolTip content={toggleLabel}>
      <EuiButtonIcon
        aria-expanded={showHistogram}
        aria-label={toggleLabel}
        data-test-subj="histogramCollapseBtn"
        onClick={() => dispatch(setShowHistogram(!showHistogram))}
        iconType={showHistogram ? 'arrowDown' : 'arrowRight'}
        iconSize="m"
        color="text"
      />
    </EuiToolTip>
  );

  const queryEnhancedHistogramHeader = (
    <EuiFlexGroup
      direction="row"
      gutterSize="m"
      className="exploreChart__chartheader"
      data-test-subj="dscChartChartheader"
    >
      <EuiFlexItem grow={false}>{toggle}</EuiFlexItem>
      <EuiFlexItem grow={true} style={{ justifyContent: 'flex-start' }}>
        {timeChartHeader}
      </EuiFlexItem>
    </EuiFlexGroup>
  );

  const displayHistogram = chartData && showHistogram && toggleIdSelected === 'histogram';

  const displayResultsSummary =
    chartData && showHistogram && isSummaryAvailable && toggleIdSelected === 'summary';

  return (
    <EuiFlexGroup
      direction="column"
      gutterSize="none"
      className="exploreChart__wrapper exploreChart__wrapper--enhancement"
      data-test-subj="dscChartWrapper"
    >
      {queryEnhancedHistogramHeader}
      {displayHistogram && (
        <EuiFlexItem grow={false}>
          <section
            aria-label={i18n.translate('explore.discover.histogramOfFoundDocumentsAriaLabel', {
              defaultMessage: 'Histogram of found documents',
            })}
            className="exploreTimechart"
            data-test-subj="dscTimechart"
          >
            <div className="exploreHistogram" data-test-subj="discoverChart">
              <DiscoverHistogram
                chartData={chartData}
                chartType={'HistogramBar'}
                timefilterUpdateHandler={timefilterUpdateHandler}
                services={services}
                customChartsTheme={{
                  colors: {
                    vizColors: [euiThemeVars.euiColorVis0],
                  },
                  axes: {
                    gridLine: {
                      horizontal: { visible: false },
                      vertical: { visible: false },
                    },
                  },
                }}
                useSmartDateFormat
              />
            </div>
          </section>
        </EuiFlexItem>
      )}
      {displayResultsSummary && (
        <ResultsSummary
          summary={summary}
          setSummary={setSummary}
          reportCountMetric={reportCountMetric}
        />
      )}
    </EuiFlexGroup>
  );
};
