/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { PPLBuilder } from './ppl_builder';
import { pplVisualBuilder } from './visual_builder_language';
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
    fetchValues: jest.fn(async () => []),
  }),
}));

const renderProfiled = (initialState = emptyState()) => {
  const onQueryChange = jest.fn();
  const utils = render(
    <PPLBuilder
      initialState={initialState}
      onQueryChange={onQueryChange}
      profile={TRACES_PROFILE}
    />
  );
  const lastQuery = () =>
    onQueryChange.mock.calls[onQueryChange.mock.calls.length - 1][0] as string;
  return { ...utils, onQueryChange, lastQuery };
};

const openQuickFilters = () => fireEvent.click(screen.getByTestId('pplBuilderQuickFilters'));
const openScope = (suffix = '') =>
  fireEvent.click(screen.getByTestId(`pplBuilderScopeButton${suffix}`));
const pickScope = (id: string, suffix = '') => {
  openScope(suffix);
  fireEvent.click(screen.getByTestId(`pplBuilderScope${suffix}-${id}`));
};
const pickRoots = (only: boolean) => {
  fireEvent.click(screen.getByTestId('pplBuilderStructuralButton'));
  fireEvent.click(
    screen.getByTestId(only ? 'pplBuilderStructuralToggle' : 'pplBuilderStructuralToggleOff')
  );
};

describe('PPLBuilder with a traces profile', () => {
  beforeEach(() => {
    mockExtraFields = [];
    mockHiddenFields = [];
    mockPopulated = undefined;
    mockCheckFailed = false;
  });

  describe('scope', () => {
    it('has an option for each span kind, in a "Span kind" dropdown', () => {
      renderProfiled();
      expect(screen.getByTestId('pplBuilderScope')).toHaveTextContent('Span kind');
      openScope();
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
      pickRoots(true);
      expect(lastQuery()).toContain("`parentSpanId` = ''");
      expect(lastQuery()).toContain("`kind` = 'SPAN_KIND_SERVER'");
      expect(screen.getByTestId('pplBuilderScopeButton')).toHaveTextContent('Server');
    });

    it('is a dropdown that turns off again, and leaves no chip of its own', () => {
      const { lastQuery } = renderProfiled();
      pickRoots(true);
      expect(screen.getByTestId('pplBuilderStructuralButton')).toHaveTextContent('Only');
      expect(screen.queryByTestId('pplBuilderFilterChip-0')).not.toBeInTheDocument();
      pickRoots(false);
      expect(lastQuery()).toBe('');
    });
  });

  describe('quick filters', () => {
    it('adds a quick filter as one chip with its name, not a chip for each condition', () => {
      const { lastQuery } = renderProfiled();
      openQuickFilters();
      fireEvent.click(screen.getByTestId('pplBuilderQuickFilterOption-slow'));
      expect(lastQuery()).toContain('`durationInNanos`');
      expect(screen.getByTestId('pplBuilderQuickChip-slow')).toHaveTextContent('Slower than 1s');
      expect(screen.queryByTestId('pplBuilderFilterChip-0')).not.toBeInTheDocument();
    });

    it('checks a quick filter that is in the query, and takes it out from its chip', () => {
      const { lastQuery } = renderProfiled();
      openQuickFilters();
      fireEvent.click(screen.getByTestId('pplBuilderQuickFilterOption-slow'));
      expect(screen.getAllByTestId('pplBuilderQuickChip-slow')).toHaveLength(1);
      fireEvent.click(screen.getByTestId('pplBuilderQuickChipRemove-slow'));
      expect(screen.queryByTestId('pplBuilderQuickChip-slow')).not.toBeInTheDocument();
      expect(lastQuery()).toBe('');
    });

    it('changes the value of a quick filter from its chip, and it stays the same quick filter', () => {
      const { lastQuery } = renderProfiled();
      openQuickFilters();
      fireEvent.click(screen.getByTestId('pplBuilderQuickFilterOption-slow'));
      fireEvent.click(screen.getByTestId('pplBuilderQuickChipLabel-slow'));
      fireEvent.click(screen.getByTestId('pplBuilderQuickChipOption-slow-2000000000'));
      expect(lastQuery()).toContain('`durationInNanos` >= 2000000000');
      expect(screen.getByTestId('pplBuilderQuickChip-slow')).toHaveTextContent('Slower than 2s');
      // Still on in the menu, and picking it takes it out whatever its value.
      openQuickFilters();
      fireEvent.click(screen.getByTestId('pplBuilderQuickFilterOption-slow'));
      expect(lastQuery()).toBe('');
    });

    it('leaves a duration range as an ordinary filter, not "slower than"', () => {
      renderProfiled({
        ...emptyState(),
        filters: [
          {
            id: 'f1',
            field: 'durationInNanos',
            operator: 'is_between',
            values: ['1000000000', '5000000000'],
          },
        ],
      });
      expect(screen.queryByTestId('pplBuilderQuickChip-slow')).not.toBeInTheDocument();
      expect(screen.getByTestId('pplBuilderFilterChip-0')).toBeInTheDocument();
    });

    it('says what the quick filter means and the query it writes when hovered', async () => {
      renderProfiled();
      openQuickFilters();
      fireEvent.click(screen.getByTestId('pplBuilderQuickFilterOption-slow'));
      fireEvent.keyDown(document.body, { key: 'Escape' });
      fireEvent.mouseOver(screen.getByTestId('pplBuilderQuickChipLabel-slow'));
      await waitFor(() => expect(document.querySelector('.plqQuickTooltip')).not.toBeNull());
      const tooltip = document.querySelector('.plqQuickTooltip') as HTMLElement;
      expect(tooltip).toHaveTextContent('Duration ≥ 1s');
      // Exactly the PPL predicate, as before: no `where`.
      expect(tooltip.querySelector('.plqQuickTooltip__query')?.textContent).toBe(
        '`durationInNanos` >= 1000000000'
      );
    });

    it('joins a quick filter of several PPL conditions with AND in its tooltip', async () => {
      mockExtraFields = ['attributes.db.system'];
      renderProfiled();
      openQuickFilters();
      fireEvent.click(screen.getByTestId('pplBuilderQuickFilterOption-externalCalls'));
      fireEvent.keyDown(document.body, { key: 'Escape' });
      fireEvent.mouseOver(screen.getByTestId('pplBuilderQuickChipLabel-externalCalls'));
      await waitFor(() => expect(document.querySelector('.plqQuickTooltip__query')).not.toBeNull());
      expect(document.querySelector('.plqQuickTooltip__query')?.textContent).toBe(
        'ISNOTNULL(`attributes.server.address`) AND ISNULL(`attributes.db.system`)'
      );
    });

    it('writes the hovered query in the active language, one filter per line', async () => {
      const ownLanguage = {
        ...pplVisualBuilder,
        // A language without filtersText: each filter on its own line.
        filtersText: undefined,
        filterText: (filter: { field: string; values: string[] }) =>
          `FILTER ${filter.field} ${filter.values.join(',')}`,
      };
      render(
        <PPLBuilder
          initialState={emptyState()}
          onQueryChange={jest.fn()}
          profile={TRACES_PROFILE}
          language={ownLanguage as any}
        />
      );
      openQuickFilters();
      fireEvent.click(screen.getByTestId('pplBuilderQuickFilterOption-slow'));
      fireEvent.keyDown(document.body, { key: 'Escape' });
      fireEvent.mouseOver(screen.getByTestId('pplBuilderQuickChipLabel-slow'));
      await waitFor(() => expect(document.querySelector('.plqQuickTooltip__query')).not.toBeNull());
      const query = document.querySelector('.plqQuickTooltip__query') as HTMLElement;
      expect(query).toHaveTextContent('FILTER durationInNanos 1000000000');
      expect(query.textContent).not.toContain('>=');
    });

    it("does not show a pinned dropdown's value as a Where chip", () => {
      renderProfiled({
        ...emptyState(),
        filters: [{ id: 'p', field: 'status.code', operator: 'is', values: ['2'] }],
      });
      expect(screen.queryByTestId('pplBuilderFilterChip-0')).not.toBeInTheDocument();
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
      expect(grpc).toHaveAttribute('aria-disabled', 'true');
      const messaging = screen.getByTestId('pplBuilderQuickFilterOption-messaging');
      expect(messaging).toHaveAttribute('aria-disabled', 'true');
    });

    it('sets the client scope with external calls, so the two agree', () => {
      const { lastQuery } = renderProfiled();
      openQuickFilters();
      fireEvent.click(screen.getByTestId('pplBuilderQuickFilterOption-externalCalls'));
      expect(screen.getByTestId('pplBuilderScopeButton')).toHaveTextContent('Client');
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
      expect(screen.getByLabelText(/Couldn't check/)).toBeInTheDocument();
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
      expect(screen.getByTestId('pplBuilderQuickChip-clientErrors')).toBeInTheDocument();
      expect(lastQuery()).toContain(
        '(`attributes.http.status_code` >= 400 AND `attributes.http.status_code` < 500) OR ('
      );
      // Nothing was written into the search box.
      expect(screen.getByTestId('pplBuilderSearchBoxInput')).toHaveValue('');
      fireEvent.click(screen.getByTestId('pplBuilderQuickChipRemove-clientErrors'));
      expect(lastQuery()).toBe('');
    });

    it('is a plain chip on the one name that holds data', () => {
      mockPopulated = new Map([['attributes.http.status_code', 6586]]);
      const { lastQuery } = renderProfiled();
      openQuickFilters();
      fireEvent.click(screen.getByTestId('pplBuilderQuickFilterOption-clientErrors'));
      expect(lastQuery()).toContain('`attributes.http.status_code` >= 400');
      expect(lastQuery()).not.toContain(' OR ');
      expect(screen.getByTestId('pplBuilderQuickChip-clientErrors')).not.toHaveTextContent(
        'any of'
      );
    });

    it('lets 4xx and 5xx be asked for together', () => {
      renderProfiled();
      openQuickFilters();
      fireEvent.click(screen.getByTestId('pplBuilderQuickFilterOption-httpErrors'));
      expect(screen.getByTestId('pplBuilderQuickChip-httpErrors')).toBeInTheDocument();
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
      expect(screen.getByTestId('pplBuilderAddAggregationOption-errorRate')).toHaveAttribute(
        'aria-disabled',
        'true'
      );
      expect(screen.getByTestId('pplBuilderAddAggregationOption-p95Latency')).not.toHaveAttribute(
        'aria-disabled',
        'true'
      );
    });
  });

  describe('a dataset without the fields a scope or the root toggle needs', () => {
    it('shows them off instead of leaving them out', () => {
      mockHiddenFields = ['kind', 'parentSpanId'];
      renderProfiled();
      openScope();
      expect(screen.getByTestId('pplBuilderScope-server')).toHaveAttribute('aria-disabled', 'true');
      expect(screen.getByTestId('pplBuilderScope-all')).not.toHaveAttribute(
        'aria-disabled',
        'true'
      );
      // With no way to pick root spans, the trigger is off and says why.
      const roots = screen.getByTestId('pplBuilderStructuralButton');
      expect(roots).toHaveAttribute('aria-disabled', 'true');
      expect(roots).toHaveAccessibleDescription(/no parentSpanId/);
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
    // A range with both bounds set is a filter of its own, with the range inputs.
    const durationRange = () =>
      renderProfiled({
        ...emptyState(),
        filters: [
          {
            id: 'd',
            field: 'durationInNanos',
            operator: 'is_between',
            values: ['1000000000', '5000000000'],
          },
        ],
      });

    it('takes a threshold in the unit people use and keeps nanoseconds', () => {
      const { lastQuery } = durationRange();
      const from = screen.getByTestId('pplBuilderFilterRangeFrom-0');
      expect(from).toHaveValue('1s');
      fireEvent.change(from, { target: { value: '250ms' } });
      fireEvent.blur(from);
      expect(lastQuery()).toContain('`durationInNanos` >= 250000000');
      expect(from).toHaveValue('250ms');
    });

    it('rejects text that is not a duration, and keeps the last good value', () => {
      const { lastQuery } = durationRange();
      const from = screen.getByTestId('pplBuilderFilterRangeFrom-0');
      fireEvent.change(from, { target: { value: 'fast' } });
      fireEvent.blur(from);
      expect(from).toHaveAttribute('aria-invalid', 'true');
      expect(lastQuery()).toContain('`durationInNanos` >= 1000000000');
    });

    it('commits on Enter, and an emptied bound leaves the range open', () => {
      const { lastQuery } = durationRange();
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
    expect(screen.queryByTestId('pplBuilderStructuralButton')).not.toBeInTheDocument();
  });
});

describe('PPLBuilder with a second row of scopes', () => {
  it('combines an operation with a span kind, each as its own dropdown', () => {
    const profile = {
      ...TRACES_PROFILE,
      scopeLabel: 'Operation',
      scopes: [
        { id: 'all', label: 'All', filters: [] },
        {
          id: 'llm',
          label: 'LLM',
          filters: [{ field: 'name', operator: 'is' as const, values: ['chat'] }],
        },
      ],
      secondaryScopes: { label: 'Span kind', scopes: TRACES_PROFILE.scopes },
    };
    const onQueryChange = jest.fn();
    render(
      <PPLBuilder initialState={emptyState()} onQueryChange={onQueryChange} profile={profile} />
    );
    const rows = [
      screen.getByTestId('pplBuilderScope'),
      screen.getByTestId('pplBuilderScopeSecond'),
    ];
    expect(rows[0]).toHaveTextContent('Operation');
    expect(rows[1]).toHaveTextContent('Span kind');
    pickScope('llm');
    pickScope('client', 'Second');
    const query = onQueryChange.mock.calls[onQueryChange.mock.calls.length - 1][0] as string;
    expect(query).toContain("`name` = 'chat'");
    expect(query).toContain("`kind` = 'SPAN_KIND_CLIENT'");
  });
});

describe('PPLBuilder pinned service row', () => {
  it('sets the service as a filter that leaves no chip of its own', async () => {
    const onQueryChange = jest.fn();
    render(
      <PPLBuilder
        initialState={emptyState()}
        onQueryChange={onQueryChange}
        profile={TRACES_PROFILE}
      />
    );
    const last = () => onQueryChange.mock.calls[onQueryChange.mock.calls.length - 1][0] as string;
    expect(screen.getByTestId('pplBuilderPinned-service')).toHaveTextContent('Service');
    fireEvent.click(screen.getByTestId('pplBuilderPinnedButton-service'));
    fireEvent.change(await screen.findByTestId('pplBuilderPinnedSearch-service'), {
      target: { value: 'cart' },
    });
    fireEvent.click(await screen.findByTestId('pplBuilderPinnedCreate-service'));
    expect(last()).toContain("`resource.attributes.service.name` = 'cart'");
    expect(screen.queryByTestId('pplBuilderFilterChip-0')).not.toBeInTheDocument();
    expect(screen.getByTestId('pplBuilderPinnedButton-service')).toHaveTextContent('cart');
  });
});

describe('PPLBuilder pinned status row', () => {
  it('picks a status by name and filters on its code, in the same row as the service', async () => {
    const onQueryChange = jest.fn();
    render(
      <PPLBuilder
        initialState={emptyState()}
        onQueryChange={onQueryChange}
        profile={TRACES_PROFILE}
      />
    );
    expect(screen.getByTestId('pplBuilderPinned-status').parentElement).toBe(
      screen.getByTestId('pplBuilderPinned-service').parentElement
    );
    fireEvent.click(screen.getByTestId('pplBuilderPinnedButton-status'));
    fireEvent.click(await screen.findByTestId('pplBuilderPinnedOption-status-2'));
    const query = onQueryChange.mock.calls[onQueryChange.mock.calls.length - 1][0] as string;
    expect(query).toContain('`status.code` = 2');
    expect(screen.getByTestId('pplBuilderPinnedButton-status')).toHaveTextContent('Error');
    expect(screen.queryByTestId('pplBuilderFilterChip-0')).not.toBeInTheDocument();
  });
});

describe('PPLBuilder filters hint', () => {
  it("shows the profile's hint at the end of the Filters row, and none without one", () => {
    const { unmount } = render(
      <PPLBuilder
        initialState={emptyState()}
        onQueryChange={jest.fn()}
        profile={{ ...TRACES_PROFILE, filtersHint: 'Field suggestions only.' }}
      />
    );
    expect(screen.getByTestId('pplBuilderFiltersHint')).toHaveTextContent(
      'Field suggestions only.'
    );
    unmount();
    renderProfiled();
    expect(screen.queryByTestId('pplBuilderFiltersHint')).not.toBeInTheDocument();
  });
});

describe('PPLBuilder scope hints', () => {
  it('explains each row for what it is: the operation its own, the span-matching note on the last row', () => {
    const profile = {
      ...TRACES_PROFILE,
      scopeLabel: 'Operation',
      scopeHint: 'The kind of GenAI work',
      scopes: [{ id: 'all', label: 'All', filters: [] }, TRACES_PROFILE.scopes[1]],
      secondaryScopes: { label: 'Span kind', scopes: TRACES_PROFILE.scopes },
    };
    render(<PPLBuilder initialState={emptyState()} onQueryChange={jest.fn()} profile={profile} />);
    const aiType = screen.getByTestId('pplBuilderScope');
    const kind = screen.getByTestId('pplBuilderScopeSecond');
    expect(aiType.querySelector('[aria-label="The kind of GenAI work"]')).not.toBeNull();
    expect(kind.querySelector('[aria-label*="individual spans"]')).not.toBeNull();
  });
});

describe('PPLBuilder pinned dropdown accessibility and clearing', () => {
  it('names the dropdown by its label and value, and clears it with a button', () => {
    render(
      <PPLBuilder
        initialState={{
          ...emptyState(),
          filters: [{ id: 'f', field: 'status.code', operator: 'is', values: ['2'] }],
        }}
        onQueryChange={jest.fn()}
        profile={TRACES_PROFILE}
      />
    );
    expect(screen.getByLabelText('Status: Error')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('pplBuilderPinnedClear-status'));
    expect(screen.getByLabelText('Status: Any')).toBeInTheDocument();
    expect(screen.queryByTestId('pplBuilderPinnedClear-status')).not.toBeInTheDocument();
  });
});

describe('PPLBuilder with a filter from a link on another name for the service', () => {
  it('shows the service in its dropdown, not as a Where chip', () => {
    mockExtraFields = ['serviceName'];
    render(
      <PPLBuilder
        initialState={{
          ...emptyState(),
          filters: [{ id: 'f', field: 'serviceName', operator: 'is', values: ['flagd'] }],
        }}
        onQueryChange={jest.fn()}
        profile={TRACES_PROFILE}
      />
    );
    expect(screen.getByTestId('pplBuilderPinnedButton-service')).toHaveTextContent('flagd');
    expect(screen.queryByTestId('pplBuilderFilterChip-0')).not.toBeInTheDocument();
    mockExtraFields = [];
  });
});

describe('PPLBuilder clear all with a profile', () => {
  it('takes out the scope, the root spans choice and a pinned value together', () => {
    const { lastQuery } = renderProfiled();
    pickScope('server');
    pickRoots(true);
    fireEvent.click(screen.getByTestId('pplBuilderPinnedButton-status'));
    fireEvent.click(screen.getByTestId('pplBuilderPinnedOption-status-2'));
    expect(lastQuery()).toContain('SPAN_KIND_SERVER');
    fireEvent.click(screen.getByTestId('pplBuilderClearAll'));
    expect(lastQuery()).toBe('');
    expect(screen.getByTestId('pplBuilderScopeButton')).toHaveTextContent('All');
    expect(screen.getByTestId('pplBuilderStructuralButton')).toHaveTextContent('Included');
  });
});
