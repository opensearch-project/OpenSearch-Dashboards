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

// Counts outlive the builder, which remounts on every Code / Builder toggle, and a toggled-away
// builder's request is shared rather than repeated.
const CACHE_TTL_MS = 60 * 1000;
const cache = new Map<string, { at: number; counts: Promise<Counts> }>();

/** For tests: the cache is shared by every builder. */
export const clearPopulatedFieldsCache = () => cache.clear();

/**
 * How many values each of `fields` holds, for those that hold any. A dataset can map a signal under
 * more than one name (OpenTelemetry renamed `http.status_code` to `http.response.status_code`) and
 * fill only one, and the value suggestions can't say which: they only exist for text fields.
 *
 * `populated` is `undefined` until the answer is in and when it can't be found, so callers treat
 * every name as possible; `failed` says the latter. The count follows the dataset's own data source
 * and time field, and the time range, and is cancelled when they change or the builder goes away.
 */
export const usePopulatedFields = (
  dataset: DataView | undefined,
  fields: string[]
): { populated?: Counts; failed: boolean } => {
  const { services } = useOpenSearchDashboards<ExploreServices>();
  const [result, setResult] = useState<{ populated?: Counts; failed: boolean }>({ failed: false });
  // Read when the check runs, so a new services object alone doesn't ask again.
  const servicesRef = useRef(services);
  servicesRef.current = services;
  // The count is for a time range: a change of range asks again.
  const [timeVersion, setTimeVersion] = useState(0);
  useEffect(() => {
    const sub = services.data?.query?.timefilter?.timefilter?.getTimeUpdate$?.()?.subscribe(() => {
      setTimeVersion((version) => version + 1);
    });
    return () => sub?.unsubscribe();
  }, [services]);

  const key = `${dataset?.id ?? ''}|${fields.join(',')}|${timeVersion}`;

  useEffect(() => {
    setResult({ failed: false });
    if (!dataset?.title || fields.length === 0) return;
    const controller = new AbortController();
    const run = async () => {
      try {
        const { data } = servicesRef.current;
        const time = JSON.stringify(data?.query?.timefilter?.timefilter?.getTime?.() ?? {});
        const cacheKey = `${key}|${time}`;
        // The dataset being counted, not whatever the query bar holds, which can lag a switch:
        // it names the data source and the time field the count must follow.
        const queryDataset = await data.dataViews.convertToDataset(dataset);
        const count = (): Promise<Counts> =>
          (async () => {
            const searchSource = await data.search.searchSource.create();
            searchSource.setFields({
              index: dataset,
              query: {
                query: buildPopulatedFieldsQuery(dataset.title, fields),
                language: 'PPL',
                dataset: queryDataset,
              },
            });
            const response = await searchSource.fetch({ abortSignal: controller.signal });
            const row = response?.hits?.hits?.[0]?._source as Record<string, unknown> | undefined;
            if (!row) throw new Error('The count returned no row');
            return new Map(
              fields
                .map((field, index) => [field, Number(row[`c${index}`])] as [string, number])
                .filter(([, n]) => n > 0)
            ) as Counts;
          })();

        const hit = cache.get(cacheKey);
        let populated: Counts;
        if (hit && Date.now() - hit.at < CACHE_TTL_MS) {
          try {
            populated = await hit.counts;
          } catch (error) {
            // Another builder's count was cancelled; this one still wants the answer.
            if (controller.signal.aborted) throw error;
            populated = await count();
          }
        } else {
          const counts = count();
          cache.set(cacheKey, { at: Date.now(), counts });
          // A failed or cancelled count must not be served again.
          counts.catch(() => cache.delete(cacheKey));
          populated = await counts;
        }
        if (!controller.signal.aborted) setResult({ populated, failed: false });
      } catch (error) {
        if (controller.signal.aborted) return;
        // eslint-disable-next-line no-console
        console.error('Explore: could not check which fields hold data', error);
        setResult({ failed: true });
      }
    };
    run();
    return () => controller.abort();
    // `key` stands for the dataset and field list, whose identity changes every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return result;
};
