/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useRef, useState } from 'react';
import type { DataView } from '../../../../../../data/common';
import { useOpenSearchDashboards } from '../../../../../../opensearch_dashboards_react/public';
import { ExploreServices } from '../../../../types';

const quote = (name: string) => `\`${name.replace(/`/g, '')}\``;

/** One PPL query counting the values each field holds, in the current time range. */
export const buildPopulatedFieldsQuery = (table: string, fields: string[]): string =>
  `source = ${quote(table)} | stats ${fields
    .map((field, index) => `count(${quote(field)}) as c${index}`)
    .join(', ')}`;

type Counts = ReadonlyMap<string, number>;

/**
 * One count shared by every builder that asks for it. It has its own AbortController, which the
 * last builder to let go of it triggers, so a builder that goes away mid-request does not cancel
 * the answer another is still waiting for.
 */
interface SharedCount {
  at: number;
  promise: Promise<Counts>;
  controller: AbortController;
  subscribers: number;
  settled: boolean;
}

// Counts outlive the builder, which remounts on every Code / Builder toggle.
const CACHE_TTL_MS = 60 * 1000;
const cache = new Map<string, SharedCount>();

/** For tests: the cache is shared by every builder. */
export const clearPopulatedFieldsCache = () => cache.clear();

const isAbort = (error: unknown) => (error as { name?: string } | undefined)?.name === 'AbortError';

/** Drops the counts that are settled and past their time, so the cache holds only what can be used. */
const prune = () => {
  const now = Date.now();
  cache.forEach((entry, key) => {
    if (entry.settled && now - entry.at >= CACHE_TTL_MS) cache.delete(key);
  });
};

const acquire = (key: string, start: (signal: AbortSignal) => Promise<Counts>): SharedCount => {
  const hit = cache.get(key);
  if (hit && (!hit.settled || Date.now() - hit.at < CACHE_TTL_MS)) {
    hit.subscribers += 1;
    return hit;
  }
  prune();
  const controller = new AbortController();
  const entry: SharedCount = {
    at: Date.now(),
    controller,
    subscribers: 1,
    settled: false,
    promise: start(controller.signal),
  };
  entry.promise.then(
    () => {
      entry.settled = true;
    },
    () => {
      entry.settled = true;
      // Only this entry: a newer count under the same key is not a failure to forget.
      if (cache.get(key) === entry) cache.delete(key);
    }
  );
  cache.set(key, entry);
  return entry;
};

const release = (key: string, entry: SharedCount) => {
  entry.subscribers -= 1;
  if (entry.subscribers > 0 || entry.settled) return;
  entry.controller.abort();
  if (cache.get(key) === entry) cache.delete(key);
};

/**
 * How many values each of `fields` holds, for those that hold any. A dataset can map a signal under
 * more than one name (OpenTelemetry renamed `http.status_code` to `http.response.status_code`) and
 * fill only one, and the value suggestions can't say which: they only exist for text fields.
 *
 * `populated` is `undefined` until the answer is in and when it can't be found, so callers treat
 * every name as possible; `failed` says the latter. The count follows the dataset's own data source
 * and time field, and the time range. The last counts for the same dataset and fields are kept while
 * a new count is in flight, so a quick filter does not change shape when the time range moves.
 */
export const usePopulatedFields = (
  dataset: DataView | undefined,
  fields: string[]
): { populated?: Counts; failed: boolean } => {
  const { services } = useOpenSearchDashboards<ExploreServices>();
  const [result, setResult] = useState<{ populated?: Counts; failed: boolean; of?: string }>({
    failed: false,
  });
  // Read when the check runs, so a new services object alone doesn't ask again.
  const servicesRef = useRef(services);
  servicesRef.current = services;
  // The count is for a time range: a change of range asks again. A dependency of the effect only,
  // not of the cache key, which holds the range itself, so a remounted builder finds the same count.
  const [timeVersion, setTimeVersion] = useState(0);
  useEffect(() => {
    const sub = services.data?.query?.timefilter?.timefilter?.getTimeUpdate$?.()?.subscribe(() => {
      setTimeVersion((version) => version + 1);
    });
    return () => sub?.unsubscribe();
  }, [services]);

  const of = `${dataset?.id ?? ''}|${fields.join(',')}`;

  useEffect(() => {
    // Counts for another dataset or list of fields say nothing about this one.
    setResult((previous) => ({
      failed: false,
      of,
      populated: previous.of === of ? previous.populated : undefined,
    }));
    if (!dataset?.title || fields.length === 0) return;
    let cancelled = false;
    let held: { key: string; entry: SharedCount } | undefined;
    const run = async () => {
      try {
        const { data } = servicesRef.current;
        const time = JSON.stringify(data?.query?.timefilter?.timefilter?.getTime?.() ?? {});
        const cacheKey = `${of}|${time}`;
        // The dataset being counted, not whatever the query bar holds, which can lag a switch:
        // it names the data source and the time field the count must follow.
        const queryDataset = await data.dataViews.convertToDataset(dataset);
        const start = async (signal: AbortSignal): Promise<Counts> => {
          const searchSource = await data.search.searchSource.create();
          searchSource.setFields({
            index: dataset,
            query: {
              query: buildPopulatedFieldsQuery(dataset.title, fields),
              language: 'PPL',
              dataset: queryDataset,
            },
          });
          const response = await searchSource.fetch({ abortSignal: signal });
          const row = response?.hits?.hits?.[0]?._source as Record<string, unknown> | undefined;
          if (!row) throw new Error('The count returned no row');
          return new Map(
            fields
              .map((field, index) => [field, Number(row[`c${index}`])] as [string, number])
              .filter(([, n]) => n > 0)
          ) as Counts;
        };
        if (cancelled) return;
        held = { key: cacheKey, entry: acquire(cacheKey, start) };
        let populated: Counts;
        try {
          populated = await held.entry.promise;
        } catch (error) {
          // Only a cancelled count is asked again, once; a real failure is a failure.
          if (cancelled || !isAbort(error)) throw error;
          release(held.key, held.entry);
          held = { key: cacheKey, entry: acquire(cacheKey, start) };
          populated = await held.entry.promise;
        }
        if (!cancelled) setResult({ populated, failed: false, of });
      } catch (error) {
        if (cancelled) return;
        // eslint-disable-next-line no-console
        console.error('Explore: could not check which fields hold data', error);
        setResult({ failed: true, of });
      }
    };
    run();
    return () => {
      cancelled = true;
      if (held) release(held.key, held.entry);
    };
    // `of` stands for the dataset and field list, whose identity changes every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [of, timeVersion]);

  return { populated: result.populated, failed: result.failed };
};
