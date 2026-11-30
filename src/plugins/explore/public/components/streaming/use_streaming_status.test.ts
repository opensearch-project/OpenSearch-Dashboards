/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { usePageStreamingStatus, useStreamingStatus } from './use_streaming_status';

let mockPrepareThrows = false;
let mockActiveTabId = 'logs';
const mockTabKeys: Record<string, string | undefined> = {
  statistics: 'stats-key',
  visualization: 'tab-key',
  finished: 'finished-key',
  logs: undefined,
};

jest.mock('../../../../opensearch_dashboards_react/public', () => ({
  useOpenSearchDashboards: () => ({
    services: {
      tabRegistry: {
        getTab: (id: string) =>
          mockTabKeys[id] ? { prepareQuery: () => mockTabKeys[id] } : { prepareQuery: undefined },
      },
    },
  }),
}));

jest.mock('../../application/utils/state_management/actions/query_actions', () => ({
  defaultPrepareQueryString: () => {
    if (mockPrepareThrows) {
      // Real behaviour: it throws for any language it does not handle, e.g. the initial 'kuery'.
      throw new Error('defaultPrepareQueryString encountered unhandled language: kuery');
    }
    return 'results-key';
  },
}));

const statusMap: Record<string, unknown> = {
  'results-key': { streaming: { isPolling: true, fractionDone: 0.4 } },
  'tab-key': { status: 'ready' },
  'stats-key': { streaming: { isPolling: false, fractionDone: 0.8, aborted: true } },
  'finished-key': { streaming: { isPolling: false, fractionDone: 1 } },
};

jest.mock('react', () => ({
  ...jest.requireActual('react'),
  useMemo: (factory: () => unknown) => factory(),
}));

jest.mock('react-redux', () => ({
  useSelector: (selector: (state: unknown) => unknown) =>
    selector({
      query: { query: 'source=logs', language: 'PPL' },
      queryEditor: { queryStatusMap: statusMap },
      ui: { activeTabId: mockActiveTabId },
    }),
}));

describe('useStreamingStatus', () => {
  beforeEach(() => {
    mockPrepareThrows = false;
  });

  it('follows the results query by default, which is the one that streams', () => {
    const { cacheKey, isPolling } = useStreamingStatus();

    expect(cacheKey).toBe('results-key');
    expect(isPolling).toBe(true);
  });

  it('follows an overridden key, so a consumer can track the query whose numbers it shows', () => {
    // The Statistics and Visualization tabs display a different query; annotating their counts with
    // the results query's progress would describe the wrong query.
    const { cacheKey, streaming, isPolling } = useStreamingStatus('tab-key');

    expect(cacheKey).toBe('tab-key');
    expect(streaming).toBeUndefined();
    expect(isPolling).toBe(false);
  });

  it('reports nothing for a key with no status entry at all', () => {
    expect(useStreamingStatus('absent-key').isPolling).toBe(false);
  });

  it('follows nothing for a null override, rather than falling back to the results query', () => {
    // A tab whose query key failed to resolve must not be annotated with the results query's progress.
    const { cacheKey, streaming, isPolling } = useStreamingStatus(null);

    expect(cacheKey).toBeUndefined();
    expect(streaming).toBeUndefined();
    expect(isPolling).toBe(false);
  });

  it('returns an inert value instead of throwing for an unsupported language', () => {
    mockPrepareThrows = true;

    const { cacheKey, isPolling } = useStreamingStatus();

    expect(cacheKey).toBeUndefined();
    expect(isPolling).toBe(false);
  });
});

describe('usePageStreamingStatus', () => {
  beforeEach(() => {
    mockPrepareThrows = false;
    mockActiveTabId = 'logs';
  });

  it('follows the results query on a tab that runs no query of its own', () => {
    const { cacheKey, isPolling } = usePageStreamingStatus();

    expect(cacheKey).toBe('results-key');
    expect(isPolling).toBe(true);
  });

  it("follows the active tab's query once it has streamed, so its own end state shows", () => {
    // The aggregation was stopped while the results query is still running: the bar and the
    // announcement describe the aggregation the tab shows.
    mockActiveTabId = 'statistics';

    const { cacheKey, streaming, isPolling } = usePageStreamingStatus();

    expect(cacheKey).toBe('stats-key');
    expect(streaming).toEqual(expect.objectContaining({ aborted: true, fractionDone: 0.8 }));
    expect(isPolling).toBe(false);
  });

  it("stays on the tab's query once it finishes, even while the results query still runs", () => {
    // The tab shows the aggregation, so the bar ends with it; Stop stays offered for the rest.
    mockActiveTabId = 'finished';

    const { cacheKey, isPolling } = usePageStreamingStatus();

    expect(cacheKey).toBe('finished-key');
    expect(isPolling).toBe(false);
  });

  it('falls back to the results query when the tab query ran on the standard path', () => {
    mockActiveTabId = 'visualization';

    const { cacheKey, isPolling } = usePageStreamingStatus();

    expect(cacheKey).toBe('results-key');
    expect(isPolling).toBe(true);
  });
});
