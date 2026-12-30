/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { QueryWarning, warningsOfResponse } from '../../../../explore/public';
import { PPLRunner } from './ai_root';

/**
 * Wraps a PPL runner so the partial-result warnings of every query it runs land in `warnings`.
 * Views that run several queries behind one result (sessions, the metrics bar) pass the wrapped
 * runner to every helper, so no query's warning is lost.
 */
export const collectingRunner = <T extends PPLRunner>(base: T, warnings: QueryWarning[]): T =>
  ({
    ...base,
    executeQuery: async (...args: Parameters<PPLRunner['executeQuery']>) => {
      const response = await base.executeQuery(...args);
      warnings.push(...warningsOfResponse(response));
      return response;
    },
  }) as unknown as T;
