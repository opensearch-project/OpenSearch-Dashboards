/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { act, render, screen } from '@testing-library/react';
import { BehaviorSubject } from 'rxjs';
import dateMath from '@elastic/datemath';
import { VisualizationRender, CommonVisualizationRender } from './visualization_render';
import { VisData } from './visualization_builder.types';
import { VisFieldType, Positions, RenderChartConfig } from './types';
import { defaultBarChartStyles } from './bar/bar_vis_config';
import { defaultTableChartStyles } from './table/table_vis_config';
import { defaultMetricChartStyles } from './metric/metric_vis_config';
import { defaultLineChartStyles } from './line/line_vis_config';
import { ChartType } from './utils/use_visualization_types';

const mockRender = jest.fn(() => <div data-test-subj="echartsRender">Echarts Render</div>);
const mockFindRuleByAxesMapping = jest.fn();
const mockSplitContainer = jest.fn(({ groups, renderChart }) => (
  <div data-test-subj="splitContainer">
    {groups.map((group: { original: string; displayName: string }) => (
      <div key={group.original}>{renderChart(group.original)}</div>
    ))}
  </div>
));

jest.mock('./visualization_registry', () => ({
  visualizationRegistry: {
    findRuleByAxesMapping: (...args: any[]) => mockFindRuleByAxesMapping(...args),
  },
}));

jest.mock('./table/table_vis', () => ({
  TableVis: jest.fn(() => <div data-test-subj="tableVisualization">Table Visualization</div>),
}));

jest.mock('./visualization_empty_state', () => ({
  VisualizationEmptyState: jest.fn(() => (
    <div data-test-subj="visualizationEmptyState">Empty State</div>
  )),
}));

jest.mock('./custom_legend', () => ({
  CustomLegend: jest.fn(() => <div data-test-subj="customLegend">Custom Legend</div>),
}));

jest.mock('./split_container', () => ({
  SplitContainer: (props: any) => mockSplitContainer(props),
}));

jest.mock('../../services/services', () => ({
  getServices: jest.fn(() => ({
    data: {
      query: {
        timefilter: {
          timefilter: {
            getTime: jest.fn(() => ({
              from: 'now-15m',
              to: 'now',
            })),
          },
        },
      },
    },
  })),
}));

describe('VisualizationRender', () => {
  const mockVisData: VisData = {
    transformedData: [
      { field1: 'value1', count: 10 },
      { field1: 'value2', count: 20 },
    ],
    numericalColumns: [
      {
        id: 1,
        name: 'count',
        schema: VisFieldType.Numerical,
        column: 'count',
      },
    ],
    categoricalColumns: [
      {
        id: 2,
        name: 'field1',
        schema: VisFieldType.Categorical,
        column: 'field1',
      },
    ],
    dateColumns: [],
    unknownColumns: [],
  };

  const mockSplitVisData: VisData = {
    transformedData: [
      { field1: 'A', split: 'one', count: 10 },
      { field1: 'C', split: 'one', count: 20 },
      { field1: 'B', split: 'two', count: 30 },
      { field1: 'C', split: 'two', count: 40 },
    ],
    numericalColumns: [
      {
        id: 1,
        name: 'count',
        schema: VisFieldType.Numerical,
        column: 'count',
      },
    ],
    categoricalColumns: [
      {
        id: 2,
        name: 'field1',
        schema: VisFieldType.Categorical,
        column: 'field1',
      },
      {
        id: 3,
        name: 'split',
        schema: VisFieldType.Categorical,
        column: 'split',
      },
    ],
    dateColumns: [],
    unknownColumns: [],
  };

  const mockTableConfig: RenderChartConfig = {
    type: 'table',
    styles: {
      ...defaultTableChartStyles,
      pageSize: 10,
    },
    axesMapping: {},
  };

  const mockChartConfig: RenderChartConfig = {
    type: 'bar',
    styles: {
      ...defaultBarChartStyles,
      legendPosition: Positions.RIGHT,
    },
    axesMapping: {
      x: 'field1',
      y: 'count',
    },
  };

  beforeEach(() => {
    jest.clearAllMocks();
    mockRender.mockReturnValue(<div data-test-subj="echartsRender">Echarts Render</div>);
    mockFindRuleByAxesMapping.mockReturnValue({ render: mockRender });
  });

  it('returns null when no visualization data is provided', () => {
    const data$ = new BehaviorSubject<VisData | undefined>(undefined);
    const visConfig$ = new BehaviorSubject<RenderChartConfig | undefined>(mockTableConfig);
    const showRawTable$ = new BehaviorSubject<boolean>(false);

    const { container } = render(
      <VisualizationRender data$={data$} config$={visConfig$} showRawTable$={showRawTable$} />
    );

    expect(container.firstChild).toBeNull();
  });

  it('renders table visualization when config type is table', () => {
    const data$ = new BehaviorSubject<VisData | undefined>(mockVisData);
    const visConfig$ = new BehaviorSubject<RenderChartConfig | undefined>(mockTableConfig);
    const showRawTable$ = new BehaviorSubject<boolean>(false);

    render(
      <VisualizationRender data$={data$} config$={visConfig$} showRawTable$={showRawTable$} />
    );

    expect(screen.getByTestId('tableVisualization')).toBeInTheDocument();
  });

  describe('table data link variables', () => {
    const lastTableVisVariables = () => {
      const { TableVis } = jest.requireMock('./table/table_vis');
      const calls = (TableVis as jest.Mock).mock.calls;
      return calls[calls.length - 1][0].variables;
    };

    it('passes the latest dashboard variables to the table visualization', () => {
      const variables$ = new BehaviorSubject([{ name: 'env', value: 'prod' }]);
      render(
        <VisualizationRender
          data$={new BehaviorSubject<VisData | undefined>(mockVisData)}
          config$={new BehaviorSubject<RenderChartConfig | undefined>(mockTableConfig)}
          showRawTable$={new BehaviorSubject<boolean>(false)}
          variables$={variables$}
        />
      );

      const next = [{ name: 'env', value: 'stage' }];
      act(() => variables$.next(next));

      expect(lastTableVisVariables()).toBe(next);
    });

    it('passes no variables without a variables$ stream', () => {
      render(
        <VisualizationRender
          data$={new BehaviorSubject<VisData | undefined>(mockVisData)}
          config$={new BehaviorSubject<RenderChartConfig | undefined>(mockTableConfig)}
          showRawTable$={new BehaviorSubject<boolean>(false)}
        />
      );

      expect(lastTableVisVariables()).toEqual([]);
    });
  });

  it('renders EchartsRender when there is a selection mapping', () => {
    const data$ = new BehaviorSubject<VisData | undefined>(mockVisData);
    const visConfig$ = new BehaviorSubject<RenderChartConfig | undefined>(mockChartConfig);
    const showRawTable$ = new BehaviorSubject<boolean>(false);

    render(
      <VisualizationRender data$={data$} config$={visConfig$} showRawTable$={showRawTable$} />
    );

    expect(screen.getByTestId('echartsRender')).toBeInTheDocument();
  });

  it('passes the crosshair group through the visualization render context', () => {
    const data$ = new BehaviorSubject<VisData | undefined>(mockVisData);
    const visConfig$ = new BehaviorSubject<RenderChartConfig | undefined>(mockChartConfig);
    const showRawTable$ = new BehaviorSubject<boolean>(false);

    render(
      <VisualizationRender
        data$={data$}
        config$={visConfig$}
        showRawTable$={showRawTable$}
        crosshairGroup="dashboard-123"
      />
    );

    expect(mockRender).toHaveBeenCalledWith(
      expect.objectContaining({
        renderContext: expect.objectContaining({
          crosshairGroup: 'dashboard-123',
        }),
      })
    );
  });

  it('renders empty state when there is no selection mapping', () => {
    const data$ = new BehaviorSubject<VisData | undefined>(mockVisData);
    const visConfig$ = new BehaviorSubject<RenderChartConfig | undefined>({
      ...mockChartConfig,
      axesMapping: undefined,
    });
    const showRawTable$ = new BehaviorSubject<boolean>(false);

    render(
      <VisualizationRender data$={data$} config$={visConfig$} showRawTable$={showRawTable$} />
    );

    expect(screen.getByTestId('visualizationEmptyState')).toBeInTheDocument();
  });

  it('parses timeRange from and to with correct roundUp options', () => {
    const parseSpy = jest.spyOn(dateMath, 'parse');

    const data$ = new BehaviorSubject<VisData | undefined>(mockVisData);
    const visConfig$ = new BehaviorSubject<RenderChartConfig | undefined>(mockChartConfig);
    const showRawTable$ = new BehaviorSubject<boolean>(false);

    render(
      <VisualizationRender
        data$={data$}
        config$={visConfig$}
        showRawTable$={showRawTable$}
        timeRange={{ from: 'now-15m', to: 'now' }}
      />
    );

    expect(parseSpy).toHaveBeenCalledWith('now-15m');
    expect(parseSpy).toHaveBeenCalledWith('now', { roundUp: true });
  });

  describe('relative time range on refresh', () => {
    const lastRenderedTimeRange = () => {
      const calls = mockRender.mock.calls as unknown as Array<
        [{ timeRange: { from: string; to: string } }]
      >;
      const range = calls[calls.length - 1][0].timeRange;
      return { from: new Date(range.from).toISOString(), to: new Date(range.to).toISOString() };
    };

    let nowSpy: jest.SpyInstance<number, []>;

    beforeEach(() => {
      nowSpy = jest.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-12-14T20:10:00.000Z'));
    });

    afterEach(() => {
      nowSpy.mockRestore();
    });

    it('moves the time range forward when new data arrives for the same relative range', () => {
      const data$ = new BehaviorSubject<VisData | undefined>(mockVisData);
      const visConfig$ = new BehaviorSubject<RenderChartConfig | undefined>(mockChartConfig);
      const showRawTable$ = new BehaviorSubject<boolean>(false);

      render(
        <VisualizationRender
          data$={data$}
          config$={visConfig$}
          showRawTable$={showRawTable$}
          timeRange={{ from: 'now-15m', to: 'now' }}
        />
      );
      expect(lastRenderedTimeRange()).toEqual({
        from: '2026-12-14T19:55:00.000Z',
        to: '2026-12-14T20:10:00.000Z',
      });

      nowSpy.mockReturnValue(Date.parse('2026-12-14T20:15:00.000Z'));
      act(() => {
        data$.next({ ...mockVisData });
      });

      expect(lastRenderedTimeRange()).toEqual({
        from: '2026-12-14T20:00:00.000Z',
        to: '2026-12-14T20:15:00.000Z',
      });
    });

    it('moves the time range forward when a dashboard panel re-renders with new data', () => {
      const props = {
        visConfig: mockChartConfig,
        showRawTable: false,
        timeRange: { from: 'now-15m', to: 'now' },
      };
      const { rerender } = render(
        <CommonVisualizationRender {...props} visualizationData={mockVisData} />
      );
      expect(lastRenderedTimeRange().to).toBe('2026-12-14T20:10:00.000Z');

      nowSpy.mockReturnValue(Date.parse('2026-12-14T20:15:00.000Z'));
      rerender(<CommonVisualizationRender {...props} visualizationData={{ ...mockVisData }} />);

      expect(lastRenderedTimeRange()).toEqual({
        from: '2026-12-14T20:00:00.000Z',
        to: '2026-12-14T20:15:00.000Z',
      });
    });

    it('keeps the time range when the panel re-renders without new data', () => {
      const props = {
        visConfig: mockChartConfig,
        showRawTable: false,
        timeRange: { from: 'now-15m', to: 'now' },
        visualizationData: mockVisData,
      };
      const { rerender } = render(<CommonVisualizationRender {...props} />);

      nowSpy.mockReturnValue(Date.parse('2026-12-14T20:15:00.000Z'));
      rerender(<CommonVisualizationRender {...props} />);

      expect(lastRenderedTimeRange().to).toBe('2026-12-14T20:10:00.000Z');
    });
  });

  it('renders raw table when showRawTable is true', () => {
    const data$ = new BehaviorSubject<VisData | undefined>(mockVisData);
    const visConfig$ = new BehaviorSubject<RenderChartConfig | undefined>(mockChartConfig);
    const showRawTable$ = new BehaviorSubject<boolean>(true);

    render(
      <VisualizationRender data$={data$} config$={visConfig$} showRawTable$={showRawTable$} />
    );

    expect(screen.getByTestId('tableVisualization')).toBeInTheDocument();
  });

  it('passes visible split data and full data into every split chart', () => {
    const splitRender = jest.fn(() => <div data-test-subj="splitChart">Split Chart</div>);
    mockFindRuleByAxesMapping.mockReturnValue({
      render: splitRender,
    });

    const splitConfig: RenderChartConfig = {
      type: 'pie',
      styles: {
        ...defaultBarChartStyles,
        addLegend: true,
        legendPosition: Positions.BOTTOM,
      },
      axesMapping: { size: 'count', color: 'field1' },
      splitField: 'split',
    };

    render(
      <CommonVisualizationRender
        visualizationData={mockSplitVisData}
        visConfig={splitConfig}
        showRawTable={false}
      />
    );

    expect(splitRender).toHaveBeenCalledTimes(2);
    expect(splitRender.mock.calls[0][0].data).toEqual([
      { field1: 'A', split: 'one', count: 10 },
      { field1: 'C', split: 'one', count: 20 },
    ]);
    expect(splitRender.mock.calls[1][0].data).toEqual([
      { field1: 'B', split: 'two', count: 30 },
      { field1: 'C', split: 'two', count: 40 },
    ]);
    expect(splitRender.mock.calls[0][0].allData).toBe(mockSplitVisData.transformedData);
    expect(splitRender.mock.calls[1][0].allData).toBe(mockSplitVisData.transformedData);
  });

  it('does not mutate split data when shared crosshair is enabled', () => {
    const splitRender = jest.fn(() => <div data-test-subj="splitChart">Split Chart</div>);
    mockFindRuleByAxesMapping.mockReturnValue({
      render: splitRender,
    });

    const splitTimeData: VisData = {
      transformedData: [
        { timestamp: '2026-08-12T08:00:00.000Z', os: 'linux', count: 1 },
        { timestamp: '2026-08-12T09:00:00.000Z', os: 'windows', count: 2 },
      ],
      numericalColumns: [
        {
          id: 1,
          name: 'count',
          schema: VisFieldType.Numerical,
          column: 'count',
        },
      ],
      categoricalColumns: [
        {
          id: 2,
          name: 'os',
          schema: VisFieldType.Categorical,
          column: 'os',
        },
      ],
      dateColumns: [
        {
          id: 3,
          name: 'timestamp',
          schema: VisFieldType.Date,
          column: 'timestamp',
        },
      ],
      unknownColumns: [],
    };
    const splitConfig: RenderChartConfig = {
      type: 'line',
      styles: defaultLineChartStyles,
      axesMapping: { x: 'timestamp', y: 'count' },
      splitField: 'os',
    };

    render(
      <CommonVisualizationRender
        visualizationData={splitTimeData}
        visConfig={splitConfig}
        showRawTable={false}
        crosshairGroup="dashboard-123"
      />
    );

    expect(splitRender).toHaveBeenCalledTimes(2);
    expect(splitRender.mock.calls[0][0].data).toEqual([
      { timestamp: '2026-08-12T08:00:00.000Z', os: 'linux', count: 1 },
    ]);
    expect(splitRender.mock.calls[1][0].data).toEqual([
      { timestamp: '2026-08-12T09:00:00.000Z', os: 'windows', count: 2 },
    ]);
  });

  it('returns null when data has no columns', () => {
    const emptyColumnsData: VisData = {
      transformedData: [{ field1: 'value1' }],
      numericalColumns: [],
      categoricalColumns: [],
      dateColumns: [],
      unknownColumns: [],
    };

    const data$ = new BehaviorSubject<VisData | undefined>(emptyColumnsData);
    const visConfig$ = new BehaviorSubject<RenderChartConfig | undefined>(mockChartConfig);
    const showRawTable$ = new BehaviorSubject<boolean>(false);

    const { container } = render(
      <VisualizationRender data$={data$} config$={visConfig$} showRawTable$={showRawTable$} />
    );

    expect(container.firstChild).toBeNull();
  });

  it('renders MetricChartRender when config type is metric', () => {
    mockRender.mockReturnValue(<div data-test-subj="metricChartRender">Metric Chart Render</div>);

    const metricConfig: RenderChartConfig = {
      type: 'metric',
      styles: { ...defaultMetricChartStyles },
      axesMapping: { value: 'count' },
    };

    const data$ = new BehaviorSubject<VisData | undefined>(mockVisData);
    const visConfig$ = new BehaviorSubject<RenderChartConfig | undefined>(metricConfig);
    const showRawTable$ = new BehaviorSubject<boolean>(false);

    render(
      <VisualizationRender data$={data$} config$={visConfig$} showRawTable$={showRawTable$} />
    );

    expect(screen.getByTestId('metricChartRender')).toBeInTheDocument();
  });

  it('passes split group render context to chart render', () => {
    const metricConfig: RenderChartConfig = {
      type: 'metric',
      styles: { ...defaultMetricChartStyles },
      axesMapping: { value: 'count' },
      splitField: 'field1',
      showSplitLabel: true,
    };

    const data$ = new BehaviorSubject<VisData | undefined>(mockVisData);
    const visConfig$ = new BehaviorSubject<RenderChartConfig | undefined>(metricConfig);
    const showRawTable$ = new BehaviorSubject<boolean>(false);

    render(
      <VisualizationRender data$={data$} config$={visConfig$} showRawTable$={showRawTable$} />
    );

    expect(mockSplitContainer.mock.calls[0][0]).toEqual(
      expect.objectContaining({
        showLabel: true,
        verticalItemMinHeight: 60,
      })
    );

    expect(mockRender).toHaveBeenCalledWith(
      expect.objectContaining({
        data: [{ field1: 'value1', count: 10 }],
        renderContext: expect.objectContaining({
          seriesName: 'value1',
        }),
      })
    );
  });

  describe('series display names', () => {
    const splitConfig: RenderChartConfig = {
      type: 'pie',
      styles: {},
      axesMapping: { size: 'count', color: 'field1' },
      splitField: 'split',
      showSplitLabel: true,
    };

    it('renders split groups with their display name while keying off the original value', () => {
      const splitRender = jest.fn((_props: any) => (
        <div data-test-subj="splitChart">Split Chart</div>
      ));
      mockFindRuleByAxesMapping.mockReturnValue({ render: splitRender });

      render(
        <CommonVisualizationRender
          visualizationData={{
            ...mockSplitVisData,
            seriesDisplayNames: { one: 'Group One', two: 'Group Two' },
          }}
          visConfig={splitConfig}
          showRawTable={false}
        />
      );

      expect(mockSplitContainer.mock.calls[0][0].groups).toEqual([
        { original: 'one', displayName: 'Group One' },
        { original: 'two', displayName: 'Group Two' },
      ]);

      // The display name is what the chart shows as its title...
      expect(splitRender.mock.calls[0][0].renderContext.seriesName).toBe('Group One');
      expect(splitRender.mock.calls[1][0].renderContext.seriesName).toBe('Group Two');
      // ...while the data is still filtered by the original split value.
      expect(splitRender.mock.calls[0][0].data).toEqual([
        { field1: 'A', split: 'one', count: 10 },
        { field1: 'C', split: 'one', count: 20 },
      ]);
      expect(splitRender.mock.calls[1][0].data).toEqual([
        { field1: 'B', split: 'two', count: 30 },
        { field1: 'C', split: 'two', count: 40 },
      ]);
    });

    it('falls back to the original value for split groups without a display name', () => {
      const splitRender = jest.fn((_props: any) => (
        <div data-test-subj="splitChart">Split Chart</div>
      ));
      mockFindRuleByAxesMapping.mockReturnValue({ render: splitRender });

      render(
        <CommonVisualizationRender
          visualizationData={{
            ...mockSplitVisData,
            seriesDisplayNames: { one: 'Group One' },
          }}
          visConfig={splitConfig}
          showRawTable={false}
        />
      );

      expect(mockSplitContainer.mock.calls[0][0].groups).toEqual([
        { original: 'one', displayName: 'Group One' },
        { original: 'two', displayName: 'two' },
      ]);
      expect(splitRender.mock.calls[0][0].renderContext.seriesName).toBe('Group One');
      expect(splitRender.mock.calls[1][0].renderContext.seriesName).toBe('two');
    });

    it('uses the split value when no display names are available', () => {
      const splitRender = jest.fn((_props: any) => (
        <div data-test-subj="splitChart">Split Chart</div>
      ));
      mockFindRuleByAxesMapping.mockReturnValue({ render: splitRender });

      render(
        <CommonVisualizationRender
          visualizationData={mockSplitVisData}
          visConfig={splitConfig}
          showRawTable={false}
        />
      );

      expect(mockSplitContainer.mock.calls[0][0].groups).toEqual([
        { original: 'one', displayName: 'one' },
        { original: 'two', displayName: 'two' },
      ]);
      expect(splitRender.mock.calls[0][0].renderContext.seriesName).toBe('one');
      expect(splitRender.mock.calls[1][0].renderContext.seriesName).toBe('two');
    });

    it('forwards the display name map to every split chart', () => {
      const splitRender = jest.fn((_props: any) => (
        <div data-test-subj="splitChart">Split Chart</div>
      ));
      mockFindRuleByAxesMapping.mockReturnValue({ render: splitRender });
      const seriesDisplayNames = { one: 'Group One', two: 'Group Two' };

      render(
        <CommonVisualizationRender
          visualizationData={{ ...mockSplitVisData, seriesDisplayNames }}
          visConfig={splitConfig}
          showRawTable={false}
        />
      );

      expect(splitRender.mock.calls[0][0].seriesDisplayNames).toEqual(seriesDisplayNames);
      expect(splitRender.mock.calls[1][0].seriesDisplayNames).toEqual(seriesDisplayNames);
    });

    it('does not set a series name when the chart is not split', () => {
      const chartRender = jest.fn((_props: any) => <div data-test-subj="chart">Chart</div>);
      mockFindRuleByAxesMapping.mockReturnValue({ render: chartRender });

      render(
        <CommonVisualizationRender
          visualizationData={{
            ...mockVisData,
            seriesDisplayNames: { value1: 'Display One' },
          }}
          visConfig={mockChartConfig}
          showRawTable={false}
        />
      );

      expect(chartRender.mock.calls[0][0].renderContext.seriesName).toBeUndefined();
    });
  });

  it('does not use compact split panel height for non-metric charts', () => {
    const splitConfig: RenderChartConfig = {
      type: 'bar',
      styles: {
        ...defaultBarChartStyles,
      },
      axesMapping: { x: 'field1', y: 'count' },
      splitField: 'field1',
    };

    render(
      <CommonVisualizationRender
        visualizationData={mockVisData}
        visConfig={splitConfig}
        showRawTable={false}
      />
    );

    expect(mockSplitContainer.mock.calls[0][0]).toEqual(
      expect.objectContaining({
        verticalItemMinHeight: undefined,
      })
    );
  });

  it.each(['gauge', 'pie'] as ChartType[])(
    'uses compact horizontal split item width for %s charts',
    (chartType) => {
      const config: RenderChartConfig = {
        type: chartType,
        styles: {},
        axesMapping: { value: 'count' },
        splitField: 'field1',
        splitLayout: 'horizontal',
      };

      const data$ = new BehaviorSubject<VisData | undefined>(mockVisData);
      const visConfig$ = new BehaviorSubject<RenderChartConfig | undefined>(config);
      const showRawTable$ = new BehaviorSubject<boolean>(false);

      render(
        <VisualizationRender data$={data$} config$={visConfig$} showRawTable$={showRawTable$} />
      );

      expect(mockSplitContainer.mock.calls[0][0]).toEqual(
        expect.objectContaining({
          horizontalItemMinWidth: 180,
        })
      );
    }
  );

  it('uses the default horizontal split item width for other charts', () => {
    const config: RenderChartConfig = {
      type: 'line',
      styles: {},
      axesMapping: { value: 'count' },
      splitField: 'field1',
      splitLayout: 'horizontal',
    };

    const data$ = new BehaviorSubject<VisData | undefined>(mockVisData);
    const visConfig$ = new BehaviorSubject<RenderChartConfig | undefined>(config);
    const showRawTable$ = new BehaviorSubject<boolean>(false);

    render(
      <VisualizationRender data$={data$} config$={visConfig$} showRawTable$={showRawTable$} />
    );

    expect(mockSplitContainer.mock.calls[0][0]).toEqual(
      expect.objectContaining({
        horizontalItemMinWidth: undefined,
      })
    );
  });

  it('returns null when no matching rule is found', () => {
    mockFindRuleByAxesMapping.mockReturnValue(null);

    const data$ = new BehaviorSubject<VisData | undefined>(mockVisData);
    const visConfig$ = new BehaviorSubject<RenderChartConfig | undefined>(mockChartConfig);
    const showRawTable$ = new BehaviorSubject<boolean>(false);

    render(
      <VisualizationRender data$={data$} config$={visConfig$} showRawTable$={showRawTable$} />
    );

    expect(screen.queryByTestId('echartsRender')).not.toBeInTheDocument();
  });

  describe('custom legend visibility', () => {
    it.each(['area', 'line', 'bar', 'pie', 'scatter', 'state_timeline'])(
      'renders custom legend for %s chart type when addLegend is true',
      (chartType) => {
        const config: RenderChartConfig = {
          type: chartType as ChartType,
          styles: {
            ...defaultBarChartStyles,
            addLegend: true,
            legendPosition: Positions.BOTTOM,
          },
          axesMapping: { x: 'field1', y: 'count' },
        };

        const data$ = new BehaviorSubject<VisData | undefined>(mockVisData);
        const visConfig$ = new BehaviorSubject<RenderChartConfig | undefined>(config);
        const showRawTable$ = new BehaviorSubject<boolean>(false);

        render(
          <VisualizationRender data$={data$} config$={visConfig$} showRawTable$={showRawTable$} />
        );

        expect(screen.getByTestId('customLegend')).toBeInTheDocument();
      }
    );

    it('does not render custom legend when addLegend is false', () => {
      const config: RenderChartConfig = {
        type: 'bar',
        styles: {
          ...defaultBarChartStyles,
          addLegend: false,
          legendPosition: Positions.BOTTOM,
        },
        axesMapping: { x: 'field1', y: 'count' },
      };

      const data$ = new BehaviorSubject<VisData | undefined>(mockVisData);
      const visConfig$ = new BehaviorSubject<RenderChartConfig | undefined>(config);
      const showRawTable$ = new BehaviorSubject<boolean>(false);

      render(
        <VisualizationRender data$={data$} config$={visConfig$} showRawTable$={showRawTable$} />
      );

      expect(screen.queryByTestId('customLegend')).not.toBeInTheDocument();
    });

    it('does not render custom legend when chart type does not support custom legend', () => {
      const barConfig: RenderChartConfig = {
        type: 'bar',
        styles: { ...defaultBarChartStyles, addLegend: true, legendPosition: Positions.BOTTOM },
        axesMapping: { x: 'field1', y: 'count' },
      };

      const metricConfig: RenderChartConfig = {
        type: 'metric',
        styles: {
          ...defaultMetricChartStyles,
          addLegend: true,
          legendPosition: Positions.BOTTOM,
        },
        axesMapping: { value: 'count' },
      };

      const { rerender } = render(
        <CommonVisualizationRender
          visualizationData={mockVisData}
          visConfig={barConfig}
          showRawTable={false}
        />
      );

      // Legend renders for bar chart
      expect(screen.getByTestId('customLegend')).toBeInTheDocument();

      // Switch to metric: it can carry addLegend in styles, but it does not use CustomLegend.
      rerender(
        <CommonVisualizationRender
          visualizationData={mockVisData}
          visConfig={metricConfig}
          showRawTable={false}
        />
      );

      expect(screen.queryByTestId('customLegend')).not.toBeInTheDocument();
    });
  });
});
