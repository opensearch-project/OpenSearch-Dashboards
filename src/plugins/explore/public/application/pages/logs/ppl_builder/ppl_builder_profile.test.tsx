/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { render, screen, fireEvent } from '@testing-library/react';
import { PPLBuilder } from './ppl_builder';
import { TRACES_PROFILE } from './builder_profile';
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
let mockPopulated: ReadonlyMap<string, number> | undefined;
jest.mock('./use_populated_fields', () => ({
  usePopulatedFields: () => mockPopulated,
}));

jest.mock('./use_field_data', () => ({
  useFieldData: () => ({
    fields: [],
    fieldNames: [...FIELDS, ...mockExtraFields],
    numericAndAggregatableNames: ['durationInNanos'],
    numericFieldNames: ['durationInNanos', 'status.code'],
    groupByFieldNames: [...FIELDS, ...mockExtraFields],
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
  return { ...utils, onQueryChange };
};

describe('PPLBuilder with a traces profile', () => {
  it('shows the scope switch only the dataset can support', () => {
    renderProfiled();
    expect(screen.getByTestId('pplBuilderScope-all')).toBeInTheDocument();
    expect(screen.getByTestId('pplBuilderScope-root')).toBeInTheDocument();
    ['server', 'client', 'producer', 'consumer', 'internal'].forEach((kind) =>
      expect(screen.getByTestId(`pplBuilderScope-${kind}`)).toBeInTheDocument()
    );
  });

  it('turns a scope into a filter, and back out', () => {
    const { onQueryChange } = renderProfiled();
    // The hidden radio carries the option id; in jsdom every label shares one generated `for`.
    fireEvent.click(screen.getByTestId('scope-root'));
    expect(onQueryChange).toHaveBeenLastCalledWith(
      expect.stringContaining("`parentSpanId` = ''"),
      expect.anything()
    );
    fireEvent.click(screen.getByTestId('scope-all'));
    expect(onQueryChange).toHaveBeenLastCalledWith('', expect.anything());
  });

  it('shows the scope in its control, not as a second filter chip', () => {
    renderProfiled();
    fireEvent.click(screen.getByTestId('scope-root'));
    expect(screen.queryByTestId('pplBuilderFilterChip-0')).not.toBeInTheDocument();
    expect(screen.getByTestId('pplBuilderAddFilter')).toBeInTheDocument();
  });

  it('keeps a user filter as a chip alongside the scope', () => {
    renderProfiled();
    fireEvent.click(screen.getByTestId('scope-root'));
    fireEvent.click(screen.getByTestId('pplBuilderQuickFilters'));
    fireEvent.click(screen.getByTestId('pplBuilderQuickFilterOption-errors'));
    // The scope's filter is first in the query but only the user's filter is a chip.
    expect(screen.getByTestId('pplBuilderFilterChip-1')).toBeInTheDocument();
    expect(screen.queryByTestId('pplBuilderFilterChip-0')).not.toBeInTheDocument();
  });

  it('shows plain field names with the path beside them, and searches either', () => {
    renderProfiled();
    fireEvent.click(screen.getByTestId('pplBuilderAddFilter'));
    const option = screen.getByTestId(
      'pplBuilderFilterFieldOption-resource.attributes.service.name'
    );
    expect(option).toHaveTextContent('Service');
    expect(option).toHaveTextContent('resource.attributes.service.name');
  });

  it('adds a quick filter as an ordinary filter', () => {
    const { onQueryChange } = renderProfiled();
    fireEvent.click(screen.getByTestId('pplBuilderQuickFilters'));
    fireEvent.click(screen.getByTestId('pplBuilderQuickFilterOption-errors'));
    expect(onQueryChange).toHaveBeenLastCalledWith(
      expect.stringContaining('`status.code` = 2'),
      expect.anything()
    );
    expect(screen.getByTestId('pplBuilderFilterChip-0')).toBeInTheDocument();
  });

  it('hides quick filters whose fields the dataset lacks', () => {
    renderProfiled();
    fireEvent.click(screen.getByTestId('pplBuilderQuickFilters'));
    expect(screen.getByTestId('pplBuilderQuickFilterOption-slow')).toBeInTheDocument();
    expect(
      screen.queryByTestId('pplBuilderQuickFilterOption-serverErrors')
    ).not.toBeInTheDocument();
    expect(
      screen.queryByTestId('pplBuilderQuickFilterOption-externalCalls')
    ).not.toBeInTheDocument();
  });

  it('offers latency and request metrics that compile to stats', () => {
    const { onQueryChange } = renderProfiled();
    fireEvent.click(screen.getByTestId('pplBuilderAddAggregation'));
    fireEvent.click(screen.getByTestId('pplBuilderAddAggregationOption-p95Latency'));
    expect(onQueryChange).toHaveBeenLastCalledWith(
      expect.stringMatching(/stats percentile\(`?durationInNanos`?, 95\)/),
      expect.anything()
    );
  });

  it('keeps the general builder (no scope, no quick filters) without a profile', () => {
    render(<PPLBuilder initialState={emptyState()} onQueryChange={jest.fn()} />);
    expect(screen.queryByTestId('pplBuilderScope')).not.toBeInTheDocument();
    expect(screen.queryByTestId('pplBuilderQuickFilters')).not.toBeInTheDocument();
  });

  describe('HTTP status quick filters when a dataset maps both OpenTelemetry names', () => {
    beforeEach(() => {
      mockExtraFields = ['attributes.http.status_code', 'attributes.http.response.status_code'];
    });
    afterEach(() => {
      mockExtraFields = [];
      mockPopulated = undefined;
    });

    it('offers one "HTTP 4xx responses" entry, on the name that holds data', () => {
      mockPopulated = new Map([['attributes.http.status_code', 6586]]);
      renderProfiled();
      fireEvent.click(screen.getByTestId('pplBuilderQuickFilters'));
      expect(screen.getByTestId('pplBuilderQuickFilterOption-clientErrors')).toHaveTextContent(
        'HTTP 4xx responses'
      );
      expect(screen.getAllByText('HTTP 4xx responses')).toHaveLength(1);
    });

    it('filters on the name that holds data', () => {
      mockPopulated = new Map([['attributes.http.status_code', 6586]]);
      const { onQueryChange } = renderProfiled();
      fireEvent.click(screen.getByTestId('pplBuilderQuickFilters'));
      fireEvent.click(screen.getByTestId('pplBuilderQuickFilterOption-clientErrors'));
      expect(onQueryChange).toHaveBeenLastCalledWith(
        expect.stringContaining('`attributes.http.status_code` >= 400'),
        expect.anything()
      );
    });

    it('offers one entry that matches either name until it is known which holds data', () => {
      mockPopulated = undefined;
      renderProfiled();
      fireEvent.click(screen.getByTestId('pplBuilderQuickFilters'));
      expect(screen.getAllByText('HTTP 4xx responses')).toHaveLength(1);
    });

    it('writes "either name" into the search box when both hold data', () => {
      mockPopulated = new Map([
        ['attributes.http.status_code', 6586],
        ['attributes.http.response.status_code', 1112],
      ]);
      const { onQueryChange } = renderProfiled();
      fireEvent.click(screen.getByTestId('pplBuilderQuickFilters'));
      fireEvent.click(screen.getByTestId('pplBuilderQuickFilterOption-clientErrors'));
      const query = onQueryChange.mock.calls[onQueryChange.mock.calls.length - 1][0];
      expect(query).toContain('`attributes.http.status_code` >= 400');
      expect(query).toContain(' OR ');
      expect(query).toContain('`attributes.http.response.status_code` < 500');
      // The condition lives in the search box, so it is not a filter chip.
      expect(screen.queryByTestId('pplBuilderFilterChip-0')).not.toBeInTheDocument();
    });
  });
});
