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

/**
 * How many values each of `fields` holds, for those that hold any. A dataset can map a signal under more than one name (OpenTelemetry
 * renamed `http.status_code` to `http.response.status_code`) and fill only one, and the value
 * suggestions can't say which: they only exist for text fields. `undefined` until the answer is in,
 * and when it can't be found, so callers fall back to treating every field as possible.
 */
export const usePopulatedFields = (
  dataset: DataView | undefined,
  fields: string[]
): ReadonlyMap<string, number> | undefined => {
  const { services } = useOpenSearchDashboards<ExploreServices>();
  // Read when the check runs, so a new services object alone doesn't ask again.
  const servicesRef = useRef(services);
  servicesRef.current = services;
  const [populated, setPopulated] = useState<ReadonlyMap<string, number>>();
  const key = `${dataset?.id ?? ''}|${fields.join(',')}`;

  useEffect(() => {
    setPopulated(undefined);
    if (!dataset?.title || fields.length === 0) return;
    let cancelled = false;
    const run = async () => {
      try {
        const { data } = servicesRef.current;
        const queryDataset = data?.query?.queryString?.getQuery?.()?.dataset;
        const searchSource = await data.search.searchSource.create();
        searchSource.setFields({
          index: dataset,
          query: {
            query: buildPopulatedFieldsQuery(dataset.title, fields),
            language: 'PPL',
            dataset: queryDataset,
          },
        });
        const response = await searchSource.fetch();
        const row = response?.hits?.hits?.[0]?._source as Record<string, unknown> | undefined;
        if (cancelled || !row) return;
        setPopulated(
          new Map(
            fields
              .map((field, index) => [field, Number(row[`c${index}`])] as [string, number])
              .filter(([, count]) => count > 0)
          )
        );
      } catch {
        // Leave it unknown: every name stays on offer.
      }
    };
    run();
    return () => {
      cancelled = true;
    };
    // `key` stands for the dataset and field list, whose identity changes every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return populated;
};
