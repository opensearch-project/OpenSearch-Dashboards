/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { LOGS_PROFILE } from './logs_profile';
import { localizeProfile, resolveFilterPresets } from './resolve';

describe('LOGS_PROFILE', () => {
  const fields = ['severityNumber', 'severityText', 'body', 'traceId', 'attributes.exception.type'];

  it('keeps the general aggregation list and has nothing to scope', () => {
    expect(LOGS_PROFILE.measures).toEqual([]);
    expect(LOGS_PROFILE.scopes).toHaveLength(1);
  });

  it('offers level, trace and exception quick filters', () => {
    expect(LOGS_PROFILE.filterPresets.map((preset) => preset.id)).toEqual([
      'errors',
      'warnings',
      'warningsAndAbove',
      'hasTrace',
      'hasException',
    ]);
  });

  it('takes errors as severity 17 up to and including fatal, warnings as 13 to 16', () => {
    const byId = (id: string) => LOGS_PROFILE.filterPresets.find((preset) => preset.id === id);
    expect(byId('errors')?.conditions[0].values).toEqual(['17', '25']);
    expect(byId('warnings')?.conditions[0].values).toEqual(['13', '17']);
  });

  it('finds the severity under the name a dataset uses, and says what an exception filter lacks', () => {
    const local = localizeProfile(LOGS_PROFILE, ['severity.number', 'traceId']);
    const resolved = resolveFilterPresets(local.filterPresets, ['severity.number', 'traceId']);
    const errors = resolved.find((r) => r.preset.id === 'errors');
    expect(errors?.filters[0].field).toBe('severity.number');
    const exception = resolved.find((r) => r.preset.id === 'hasException');
    expect(exception?.missingFields).toEqual(['attributes.exception.type']);
    expect(fields).toContain('severityNumber');
  });
});
