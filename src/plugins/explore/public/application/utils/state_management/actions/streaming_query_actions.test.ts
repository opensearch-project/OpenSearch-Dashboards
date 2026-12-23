/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { FakeStreamEngine } from '../../streaming/fake_stream_engine';
import { PPLStreamJobNotFoundError } from '../../streaming/ppl_stream_errors';
import { clearResultsByKey, setResults } from '../slices';
import { setIndividualQueryStatus } from '../slices/query_editor/query_editor_slice';
import {
  executeStreamingQuery,
  isStreamUnavailable,
  STREAMING_POLL_INTERVAL_MS,
} from './streaming_query_actions';

const mockSubmit = jest.fn();
const mockPoll = jest.fn();
const mockCancel = jest.fn().mockResolvedValue(undefined);

jest.mock('../../streaming/ppl_stream_service', () => ({
  PPLStreamService: jest.fn().mockImplementation(() => ({
    submit: (...args: unknown[]) => mockSubmit(...args),
    poll: (...args: unknown[]) => mockPoll(...args),
    cancel: (...args: unknown[]) => mockCancel(...args),
  })),
  PPLStreamJobNotFoundError: jest.requireActual('../../streaming/ppl_stream_errors')
    .PPLStreamJobNotFoundError,
}));

// The thunk resolves the PPL language formatter to render date values as the non-streaming path
// does, so the mock has to supply the language service.
const pplFormatter = jest.fn((value: any) => value);
const services = {
  http: {},
  // The thunk reads the partial-results and long-numerals settings to forward them to the engine.
  uiSettings: { get: jest.fn((_key: string, fallback?: unknown) => fallback) },
  queryProfilingEnabled: false,
  data: {
    query: {
      queryString: {
        getLanguageService: () => ({
          getLanguage: () => ({ fields: { formatter: pplFormatter } }),
        }),
      },
    },
  },
} as any;

const snapshot = (overrides: Record<string, any> = {}) => ({
  status: 'RUNNING',
  schema: [
    { name: '@timestamp', type: 'timestamp' },
    { name: 'event_id', type: 'int' },
  ],
  datarows: [],
  size: 0,
  total: 0,
  ...overrides,
});

/** Runs the thunk, advancing fake timers so the poll loop progresses without real waiting. */
const run = async (args: Record<string, unknown> = {}) => {
  const dispatched: any[] = [];
  // Annotated because the mock references itself for thunk actions, which otherwise infers as any.
  const dispatch: jest.Mock = jest.fn((action: any) => {
    dispatched.push(action);
    return typeof action === 'function' ? action(dispatch, () => ({})) : action;
  });

  const thunk = executeStreamingQuery({
    services,
    cacheKey: 'ck',
    queryString: 'source=logs | fields @timestamp, event_id | head 10',
    ...args,
  } as any);

  const promise = thunk(dispatch, () => ({}) as any, undefined);
  // Let submit resolve, then release each poll interval in turn.
  for (let i = 0; i < 12; i++) {
    await Promise.resolve();
    jest.advanceTimersByTime(STREAMING_POLL_INTERVAL_MS);
    await Promise.resolve();
  }
  // createAsyncThunk resolves with the fulfilled or rejected action rather than rejecting, so the
  // action is what callers inspect.
  const action = await promise;

  const results = dispatched.filter((a) => a?.type === setResults.type).map((a) => a.payload);
  const statuses = dispatched
    .filter((a) => a?.type === setIndividualQueryStatus.type)
    .map((a) => a.payload);
  return { action, results, statuses, dispatched };
};

/** How the http client reports a connection that never got a response. */
const networkError = () =>
  Object.assign(new TypeError('Failed to fetch'), { request: { url: '/api/job' } });

describe('executeStreamingQuery', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    mockSubmit.mockReset();
    mockPoll.mockReset();
    mockCancel.mockClear();
  });

  afterEach(() => jest.useRealTimers());

  it('renders once and never polls when the query completes on the fast path', async () => {
    mockSubmit.mockResolvedValue(
      snapshot({ status: 'SUCCEEDED', datarows: [['2026-09-15 10:00:00', 1]], size: 1, total: 1 })
    );

    const { results, statuses } = await run();

    expect(mockPoll).not.toHaveBeenCalled();
    expect(results).toHaveLength(1);
    expect(results[0].results.hits.hits).toHaveLength(1);
    expect(statuses[statuses.length - 1].status.status).toBe('ready');
  });

  it('reports a FAILED fast-path result as an error, not an empty success', async () => {
    mockSubmit.mockResolvedValue(
      snapshot({ status: 'FAILED', error: { type: 'E', reason: 'boom', details: 'd' } })
    );

    const { statuses } = await run();
    const final = statuses[statuses.length - 1].status;

    expect(mockPoll).not.toHaveBeenCalled();
    expect(final.status).toBe('error');
    expect(final.error?.message.reason).toBe('boom');
  });

  it('reports a CANCELLED fast-path result as stopped, not an empty success', async () => {
    mockSubmit.mockResolvedValue(snapshot({ status: 'CANCELLED' }));

    const { results, statuses } = await run();
    const final = statuses[statuses.length - 1].status;

    // Cancelled before any snapshot was published, so it finalises as stopped with no rendered result.
    expect(mockPoll).not.toHaveBeenCalled();
    expect(results).toHaveLength(0);
    expect(final.streaming).toBeUndefined();
  });

  it('replaces the rows with each snapshot, which carries every row found so far', async () => {
    const rows = (n: number) => [...Array(n).keys()].map((i) => ['2026-09-15 10:00:00', i]);
    mockSubmit.mockResolvedValue(snapshot({ id: 'job-1' }));
    mockPoll
      .mockResolvedValueOnce(snapshot({ id: 'job-1', datarows: rows(2), size: 2, total: 2 }))
      .mockResolvedValueOnce(
        snapshot({ id: 'job-1', status: 'SUCCEEDED', datarows: rows(5), size: 5, total: 5 })
      );

    const { results } = await run();

    const hits = results[results.length - 1].results.hits.hits;
    expect(hits.map((h: any) => h._source.event_id)).toEqual([0, 1, 2, 3, 4]);
  });

  // A query that falls back to the legacy engine drops the rows it has sent and returns none until
  // it finishes.
  it('clears the rows shown when a running snapshot drops them', async () => {
    const rows = (n: number) => [...Array(n).keys()].map((i) => ['2026-09-15 10:00:00', i]);
    mockSubmit.mockResolvedValue(snapshot({ id: 'job-1', datarows: rows(3), size: 3, total: 3 }));
    mockPoll
      .mockResolvedValueOnce(snapshot({ id: 'job-1' }))
      .mockResolvedValueOnce(
        snapshot({ id: 'job-1', status: 'SUCCEEDED', datarows: rows(2), size: 2, total: 2 })
      );

    const { results } = await run();

    expect(results.map((r) => r.results.hits.hits.length)).toEqual([3, 0, 2]);
  });

  it('reports the total the engine found, not the rows held', async () => {
    mockSubmit.mockResolvedValue(snapshot({ id: 'job-1' }));
    mockPoll.mockResolvedValueOnce(
      snapshot({
        id: 'job-1',
        status: 'SUCCEEDED',
        datarows: [['2026-09-15 10:00:00', 1]],
        size: 1,
        total: 480954,
      })
    );

    const { results, statuses } = await run();

    expect(results[results.length - 1].results.hits.total).toBe(480954);
    const streaming = statuses[statuses.length - 1].status.streaming;
    expect(streaming.total).toBe(480954);
    expect(streaming.rowsFetched).toBe(1);
  });

  it('absorbs every snapshot, since values can change while total and size do not', async () => {
    // A histogram keeps 25 buckets throughout while the counts inside them move, so a snapshot must
    // not be skipped on an unchanged total/size.
    mockSubmit.mockResolvedValue(snapshot({ id: 'job-1' }));
    mockPoll
      .mockResolvedValueOnce(
        snapshot({
          id: 'job-1',
          datarows: [['2026-09-15 10:00:00', 1]],
          size: 1,
          total: 1,
        })
      )
      .mockResolvedValueOnce(
        snapshot({
          id: 'job-1',
          status: 'SUCCEEDED',
          datarows: [['2026-09-15 10:00:00', 999]],
          size: 1,
          total: 1,
        })
      );

    const { results } = await run();
    const finalHits = results[results.length - 1].results.hits.hits;
    // The second snapshot's value must win despite identical total/size.
    expect(finalHits[0]._source.event_id).toBe(999);
  });

  // Each sleep() attaches an abort listener (named onAbort) to the run-lifetime signal; { once: true }
  // only detaches on fire, so without explicit removal every poll would leak one. Assert every
  // sleep listener that was added is also removed. Other code may register its own abort listeners,
  // so this filters to sleep's by function name rather than requiring all listeners to balance.
  it('does not leak sleep abort listeners across poll iterations', async () => {
    const origAdd = AbortSignal.prototype.addEventListener;
    const origRemove = AbortSignal.prototype.removeEventListener;
    const isSleepListener = (l: unknown) => typeof l === 'function' && l.name === 'onAbort';
    const added: unknown[] = [];
    const removed: unknown[] = [];
    const addSpy = jest
      .spyOn(AbortSignal.prototype, 'addEventListener')
      .mockImplementation(function (this: AbortSignal, type: any, listener: any, options: any) {
        if (type === 'abort' && isSleepListener(listener)) added.push(listener);
        return origAdd.call(this, type, listener, options);
      });
    const removeSpy = jest
      .spyOn(AbortSignal.prototype, 'removeEventListener')
      .mockImplementation(function (this: AbortSignal, type: any, listener: any, options: any) {
        if (type === 'abort' && isSleepListener(listener)) removed.push(listener);
        return origRemove.call(this, type, listener, options);
      });

    try {
      mockSubmit.mockResolvedValue(snapshot({ id: 'job-1' }));
      // Several running polls, then terminate, so the loop calls sleep() repeatedly.
      mockPoll
        .mockResolvedValueOnce(snapshot({ id: 'job-1', status: 'RUNNING' }))
        .mockResolvedValueOnce(snapshot({ id: 'job-1', status: 'RUNNING' }))
        .mockResolvedValueOnce(snapshot({ id: 'job-1', status: 'RUNNING' }))
        .mockResolvedValue(snapshot({ id: 'job-1', status: 'SUCCEEDED', total: 0, size: 0 }));

      const dispatch: jest.Mock = jest.fn((action: any) =>
        typeof action === 'function' ? action(dispatch, () => ({})) : action
      );
      const promise = executeStreamingQuery({
        services,
        cacheKey: 'ck',
        queryString: 'source=logs',
      } as any)(dispatch, () => ({}) as any, undefined);
      // Async advance settles each poll before the next timer, so every iteration sleeps.
      await jest.advanceTimersByTimeAsync(10 * STREAMING_POLL_INTERVAL_MS);
      await promise;

      // At least a few sleeps ran, and every listener they added was also removed.
      expect(added.length).toBeGreaterThan(1);
      expect(removed).toEqual(added);
    } finally {
      addSpy.mockRestore();
      removeSpy.mockRestore();
    }
  });

  // `total` plateaus as soon as the engine finishes scanning, so gating on its growth stranded the
  // client on its first page and silently discarded the rest.
  it('does not double-count a repeated snapshot', async () => {
    mockSubmit.mockResolvedValue(snapshot({ id: 'job-1' }));
    const repeated = snapshot({
      id: 'job-1',
      datarows: [['2026-09-15 10:00:00', 1]],
      size: 1,
      total: 1,
    });
    mockPoll
      .mockResolvedValueOnce(repeated)
      .mockResolvedValueOnce(repeated)
      .mockResolvedValueOnce({ ...repeated, status: 'SUCCEEDED' });

    const { results } = await run();

    // The repeated snapshot must not double-count its rows.
    expect(results[results.length - 1].results.hits.hits).toHaveLength(1);
  });

  it('clamps fractionDone so it cannot move backwards', async () => {
    mockSubmit.mockResolvedValue(snapshot({ id: 'job-1' }));
    mockPoll
      .mockResolvedValueOnce(snapshot({ id: 'job-1', progress: { fraction_done: 0.42 } }))
      .mockResolvedValueOnce(snapshot({ id: 'job-1', progress: { fraction_done: -1 } }))
      .mockResolvedValueOnce(
        snapshot({ id: 'job-1', status: 'SUCCEEDED', progress: { fraction_done: 1 } })
      );

    const { statuses } = await run();
    const fractions = statuses
      .map((s) => s.status.streaming?.fractionDone)
      .filter((f) => f != null);

    expect(Math.min(...fractions.slice(1))).toBeGreaterThanOrEqual(0.42);
    expect(fractions[fractions.length - 1]).toBe(1);
  });

  describe('with a histogram counted from the rows', () => {
    const HOUR = 3_600_000;
    const histogram = () => ({
      cacheKey: 'histogram:ck',
      aggId: '2',
      timeFieldName: '@timestamp',
      bucketStart: (ms: number) => Math.floor(ms / HOUR) * HOUR,
    });
    const rowsAt = (...times: string[]) => times.map((t, i) => [t, i] as [string, number]);
    const forHistogram = (r: { results: any[]; statuses: any[] }) => ({
      results: r.results.filter((x) => x.cacheKey === 'histogram:ck'),
      statuses: r.statuses.filter((x) => x.cacheKey === 'histogram:ck').map((x) => x.status.status),
    });
    const counts = (result: any) =>
      result.results.aggregations['2'].buckets.map((b: any) => b.doc_count);

    it('publishes buckets that grow with the rows, under the histogram key', async () => {
      const first = rowsAt('2026-09-14 19:10:00', '2026-09-14 20:20:00');
      const all = [...first, ...rowsAt('2026-09-14 20:40:00', '2026-09-14 21:05:00')];
      mockSubmit.mockResolvedValue(snapshot({ id: 'job-1', datarows: first }));
      mockPoll.mockResolvedValue(snapshot({ id: 'job-1', status: 'SUCCEEDED', datarows: all }));

      const run1 = forHistogram(await run({ histogram: histogram() }));

      expect(run1.results.map(counts)).toEqual([
        [1, 1],
        [1, 2, 1],
      ]);
      const last = run1.results[run1.results.length - 1].results;
      expect(last.aggregations['2'].buckets[0].key).toBe(Date.UTC(2026, 8, 14, 19));
      // hits.total must be non-zero or the chart renders nothing.
      expect(last.hits.total).toBe(4);
      expect(run1.statuses[0]).toBe('loading');
      expect(run1.statuses[run1.statuses.length - 1]).toBe('ready');
    });

    it('counts from the start again when the rows are replaced rather than extended', async () => {
      mockSubmit.mockResolvedValue(
        snapshot({ id: 'job-1', datarows: rowsAt('2026-09-14 19:10:00', '2026-09-14 19:20:00') })
      );
      mockPoll.mockResolvedValue(
        snapshot({ id: 'job-1', status: 'SUCCEEDED', datarows: rowsAt('2026-09-14 22:00:00') })
      );

      const { results } = forHistogram(await run({ histogram: histogram() }));

      expect(results.map(counts)).toEqual([[2], [1]]);
    });

    // At the start of a run, an empty set would blank the previous run's chart.
    it('publishes nothing before the first row', async () => {
      mockSubmit.mockResolvedValue(snapshot({ id: 'job-1' }));
      mockPoll
        .mockResolvedValueOnce(snapshot({ id: 'job-1' }))
        .mockResolvedValueOnce(
          snapshot({ id: 'job-1', status: 'SUCCEEDED', datarows: rowsAt('2026-09-14 19:10:00') })
        );

      const { results } = forHistogram(await run({ histogram: histogram() }));

      expect(results.map(counts)).toEqual([[1]]);
    });

    // The backend drops a query's rows when it falls back to the legacy engine.
    it('clears the buckets shown when the rows are dropped', async () => {
      mockSubmit.mockResolvedValue(
        snapshot({ id: 'job-1', datarows: rowsAt('2026-09-14 19:10:00') })
      );
      mockPoll
        .mockResolvedValueOnce(snapshot({ id: 'job-1' }))
        .mockResolvedValueOnce(
          snapshot({ id: 'job-1', status: 'SUCCEEDED', datarows: rowsAt('2026-09-14 19:10:00') })
        );

      const { results } = forHistogram(await run({ histogram: histogram() }));

      expect(results.map(counts)).toEqual([[1], [], [1]]);
    });

    // Clearing the key lets the chart read the histogram query instead.
    it('clears its key once and stops counting when the rows carry no time field', async () => {
      const noTime = {
        schema: [{ name: 'event_id', type: 'int' }],
        datarows: [[1], [2]],
      };
      mockSubmit.mockResolvedValue(snapshot({ id: 'job-1', ...noTime }));
      mockPoll.mockResolvedValue(snapshot({ id: 'job-1', status: 'SUCCEEDED', ...noTime }));

      const r = await run({ histogram: histogram() });
      const h = forHistogram(r);

      expect(h.results).toHaveLength(0);
      // Only the claim before submit.
      expect(h.statuses).toEqual(['loading']);
      const cleared = r.dispatched.filter(
        (a: any) => a?.type === clearResultsByKey.type && a.payload === 'histogram:ck'
      );
      expect(cleared).toHaveLength(1);
    });

    it('reports the failure on the histogram key too', async () => {
      mockSubmit.mockResolvedValue(
        snapshot({ id: 'job-1', datarows: rowsAt('2026-09-14 19:10:00') })
      );
      mockPoll.mockResolvedValue({
        id: 'job-1',
        status: 'FAILED',
        error: { type: 'SemanticCheckException', reason: 'bad field' },
      });

      const r = forHistogram(await run({ histogram: histogram() }));

      expect(r.statuses[r.statuses.length - 1]).toBe('error');
    });
  });

  it('leaves aggregations alone when no histogram is configured', async () => {
    mockSubmit.mockResolvedValue(snapshot({ id: 'job-1' }));
    mockPoll.mockResolvedValue(snapshot({ id: 'job-1', status: 'SUCCEEDED' }));

    const { results } = await run();
    expect(results[results.length - 1].results.aggregations).toBeUndefined();
  });

  it('marks the result incomplete when the job is lost after rows are shown', async () => {
    mockSubmit.mockResolvedValue(
      snapshot({ id: 'job-1', datarows: [['2026-09-15 10:00:00', 1]], size: 1, total: 1 })
    );
    mockPoll.mockRejectedValue(new PPLStreamJobNotFoundError('job-1'));

    const { statuses } = await run();
    const final = statuses[statuses.length - 1].status;

    expect(final.status).toBe('ready');
    expect(final.streaming).toMatchObject({ isPolling: false, interrupted: true });
    expect(final.streaming?.aborted).toBe(false);
    expect(statuses.every((s: any) => !s.status.streaming?.runningResult)).toBe(true);
  });

  it('falls back when the job is lost before any row is shown, without releasing it', async () => {
    mockSubmit.mockResolvedValue(snapshot({ id: 'job-1' }));
    mockPoll.mockRejectedValue(new PPLStreamJobNotFoundError('job-1'));

    const { action } = await run();

    expect(isStreamUnavailable(action)).toBe(true);
    expect(mockCancel).not.toHaveBeenCalled();
  });

  it('stays LOADING while polling and marks isPolling so partial rows are still rendered', async () => {
    // `isPolling`, not a premature READY, is what tells bottom_right_container to render partial
    // results instead of the loading spinner. READY must continue to mean "finished".
    mockSubmit.mockResolvedValue(snapshot({ id: 'job-1' }));
    mockPoll
      .mockResolvedValueOnce(
        snapshot({
          id: 'job-1',
          datarows: [['2026-09-15 10:00:00', 1]],
          size: 1,
          total: 500000,
        })
      )
      .mockResolvedValueOnce(
        snapshot({
          id: 'job-1',
          status: 'SUCCEEDED',
          datarows: [
            ['2026-09-15 10:00:00', 1],
            ['2026-09-15 10:01:00', 2],
          ],
          size: 2,
          total: 500000,
        })
      );

    const { statuses } = await run();
    const inFlight = statuses.filter((s) => s.status.streaming?.isPolling === true);

    expect(inFlight.length).toBeGreaterThan(0);
    // Honest status: the query has not finished, so it is never reported as READY mid-flight.
    expect(inFlight.every((s) => s.status.status === 'loading')).toBe(true);
    // Rows are present despite LOADING, which is exactly the case the gate must let through.
    expect(inFlight.some((s) => (s.status.streaming?.rowsFetched ?? 0) > 0)).toBe(true);
    // Only the terminal snapshot is READY.
    expect(statuses[statuses.length - 1].status.status).toBe('ready');
    expect(statuses[statuses.length - 1].status.streaming?.isPolling).toBe(false);
  });

  it('reports LOADING before any rows arrive', async () => {
    mockSubmit.mockResolvedValue(snapshot({ id: 'job-1' }));
    mockPoll.mockResolvedValue(snapshot({ id: 'job-1', status: 'SUCCEEDED' }));

    const { statuses } = await run();
    expect(statuses[0].status.status).toBe('loading');
  });

  it('marks polling false once terminal so the UI can stop the spinner', async () => {
    mockSubmit.mockResolvedValue(snapshot({ id: 'job-1' }));
    mockPoll.mockResolvedValue(snapshot({ id: 'job-1', status: 'SUCCEEDED' }));

    const { statuses } = await run();
    const streamingStates = statuses
      .map((s) => s.status.streaming?.isPolling)
      .filter((v) => v !== undefined);

    expect(streamingStates[0]).toBe(true);
    expect(streamingStates[streamingStates.length - 1]).toBe(false);
  });

  it('marks polling false when the user aborts, so the timer and bar stop', async () => {
    // Regression: the abort path returned without dispatching, leaving isPolling true forever —
    // the elapsed timer kept ticking and the progress bar stayed frozen at its last value.
    mockSubmit.mockResolvedValue(
      snapshot({
        id: 'job-1',
        datarows: [['2026-09-15 10:00:00', 1]],
        size: 1,
        total: 900,
      })
    );
    const abortError = new Error('aborted');
    abortError.name = 'AbortError';
    mockPoll.mockRejectedValue(abortError);

    const { statuses } = await run();
    const final = statuses[statuses.length - 1].status;

    expect(final.streaming?.isPolling).toBe(false);
    expect(final.status).toBe('ready');
    // The counts already shown are preserved rather than reset.
    expect(final.streaming?.total).toBe(900);
  });

  it('releases the job when the user aborts so the engine stops work', async () => {
    mockSubmit.mockResolvedValue(snapshot({ id: 'job-1' }));
    const abortError = new Error('aborted');
    abortError.name = 'AbortError';
    mockPoll.mockRejectedValue(abortError);

    await run();

    expect(mockCancel).toHaveBeenCalledWith('job-1', undefined);
  });

  it('preserves the final counts when the job has expired', async () => {
    mockSubmit.mockResolvedValue(
      snapshot({
        id: 'job-1',
        datarows: [['2026-09-15 10:00:00', 1]],
        size: 1,
        total: 42,
      })
    );
    mockPoll.mockRejectedValue(new PPLStreamJobNotFoundError('job-1'));

    const { statuses } = await run();
    const final = statuses[statuses.length - 1].status;

    expect(final.streaming?.isPolling).toBe(false);
    expect(final.streaming?.total).toBe(42);
  });

  it('reports ERROR when the engine fails the job, rather than READY', async () => {
    // `isPolling` is false once polling stops, so a terminal FAILED snapshot would otherwise be
    // published as a successful result.
    mockSubmit.mockResolvedValue(snapshot({ id: 'job-1' }));
    mockPoll.mockResolvedValue(snapshot({ id: 'job-1', status: 'FAILED' }));

    const { statuses } = await run();
    const final = statuses[statuses.length - 1].status;

    expect(final.status).toBe('error');
    expect(final.streaming?.isPolling).toBe(false);
    expect(final.error?.message.reason).toMatch(/failed/i);
  });

  // The backend attaches the cause to the failed snapshot; it must reach the status rather than
  // being replaced by a generic message, since the Traces charts read its type and details.
  it('surfaces the cause the backend reported for a failed job', async () => {
    mockSubmit.mockResolvedValue(snapshot({ id: 'job-1' }));
    mockPoll.mockResolvedValue(
      snapshot({
        id: 'job-1',
        status: 'FAILED',
        error: {
          type: 'SemanticCheckException',
          reason: 'Invalid Query',
          details: "can't resolve Symbol(namespace=FIELD_NAME, name=status.code) in type env",
        },
      })
    );

    const { statuses } = await run();
    const final = statuses[statuses.length - 1].status;

    expect(final.error?.message.type).toBe('SemanticCheckException');
    expect(final.error?.message.reason).toBe('Invalid Query');
    expect(final.error?.message.details).toContain("can't resolve Symbol");
  });

  // A FAILED body has `error` and no rows, so reading it as a snapshot must not throw or publish.
  it('reports a job that fails after rendering rows as an error', async () => {
    mockSubmit.mockResolvedValue(
      snapshot({ id: 'job-1', datarows: [['2026-09-15 10:00:00', 1]], size: 1, total: 1 })
    );
    mockPoll.mockResolvedValue({
      status: 'FAILED',
      progress: { fraction_done: 0.3 },
      error: { type: 'IllegalArgumentException', reason: 'boom', code: 'FIELD_NOT_FOUND' },
    });

    const { results, statuses } = await run();
    const final = statuses[statuses.length - 1].status;

    expect(results).toHaveLength(1);
    expect(final.status).toBe('error');
    expect(final.error?.message.reason).toBe('boom');
  });

  it('treats a job cancelled elsewhere as stopped, keeping what was rendered', async () => {
    mockSubmit.mockResolvedValue(
      snapshot({
        id: 'job-1',
        datarows: [['2026-09-15 10:00:00', 1]],
        size: 1,
        total: 7,
      })
    );
    mockPoll.mockResolvedValue(snapshot({ id: 'job-1', status: 'CANCELLED' }));

    const { statuses } = await run();
    const final = statuses[statuses.length - 1].status;

    expect(final.streaming?.isPolling).toBe(false);
    expect(final.streaming?.aborted).toBe(true);
    expect(final.streaming?.total).toBe(7);
  });

  it('keeps the rendered rows and marks the result incomplete when polling keeps failing', async () => {
    mockSubmit.mockResolvedValue(
      snapshot({ id: 'job-1', total: 1, datarows: [['2026-09-15 10:00:00', 1]] })
    );
    mockPoll.mockRejectedValue(networkError());

    const { action, results, statuses } = await run();
    const final = statuses[statuses.length - 1]?.status;

    // Re-running on the non-streaming path would replace the rows already shown.
    expect(isStreamUnavailable(action)).toBe(false);
    expect(final?.status).toBe('ready');
    expect(final?.streaming).toMatchObject({ isPolling: false, interrupted: true });
    expect(statuses.some((s: any) => s.status?.status === 'error')).toBe(false);
    expect(results[results.length - 1].results.hits.hits).toHaveLength(1);
    // The first poll plus one per retry delay.
    expect(mockPoll).toHaveBeenCalledTimes(4);
    expect(mockCancel).toHaveBeenCalledWith('job-1', undefined);
  });

  it.each([
    ['a dropped connection', networkError()],
    ['a 5xx', { body: { statusCode: 503 } }],
  ])('retries %s and carries on', async (_, failure) => {
    mockSubmit.mockResolvedValue(snapshot({ id: 'job-1' }));
    mockPoll
      .mockRejectedValueOnce(failure)
      .mockResolvedValue(snapshot({ id: 'job-1', status: 'SUCCEEDED', total: 0 }));

    const { statuses } = await run();
    const final = statuses[statuses.length - 1]?.status;

    expect(mockPoll).toHaveBeenCalledTimes(2);
    expect(final?.status).toBe('ready');
    expect(final?.streaming?.interrupted).toBeUndefined();
  });

  it('waits longer before each retry', async () => {
    mockSubmit.mockResolvedValue(snapshot({ id: 'job-1' }));
    mockPoll.mockRejectedValue(networkError());
    const dispatch: jest.Mock = jest.fn((action: any) =>
      typeof action === 'function' ? action(dispatch, () => ({})) : action
    );
    const promise = executeStreamingQuery({
      services,
      cacheKey: 'ck',
      queryString: 'source=logs',
    } as any)(dispatch, () => ({}) as any, undefined);

    await jest.advanceTimersByTimeAsync(STREAMING_POLL_INTERVAL_MS);
    expect(mockPoll).toHaveBeenCalledTimes(1);
    for (const [delay, polls] of [
      [1_000, 2],
      [2_000, 3],
      [4_000, 4],
    ]) {
      await jest.advanceTimersByTimeAsync(delay - 1);
      expect(mockPoll).toHaveBeenCalledTimes(polls - 1);
      await jest.advanceTimersByTimeAsync(1);
      expect(mockPoll).toHaveBeenCalledTimes(polls);
    }
    await promise;
  });

  describe('onFirstRows', () => {
    const rowsSnap = (overrides: Record<string, unknown>) =>
      snapshot({ datarows: [['2026-09-15 10:00:00', 1]], total: 1, size: 1, ...overrides });

    it('fires once, when the first rows are published', async () => {
      const onFirstRows = jest.fn();
      mockSubmit.mockResolvedValue(snapshot({ id: 'job-1' }));
      mockPoll
        .mockResolvedValueOnce(rowsSnap({ id: 'job-1' }))
        .mockResolvedValueOnce(rowsSnap({ id: 'job-1' }))
        .mockResolvedValue(rowsSnap({ id: 'job-1', status: 'SUCCEEDED' }));

      await run({ onFirstRows });

      expect(onFirstRows).toHaveBeenCalledTimes(1);
    });

    it('does not fire for a run that returns no rows', async () => {
      const onFirstRows = jest.fn();
      mockSubmit.mockResolvedValue(snapshot({ id: 'job-1' }));
      mockPoll.mockResolvedValue(snapshot({ id: 'job-1', status: 'SUCCEEDED' }));

      await run({ onFirstRows });

      expect(onFirstRows).not.toHaveBeenCalled();
    });
  });

  it('polls with only the job id, its data source and the long-numerals flag', async () => {
    mockSubmit.mockResolvedValue(snapshot({ id: 'job-1' }));
    mockPoll.mockResolvedValue(snapshot({ id: 'job-1', status: 'SUCCEEDED' }));

    await run({ dataSourceId: 'ds-1' });

    const { signal, ...args } = mockPoll.mock.calls[0][0];
    expect(args).toEqual({ id: 'job-1', dataSourceId: 'ds-1', withLongNumeralsSupport: false });
    expect(signal).toBeInstanceOf(AbortSignal);
  });

  it('follows a slow poll at once but never starts two polls within the interval', async () => {
    const starts: number[] = [];
    const t0 = Date.now();
    const respond = (ms: number, snap: object) => () => {
      starts.push(Date.now() - t0);
      return new Promise((resolve) => setTimeout(() => resolve(snap), ms));
    };
    mockSubmit.mockResolvedValue(snapshot({ id: 'job-1' }));
    mockPoll
      .mockImplementationOnce(respond(5_000, snapshot({ id: 'job-1' })))
      .mockImplementationOnce(respond(0, snapshot({ id: 'job-1' })))
      .mockImplementation(respond(0, snapshot({ id: 'job-1', status: 'SUCCEEDED' })));
    const dispatch: jest.Mock = jest.fn((action: any) =>
      typeof action === 'function' ? action(dispatch, () => ({})) : action
    );

    const promise = executeStreamingQuery({
      services,
      cacheKey: 'ck',
      queryString: 'source=logs',
    } as any)(dispatch, () => ({}) as any, undefined);
    await jest.advanceTimersByTimeAsync(10_000);
    await promise;

    // A large result can take seconds to come back; the next poll follows it without a further
    // wait, and the quick one after that still waits the interval.
    expect(starts).toEqual([1_000, 6_000, 7_000]);
  });

  it('keeps polling while the tab is hidden', async () => {
    const hiddenSpy = jest.spyOn(document, 'hidden', 'get').mockReturnValue(true);
    mockSubmit.mockResolvedValue(snapshot({ id: 'job-1' }));
    mockPoll
      .mockResolvedValueOnce(snapshot({ id: 'job-1' }))
      .mockResolvedValue(snapshot({ id: 'job-1', status: 'SUCCEEDED' }));

    const { statuses } = await run();
    hiddenSpy.mockRestore();

    expect(mockPoll).toHaveBeenCalledTimes(2);
    expect(statuses[statuses.length - 1]?.status?.streaming?.interrupted).toBeFalsy();
  });

  // A malformed response or a bug of ours has no status either, but fails the same way on retry.
  it('does not retry an error that never reached the network layer', async () => {
    mockSubmit.mockResolvedValue(
      snapshot({ id: 'job-1', datarows: [['2026-09-15 10:00:00', 1]], size: 1, total: 1 })
    );
    mockPoll.mockRejectedValue(new SyntaxError('Unexpected token < in JSON'));

    const { statuses } = await run();

    expect(mockPoll).toHaveBeenCalledTimes(1);
    expect(statuses[statuses.length - 1]?.status?.streaming?.interrupted).toBe(true);
  });

  it('does not retry a client error, which would fail again', async () => {
    mockSubmit.mockResolvedValue(
      snapshot({ id: 'job-1', datarows: [['2026-09-15 10:00:00', 1]], size: 1, total: 1 })
    );
    mockPoll.mockRejectedValue({ response: { status: 400 } });

    const { statuses } = await run();

    expect(mockPoll).toHaveBeenCalledTimes(1);
    expect(statuses[statuses.length - 1]?.status?.streaming?.interrupted).toBe(true);
  });

  // Unlike other 4xx it says nothing about the request, only that the cluster wants fewer of them.
  it('backs off and retries a 429 rather than giving up on the job', async () => {
    mockSubmit.mockResolvedValue(snapshot({ id: 'job-1' }));
    mockPoll
      .mockRejectedValueOnce({ response: { status: 429 } })
      .mockResolvedValue(snapshot({ id: 'job-1', status: 'SUCCEEDED' }));

    const { statuses } = await run();
    const final = statuses[statuses.length - 1]?.status;

    expect(mockPoll).toHaveBeenCalledTimes(2);
    expect(final?.status).toBe('ready');
    expect(final?.streaming?.interrupted).toBeUndefined();
  });

  it('treats an abort during a retry as a stop, not a failure', async () => {
    const abortError = new Error('aborted');
    abortError.name = 'AbortError';
    mockSubmit.mockResolvedValue(snapshot({ id: 'job-1' }));
    mockPoll.mockRejectedValueOnce(networkError()).mockRejectedValue(abortError);

    const { statuses } = await run();
    const final = statuses[statuses.length - 1]?.status;

    // Retrying the abort would hold Stop for the whole backoff.
    expect(mockPoll).toHaveBeenCalledTimes(2);
    expect(final?.streaming).toMatchObject({ aborted: true });
    expect(final?.streaming?.interrupted).toBeUndefined();
    expect(mockCancel).toHaveBeenCalledWith('job-1', undefined);
  });

  it('releases the job when the engine reports it failed', async () => {
    mockSubmit.mockResolvedValue(snapshot({ id: 'job-1' }));
    mockPoll.mockResolvedValue(snapshot({ id: 'job-1', status: 'FAILED' }));

    await run();

    expect(mockCancel).toHaveBeenCalledWith('job-1', undefined);
  });

  describe('when nothing was ever rendered', () => {
    // An engine without the async PPL API only reveals itself when the submit fails. Nothing is on
    // screen at that point, so the caller re-runs on the non-streaming path instead of showing an
    // error, and this run must not report one.
    it('reports the run as unavailable when the submit fails', async () => {
      mockSubmit.mockRejectedValue(new Error('no handler found for uri [/_plugins/_ppl]'));

      const { action } = await run();

      expect(isStreamUnavailable(action)).toBe(true);
      expect((action as { error: { message: string } }).error.message).toBe(
        'no handler found for uri [/_plugins/_ppl]'
      );
    });

    it('does not report an error status, which the fallback would have to clear', async () => {
      mockSubmit.mockRejectedValue(new Error('no handler'));

      const { statuses } = await run();

      expect(statuses.some((s: any) => s.status?.status === 'error')).toBe(false);
    });

    // The cluster is at its job limit; the standard path needs no job, so it still answers.
    it('falls back when the cluster refuses a new job', async () => {
      mockSubmit.mockRejectedValue({ response: { status: 429 }, body: { statusCode: 429 } });

      const { action, statuses } = await run();

      expect(isStreamUnavailable(action)).toBe(true);
      expect(statuses.some((s: any) => s.status?.status === 'error')).toBe(false);
    });

    // A user allowed to submit but not to fetch gets a job id, then 403 on every poll.
    it('falls back when polling is refused before any row is shown', async () => {
      mockSubmit.mockResolvedValue(snapshot({ id: 'job-1' }));
      mockPoll.mockRejectedValue({ response: { status: 403 }, body: { statusCode: 403 } });

      const { action } = await run();

      expect(isStreamUnavailable(action)).toBe(true);
      expect(mockCancel).toHaveBeenCalledWith('job-1', undefined);
    });

    // A superseded run must stay silent: its successor owns the cache key.
    it('does not claim unavailability when the run is no longer current', async () => {
      mockSubmit.mockRejectedValue(new Error('no handler'));

      const { action } = await run({ isCurrent: () => false });

      expect(isStreamUnavailable(action)).toBe(false);
    });
  });

  describe('engine request fields', () => {
    // The synchronous path sends these, so a streamed query has to as well or it is planned and
    // reported differently from the same query run without streaming.
    // The rerun action behind the warning banner has to win over the setting for that one run.
    it('asks the engine to profile only when profiling is enabled', async () => {
      mockSubmit.mockResolvedValue(snapshot({ status: 'SUCCEEDED' }));

      await run();
      expect(mockSubmit).toHaveBeenCalledWith(expect.objectContaining({ profile: false }));

      services.queryProfilingEnabled = true;
      mockSubmit.mockClear();
      await run();
      expect(mockSubmit).toHaveBeenCalledWith(expect.objectContaining({ profile: true }));
      services.queryProfilingEnabled = false;
    });

    it('requests long-numeral parsing when the setting is on, on submit and on every poll', async () => {
      services.uiSettings.get.mockImplementation((key: string) =>
        key === 'data:withLongNumerals' ? true : undefined
      );
      mockSubmit.mockResolvedValue(snapshot({ id: 'job-1' }));
      mockPoll.mockResolvedValue(snapshot({ id: 'job-1', status: 'SUCCEEDED' }));

      await run();

      expect(mockSubmit).toHaveBeenCalledWith(
        expect.objectContaining({ withLongNumeralsSupport: true })
      );
      expect(mockPoll).toHaveBeenCalledWith(
        expect.objectContaining({ withLongNumeralsSupport: true })
      );
    });
  });

  // Until this key reports LOADING, a faster sibling completing makes the overall status READY and
  // overall_status_middleware clears hasUserInitiatedQuery, which hides Stop for the whole run.
  it('reports LOADING for its cache key before awaiting submit', async () => {
    let resolveSubmit: (v: any) => void = () => {};
    mockSubmit.mockReturnValue(new Promise((r) => (resolveSubmit = r)));

    const dispatched: any[] = [];
    const dispatch: jest.Mock = jest.fn((action: any) => {
      dispatched.push(action);
      return typeof action === 'function' ? action(dispatch, () => ({})) : action;
    });
    const thunk = executeStreamingQuery({
      services,
      cacheKey: 'ck',
      queryString: 'source=logs',
    } as any);
    const promise = thunk(dispatch, () => ({}) as any, undefined);
    await Promise.resolve();
    await Promise.resolve();

    const first = dispatched.find((a) => a?.type === setIndividualQueryStatus.type);
    expect(first?.payload).toMatchObject({ cacheKey: 'ck', status: { status: 'loading' } });

    resolveSubmit(snapshot({ status: 'SUCCEEDED' }));
    jest.advanceTimersByTime(STREAMING_POLL_INTERVAL_MS);
    await promise;
  });

  // The LOADING claim is guarded by isCurrent so a superseded run cannot report over its successor.
  // Its caller must therefore register this run's token before dispatch; otherwise isCurrent sees a
  // prior run and this claim is skipped, and the key never reports LOADING.
  it('suppresses the LOADING claim when the run is already superseded', async () => {
    let resolveSubmit: (v: any) => void = () => {};
    mockSubmit.mockReturnValue(new Promise((r) => (resolveSubmit = r)));

    const dispatched: any[] = [];
    const dispatch: jest.Mock = jest.fn((action: any) => {
      dispatched.push(action);
      return typeof action === 'function' ? action(dispatch, () => ({})) : action;
    });
    const thunk = executeStreamingQuery({
      services,
      cacheKey: 'ck',
      queryString: 'source=logs',
      isCurrent: () => false,
    } as any);
    const promise = thunk(dispatch, () => ({}) as any, undefined);
    await Promise.resolve();
    await Promise.resolve();

    const loading = dispatched.find(
      (a) => a?.type === setIndividualQueryStatus.type && a.payload?.status?.status === 'loading'
    );
    expect(loading).toBeUndefined();

    resolveSubmit(snapshot({ status: 'SUCCEEDED' }));
    jest.advanceTimersByTime(STREAMING_POLL_INTERVAL_MS);
    await promise;
  });

  it('leaves a completed result unmarked', async () => {
    mockSubmit.mockResolvedValue(snapshot({ id: 'job-1' }));
    mockPoll.mockResolvedValue(snapshot({ id: 'job-1', status: 'SUCCEEDED', total: 0 }));

    const { statuses } = await run();

    expect(statuses[statuses.length - 1].status.streaming?.interrupted).toBeUndefined();
  });

  it('releases the job once it completes, instead of leaving it to keep_alive', async () => {
    // Rows are held client-side from that point, so the retained result is pure heap cost.
    mockSubmit.mockResolvedValue(snapshot({ id: 'job-1' }));
    mockPoll.mockResolvedValue(snapshot({ id: 'job-1', status: 'SUCCEEDED', total: 3 }));

    await run();

    expect(mockCancel).toHaveBeenCalledWith('job-1', undefined);
  });

  it('still reports the completed result when releasing the job fails', async () => {
    mockSubmit.mockResolvedValue(snapshot({ id: 'job-1' }));
    mockPoll.mockResolvedValue(snapshot({ id: 'job-1', status: 'SUCCEEDED', total: 3 }));
    mockCancel.mockRejectedValueOnce(new Error('already gone'));

    const { statuses } = await run();

    expect(statuses[statuses.length - 1].status.status).toBe('ready');
  });
});

// An aggregation's running values are recomputed on every poll and replaced by the final ones, so
// they are never left on screen as an answer.
describe('executeStreamingQuery with a running result', () => {
  const running = () =>
    snapshot({
      id: 'job-1',
      schema: [{ name: 'sum', type: 'bigint' }],
      datarows: [[938641603]],
      size: 1,
      total: 1,
    });
  const aborted = () => Object.assign(new Error('aborted'), { name: 'AbortError' });
  const cleared = (dispatched: any[]) =>
    dispatched.some((a) => a?.type === clearResultsByKey.type && a.payload === 'ck');

  const runWith = async () => {
    const dispatched: any[] = [];
    const dispatch: jest.Mock = jest.fn((action: any) => {
      dispatched.push(action);
      return action;
    });
    const promise = executeStreamingQuery({
      services,
      cacheKey: 'ck',
      queryString: 'source=logs | stats sum(bytes)',
      runningResult: true,
    } as any)(dispatch, () => ({}) as any, undefined);
    for (let i = 0; i < 12; i++) {
      await Promise.resolve();
      jest.advanceTimersByTime(STREAMING_POLL_INTERVAL_MS);
      await Promise.resolve();
    }
    return { action: await promise, dispatched };
  };

  beforeEach(() => {
    jest.useFakeTimers();
    mockSubmit.mockReset();
    mockPoll.mockReset();
    mockCancel.mockClear();
  });

  afterEach(() => jest.useRealTimers());

  it('marks its streaming status as a running result', async () => {
    mockSubmit.mockResolvedValue(running());
    mockPoll.mockRejectedValue(aborted());

    const { dispatched } = await runWith();
    const first = dispatched.find(
      (a) => a?.type === setIndividualQueryStatus.type && a.payload.status.streaming
    );

    expect(first.payload.status.streaming).toMatchObject({ isPolling: true, runningResult: true });
  });

  it('clears the running values when stopped, keeping the stopped state', async () => {
    mockSubmit.mockResolvedValue(running());
    mockPoll.mockRejectedValue(aborted());

    const { dispatched } = await runWith();
    const statuses = dispatched.filter((a) => a?.type === setIndividualQueryStatus.type);
    const final = statuses[statuses.length - 1].payload.status;

    expect(cleared(dispatched)).toBe(true);
    expect(final.streaming).toMatchObject({ isPolling: false, aborted: true });
    expect(mockCancel).toHaveBeenCalledWith('job-1', undefined);
  });

  it('re-runs on the standard path when polling keeps failing, instead of keeping the values', async () => {
    mockSubmit.mockResolvedValue(running());
    mockPoll.mockRejectedValue(networkError());

    const { action, dispatched } = await runWith();

    expect(isStreamUnavailable(action)).toBe(true);
    expect(cleared(dispatched)).toBe(true);
  });

  it('clears the running values when the job fails', async () => {
    mockSubmit.mockResolvedValue(running());
    mockPoll.mockResolvedValue(snapshot({ id: 'job-1', status: 'FAILED', error: { reason: 'x' } }));

    const { dispatched } = await runWith();

    expect(cleared(dispatched)).toBe(true);
  });

  it('keeps the final result', async () => {
    mockSubmit.mockResolvedValue(running());
    mockPoll.mockResolvedValue(
      snapshot({
        id: 'job-1',
        status: 'SUCCEEDED',
        schema: [{ name: 'sum', type: 'bigint' }],
        datarows: [[2252427317]],
        size: 1,
        total: 1,
      })
    );

    const { dispatched } = await runWith();
    const results = dispatched.filter((a) => a?.type === setResults.type);

    expect(cleared(dispatched)).toBe(false);
    expect(results[results.length - 1].payload.results.hits.hits[0]._source).toEqual({
      sum: 2252427317,
    });
  });
});

describe('executeStreamingQuery against a stateful engine', () => {
  // Per-call mocks cannot express a result that grows across polls, which is where most streaming
  // bugs found in manual testing lived. Driving the real thunk against a stateful engine covers the
  // lifecycle end to end.
  const drive = async (engine: FakeStreamEngine, args: Record<string, unknown> = {}) => {
    mockSubmit.mockImplementation((...a: unknown[]) => engine.submit(...(a as [])));
    mockPoll.mockImplementation((a: any) => engine.poll(a));
    mockCancel.mockImplementation((...a: unknown[]) => engine.cancel(...(a as [])));
    return run(args);
  };

  beforeEach(() => {
    jest.useFakeTimers();
  });

  it('ends with every row the engine found, in order', async () => {
    const engine = new FakeStreamEngine({ totalRows: 40, commitPerPoll: 10 });

    const { results } = await drive(engine);

    const hits = results[results.length - 1].results.hits.hits;
    expect(hits).toHaveLength(40);
    // Each row carries its index, so a dropped or repeated row is visible here.
    expect(hits.map((h: any) => h._source.event_id)).toEqual([...Array(40).keys()]);
  });

  it('keeps the rows it holds when the user stops mid-run', async () => {
    const engine = new FakeStreamEngine({ totalRows: 1_000, commitPerPoll: 10 });
    const abortError = new Error('aborted');
    abortError.name = 'AbortError';
    let polls = 0;
    mockSubmit.mockImplementation((...a: unknown[]) => engine.submit(...(a as [])));
    // Two snapshots arrive, then the user presses Stop.
    mockPoll.mockImplementation((a: any) => {
      if (++polls > 2) return Promise.reject(abortError);
      return engine.poll(a);
    });
    mockCancel.mockImplementation((...a: unknown[]) => engine.cancel(...(a as [])));

    const { results, statuses } = await run();

    // The rows already on screen stay on screen; Stop is not a reset.
    const finalHits = results[results.length - 1].results.hits.hits;
    expect(finalHits.length).toBeGreaterThan(0);
    expect(finalHits.map((h: any) => h._source.event_id)).toEqual([
      ...Array(finalHits.length).keys(),
    ]);
    const final = statuses[statuses.length - 1].status;
    expect(final.streaming.aborted).toBe(true);
    expect(final.streaming.isPolling).toBe(false);
    expect(final.streaming.rowsFetched).toBe(finalHits.length);
  });

  it('renders the single snapshot of a query that finishes inside the submit window', async () => {
    const engine = new FakeStreamEngine({ totalRows: 5, commitPerPoll: 5, completeOnSubmit: true });

    const { results } = await drive(engine);

    expect(engine.poll).not.toHaveBeenCalled();
    expect(results[results.length - 1].results.hits.hits).toHaveLength(5);
  });

  // The accumulator reads the formatter through a provider, because it is constructed before the
  // language service is consulted. An identity-function mock would pass whether or not the provider
  // ever delivers it, so assert the formatter's own output reaches the rendered rows.
  // An abort can land while a poll is in flight rather than during a sleep, in which case the poll
  // resolves, its rows publish, and the loop exits on its own condition instead of throwing. That
  // path still has to report the run as aborted and release the job.
  it('reports and releases an abort that lands between iterations', async () => {
    const engine = new FakeStreamEngine({ totalRows: 1_000, commitPerPoll: 10 });
    mockSubmit.mockImplementation((...a: unknown[]) => engine.submit(...(a as [])));
    mockCancel.mockClear();

    const dispatched: any[] = [];
    const dispatch: jest.Mock = jest.fn((action: any) => {
      dispatched.push(action);
      return typeof action === 'function' ? action(dispatch, () => ({})) : action;
    });
    const thunk = executeStreamingQuery({
      services,
      cacheKey: 'ck',
      queryString: 'source=logs',
    } as any);
    const promise: any = thunk(dispatch, () => ({}) as any, undefined);

    // The mock ignores the signal, so aborting mid-poll lets it resolve and the loop exits on its
    // own condition.
    mockPoll.mockImplementation(async (a: any) => {
      promise.abort();
      return engine.poll(a);
    });

    for (let i = 0; i < 4; i++) {
      await Promise.resolve();
      jest.advanceTimersByTime(STREAMING_POLL_INTERVAL_MS);
      await Promise.resolve();
    }
    await promise;

    const final = dispatched.filter((a) => a?.type === setIndividualQueryStatus.type).pop()
      .payload.status;
    expect(final.streaming.isPolling).toBe(false);
    expect(final.streaming.aborted).toBe(true);
    expect(mockCancel).toHaveBeenCalledTimes(1);
  });

  it('renders date values through the PPL formatter', async () => {
    const engine = new FakeStreamEngine({ totalRows: 10, commitPerPoll: 10 });
    pplFormatter.mockImplementation((value: any) =>
      typeof value === 'string' && value.startsWith('2026-') ? `FORMATTED:${value}` : value
    );

    const { results } = await drive(engine);

    const hits = results[results.length - 1].results.hits.hits;
    expect(hits.length).toBeGreaterThan(0);
    expect(hits[0]._source['@timestamp']).toMatch(/^FORMATTED:2026-/);
    expect(pplFormatter).toHaveBeenCalled();
  });

  it('reports the engine total while holding only the rows it fetched', async () => {
    const engine = new FakeStreamEngine({ totalRows: 40, commitPerPoll: 10 });

    const { results, statuses } = await drive(engine);

    expect(results[results.length - 1].results.hits.total).toBe(40);
    expect(statuses[statuses.length - 1].status.streaming.total).toBe(40);
  });
});
