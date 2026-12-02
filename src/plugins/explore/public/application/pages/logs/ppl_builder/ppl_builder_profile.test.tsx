/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { render, screen, fireEvent } from '@testing-library/react';
import { PPLBuilder } from './ppl_builder';
import { TRACES_PROFILE } from './profile';
import { emptyState } from './types';

// Render CodeEditor as a plain textbox so onChange is drivable; stub services the builder reads.
jest.mock('../../../../../../opensearch_dashboards_react/public', () => ({
  CodeEditor: ({
    value,
    onChange,
    languageId,
    suggestionProvider,
  }: {
    value: string;
    onChange: (value: string) => void;
    languageId?: string;
    suggestionProvider?: unknown;
  }) => (
    <input
      data-test-subj="pplBuilderSearchBoxInput"
      data-language-id={languageId}
      data-has-suggestions={String(!!suggestionProvider)}
      value={value}
      onChange={(e) => onChange(e.target.value)}
    />
  ),
  useOpenSearchDashboards: jest.fn(() => ({
    services: {
      uiSettings: { get: jest.fn() },
      data: {
        query: {
          queryString: { getQuery: jest.fn(() => ({ dataset: undefined })) },
          timefilter: { timefilter: { getTime: jest.fn(() => ({ from: 'now-15m', to: 'now' })) } },
        },
        search: { aggs: { createAggConfigs: jest.fn() } },
      },
    },
  })),
}));

// Stub createHistogramConfigs to avoid pulling in the whole data plugin.
jest.mock('../../../../components/chart/utils', () => ({
  createHistogramConfigs: jest.fn(() => ({
    aggs: [{}, { buckets: { getInterval: () => ({ expression: '30s' }) } }],
  })),
}));

// The time field as the data view reports it; a source can list one that isn't aggregatable.
const mockTimeField = { name: '@timestamp', type: 'date', aggregatable: true };
jest.mock('../../../context', () => ({
  useDatasetContext: () => ({
    dataset: {
      timeFieldName: '@timestamp',
      fields: { getByName: (name: string) => (name === '@timestamp' ? mockTimeField : undefined) },
    },
  }),
}));

const FIELDS = [
  'attributes.http.route',
  'attributes.server.address',
  'durationInNanos',
  'kind',
  'name',
  'parentSpanId',
  'resource.attributes.service.name',
  'status.code',
  'traceId',
];

// A dataset can map both OpenTelemetry names for the HTTP status and fill only one.
let mockExtraFields: string[] = [];
let mockHiddenFields: string[] = [];
let mockPopulated: ReadonlyMap<string, number> | undefined;
let mockCheckFailed = false;
jest.mock('./use_populated_fields', () => ({
  usePopulatedFields: () => ({ populated: mockPopulated, failed: mockCheckFailed }),
}));

jest.mock('./use_field_data', () => ({
  useFieldData: () => ({
    fields: [],
    fieldNames: [...FIELDS, ...mockExtraFields].filter((f) => !mockHiddenFields.includes(f)),
    numericAndAggregatableNames: ['durationInNanos'],
    numericFieldNames: ['durationInNanos', 'status.code'],
    groupByFieldNames: [...FIELDS, ...mockExtraFields].filter((f) => !mockHiddenFields.includes(f)),
    timeFieldName: '@timestamp',
    getFieldType: () => undefined,
    getValues: jest.fn(async () => []),
  }),
}));

const renderProfiled = () => {
  const onQueryChange = jest.fn();
  const utils = render(
    <PPLBuilder
      initialState={emptyState()}
      onQueryChange={onQueryChange}
      profile={TRACES_PROFILE}
    />
  );
  const lastQuery = () =>
    onQueryChange.mock.calls[onQueryChange.mock.calls.length - 1][0] as string;
  return { ...utils, onQueryChange, lastQuery };
};

const openQuickFilters = () => fireEvent.click(screen.getByTestId('pplBuilderQuickFilters'));
// The hidden radio carries the option id; in jsdom every label shares one generated `for`.
const pickScope = (id: string) => fireEvent.click(screen.getByTestId(`scope-${id}`));

describe('PPLBuilder with a traces profile', () => {
  beforeEach(() => {
    mockExtraFields = [];
    mockHiddenFields = [];
    mockPopulated = undefined;
    mockCheckFailed = false;
  });

  describe('scope', () => {
    it('has a button for each span kind, under a "Span kind" label', () => {
      renderProfiled();
      expect(screen.getByTestId('pplBuilderScope')).toHaveTextContent('Span kind');
      ['all', 'server', 'client', 'producer', 'consumer', 'internal'].forEach((kind) =>
        expect(screen.getByTestId(`pplBuilderScope-${kind}`)).toBeInTheDocument()
      );
    });

    it('turns a kind into a filter on every spelling of it, and back out', () => {
      const { lastQuery } = renderProfiled();
      pickScope('server');
      expect(lastQuery()).toContain("`kind` = 'SPAN_KIND_SERVER'");
      expect(lastQuery()).toContain("`kind` = 'Server'");
      pickScope('all');
      expect(lastQuery()).toBe('');
    });

    it('shows the scope in its control, not as a second filter chip', () => {
      renderProfiled();
      pickScope('server');
      expect(screen.queryByTestId('pplBuilderFilterChip-0')).not.toBeInTheDocument();
      expect(screen.getByTestId('pplBuilderAddFilter')).toBeInTheDocument();
    });

    it('says that each filter matches individual spans', () => {
      renderProfiled();
      expect(screen.getByLabelText(/matches individual spans/i)).toBeInTheDocument();
    });
  });

  describe('root spans toggle', () => {
    it('combines with a kind, so root server spans can be picked', () => {
      const { lastQuery } = renderProfiled();
      pickScope('server');
      fireEvent.click(screen.getByTestId('pplBuilderStructuralToggle'));
      expect(lastQuery()).toContain("`parentSpanId` = ''");
      expect(lastQuery()).toContain("`kind` = 'SPAN_KIND_SERVER'");
      expect(screen.getByTestId('scope-server')).toBeChecked();
    });

    it('is a switch that turns off again, and leaves no chip of its own', () => {
      const { lastQuery } = renderProfiled();
      fireEvent.click(screen.getByTestId('pplBuilderStructuralToggle'));
      expect(screen.getByTestId('pplBuilderStructuralToggle')).toBeChecked();
      expect(screen.queryByTestId('pplBuilderFilterChip-0')).not.toBeInTheDocument();
      fireEvent.click(screen.getByTestId('pplBuilderStructuralToggle'));
      expect(lastQuery()).toBe('');
    });
  });

  describe('quick filters', () => {
    it('adds a quick filter as an ordinary filter', () => {
      const { lastQuery } = renderProfiled();
      openQuickFilters();
      fireEvent.click(screen.getByTestId('pplBuilderQuickFilterOption-errors'));
      expect(lastQuery()).toContain('`status.code` = 2');
      expect(screen.getByTestId('pplBuilderFilterChip-0')).toBeInTheDocument();
    });

    it('checks a quick filter that is in the query, and takes it out when picked again', () => {
      const { lastQuery } = renderProfiled();
      openQuickFilters();
      fireEvent.click(screen.getByTestId('pplBuilderQuickFilterOption-errors'));
      expect(screen.queryAllByTestId('pplBuilderFilterChip-0')).toHaveLength(1);
      fireEvent.click(screen.getByTestId('pplBuilderQuickFilterOption-errors'));
      expect(screen.queryByTestId('pplBuilderFilterChip-0')).not.toBeInTheDocument();
      expect(lastQuery()).toBe('');
    });

    it('takes a filter out when it is picked again, rather than adding it twice', () => {
      const { lastQuery } = renderProfiled();
      openQuickFilters();
      fireEvent.click(screen.getByTestId('pplBuilderQuickFilterOption-slow'));
      fireEvent.click(screen.getByTestId('pplBuilderQuickFilterOption-slow'));
      expect(lastQuery()).toBe('');
    });

    it('shows a filter the dataset cannot express as off, naming the field it needs', () => {
      renderProfiled();
      openQuickFilters();
      const grpc = screen.getByTestId('pplBuilderQuickFilterOption-grpcErrors');
      expect(grpc).toBeDisabled();
      const messaging = screen.getByTestId('pplBuilderQuickFilterOption-messaging');
      expect(messaging).toBeDisabled();
    });

    it('sets the client scope with external calls, so the two agree', () => {
      const { lastQuery } = renderProfiled();
      openQuickFilters();
      fireEvent.click(screen.getByTestId('pplBuilderQuickFilterOption-externalCalls'));
      expect(screen.getByTestId('scope-client')).toBeChecked();
      expect(lastQuery()).toContain("`kind` = 'SPAN_KIND_CLIENT'");
      expect(lastQuery()).toContain('ISNOTNULL(`attributes.server.address`)');
    });

    it('moves external calls to the new scope when another kind is picked after it', () => {
      const { lastQuery } = renderProfiled();
      openQuickFilters();
      fireEvent.click(screen.getByTestId('pplBuilderQuickFilterOption-externalCalls'));
      pickScope('server');
      expect(lastQuery()).toContain("`kind` = 'SPAN_KIND_SERVER'");
      expect(lastQuery()).not.toContain('SPAN_KIND_CLIENT');
    });

    it('warns in the button when it could not check which fields hold data', () => {
      mockCheckFailed = true;
      renderProfiled();
      expect(screen.getByTestId('pplBuilderQuickFilters')).toHaveAttribute(
        'title',
        expect.stringContaining("Couldn't check")
      );
    });
  });

  describe('a status code that two OpenTelemetry names carry', () => {
    beforeEach(() => {
      mockExtraFields = ['attributes.http.status_code', 'attributes.http.response.status_code'];
    });

    it('is one removable chip on both names when both hold data', () => {
      mockPopulated = new Map([
        ['attributes.http.status_code', 6586],
        ['attributes.http.response.status_code', 1112],
      ]);
      const { lastQuery } = renderProfiled();
      openQuickFilters();
      fireEvent.click(screen.getByTestId('pplBuilderQuickFilterOption-clientErrors'));
      expect(screen.getByTestId('pplBuilderFilterChip-0')).toHaveTextContent(
        'HTTP status code (any of 2 names)'
      );
      expect(lastQuery()).toContain(
        '(`attributes.http.status_code` >= 400 AND `attributes.http.status_code` < 500) OR ('
      );
      // Nothing was written into the search box.
      expect(screen.getByTestId('pplBuilderSearchBoxInput')).toHaveValue('');
      fireEvent.click(screen.getByTestId('pplBuilderRemoveFilter-0'));
      expect(lastQuery()).toBe('');
    });

    it('is a plain chip on the one name that holds data', () => {
      mockPopulated = new Map([['attributes.http.status_code', 6586]]);
      const { lastQuery } = renderProfiled();
      openQuickFilters();
      fireEvent.click(screen.getByTestId('pplBuilderQuickFilterOption-clientErrors'));
      expect(lastQuery()).toContain('`attributes.http.status_code` >= 400');
      expect(lastQuery()).not.toContain(' OR ');
      expect(screen.getByTestId('pplBuilderFilterChip-0')).not.toHaveTextContent('any of');
    });

    it('lets 4xx and 5xx be asked for together', () => {
      renderProfiled();
      openQuickFilters();
      fireEvent.click(screen.getByTestId('pplBuilderQuickFilterOption-httpErrors'));
      expect(screen.getByTestId('pplBuilderFilterChip-0')).toBeInTheDocument();
    });
  });

  describe('metrics', () => {
    it('offers latency in milliseconds, as one named chip', () => {
      const { lastQuery } = renderProfiled();
      fireEvent.click(screen.getByTestId('pplBuilderAddAggregation'));
      fireEvent.click(screen.getByTestId('pplBuilderAddAggregationOption-p95Latency'));
      expect(lastQuery()).toBe(
        '| eval duration_ms = durationInNanos / 1000000.0 | stats percentile(duration_ms, 95) as p95_latency_ms'
      );
      expect(screen.getByTestId('pplBuilderAgg-0')).toHaveTextContent('p95 latency');
    });

    it('offers the error rate as a percentage', () => {
      const { lastQuery } = renderProfiled();
      fireEvent.click(screen.getByTestId('pplBuilderAddAggregation'));
      fireEvent.click(screen.getByTestId('pplBuilderAddAggregationOption-errorRate'));
      expect(lastQuery()).toContain('stats avg(error_pct) as error_rate_pct');
    });

    it('keeps a custom aggregation next to the curated ones', () => {
      const { lastQuery } = renderProfiled();
      fireEvent.click(screen.getByTestId('pplBuilderAddAggregation'));
      expect(screen.getByText('Custom aggregation')).toBeInTheDocument();
      fireEvent.click(screen.getByTestId('pplBuilderAddAggregationOption-custom-count'));
      expect(lastQuery()).toBe('| stats count()');
    });

    it('shows a metric the dataset cannot support as off, naming the field it needs', () => {
      mockHiddenFields = ['status.code'];
      renderProfiled();
      fireEvent.click(screen.getByTestId('pplBuilderAddAggregation'));
      expect(screen.getByTestId('pplBuilderAddAggregationOption-errorRate')).toBeDisabled();
      expect(screen.getByTestId('pplBuilderAddAggregationOption-p95Latency')).not.toBeDisabled();
    });
  });

  describe('a dataset without the fields a scope or the root toggle needs', () => {
    it('shows them off instead of leaving them out', () => {
      mockHiddenFields = ['kind', 'parentSpanId'];
      renderProfiled();
      expect(screen.getByTestId('pplBuilderScope-server').className).toMatch(/isDisabled/);
      expect(screen.getByTestId('pplBuilderScope-all').className).not.toMatch(/isDisabled/);
      expect(screen.getByTestId('pplBuilderStructuralToggle')).toBeDisabled();
    });
  });

  describe('field names', () => {
    it('shows plain names with the path beside them', () => {
      renderProfiled();
      fireEvent.click(screen.getByTestId('pplBuilderAddFilter'));
      const option = screen.getByTestId(
        'pplBuilderFilterFieldOption-resource.attributes.service.name'
      );
      expect(option).toHaveTextContent('Service');
      expect(option).toHaveTextContent('resource.attributes.service.name');
    });
  });

  describe('a duration filter', () => {
    it('takes a threshold in the unit people use and keeps nanoseconds', () => {
      const { lastQuery } = renderProfiled();
      openQuickFilters();
      fireEvent.click(screen.getByTestId('pplBuilderQuickFilterOption-slow'));
      const from = screen.getByTestId('pplBuilderFilterRangeFrom-0');
      expect(from).toHaveValue('1s');
      fireEvent.change(from, { target: { value: '250ms' } });
      fireEvent.blur(from);
      expect(lastQuery()).toContain('`durationInNanos` >= 250000000');
      expect(from).toHaveValue('250ms');
    });

    it('rejects text that is not a duration, and keeps the last good value', () => {
      const { lastQuery } = renderProfiled();
      openQuickFilters();
      fireEvent.click(screen.getByTestId('pplBuilderQuickFilterOption-slow'));
      const from = screen.getByTestId('pplBuilderFilterRangeFrom-0');
      fireEvent.change(from, { target: { value: 'fast' } });
      fireEvent.blur(from);
      expect(from).toHaveAttribute('aria-invalid', 'true');
      expect(lastQuery()).toContain('`durationInNanos` >= 1000000000');
    });

    it('commits on Enter, and an emptied bound leaves the range open', () => {
      const { lastQuery } = renderProfiled();
      openQuickFilters();
      fireEvent.click(screen.getByTestId('pplBuilderQuickFilterOption-slow'));
      const to = screen.getByTestId('pplBuilderFilterRangeTo-0');
      fireEvent.change(to, { target: { value: '2' } });
      fireEvent.keyDown(to, { key: 'Enter' });
      expect(lastQuery()).toContain('`durationInNanos` < 2000000');
      fireEvent.change(to, { target: { value: '' } });
      fireEvent.blur(to);
      expect(lastQuery()).not.toContain('< 2000000');
    });
  });

  it('keeps the general builder (no scope, no quick filters) without a profile', () => {
    render(<PPLBuilder initialState={emptyState()} onQueryChange={jest.fn()} />);
    expect(screen.queryByTestId('pplBuilderScope')).not.toBeInTheDocument();
    expect(screen.queryByTestId('pplBuilderQuickFilters')).not.toBeInTheDocument();
    expect(screen.queryByTestId('pplBuilderStructuralToggle')).not.toBeInTheDocument();
  });
});
