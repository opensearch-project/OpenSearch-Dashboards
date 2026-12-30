/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { prependPPLDatasetSource, Query } from '../../../../../../../data/common';
import { QueryWithQueryAsString } from '../../types';

/**
 * Adds "source = <dataset>" clause to PPL query if not present
 * Also handles backtick escaping for INDEXES and INDEX_PATTERN dataset types
 *
 * A query that opens with a command naming its own data (`source=`/`index=` search, `multisearch`,
 * `union`, `graphLookup`, `describe`, `show`) is sent as written, minus an optional leading `|`,
 * so it runs exactly as it does through the PPL API (see `prependPPLDatasetSource`).
 */
export const addPPLSourceClause = (query: Query): QueryWithQueryAsString => {
  // Temporarily adding backticks to dataset type INDEXES or INDEX_PATTERNS to until these two issues are resolved:
  // https://github.com/opensearch-project/sql/issues/4444
  // https://github.com/opensearch-project/sql/issues/4445
  const quoteIdentifiers =
    !!query.dataset && ['INDEXES', 'INDEX_PATTERN'].includes(query.dataset.type);
  return {
    ...query,
    query: prependPPLDatasetSource(typeof query.query === 'string' ? query.query : '', {
      title: query.dataset?.title || '',
      quoteIdentifiers,
    }),
  };
};
