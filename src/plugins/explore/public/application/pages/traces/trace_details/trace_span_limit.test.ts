/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { getTraceSpanLimit } from './trace_span_limit';
import { DEFAULT_TRACE_SPAN_LIMIT, TRACE_SPAN_LIMIT_SETTING } from '../../../../../common';

describe('getTraceSpanLimit', () => {
  const settings = (value: unknown) => ({ get: jest.fn(() => value) as any });

  it('returns the configured limit', () => {
    const uiSettings = settings(5000);
    expect(getTraceSpanLimit(uiSettings)).toBe(5000);
    expect(uiSettings.get).toHaveBeenCalledWith(TRACE_SPAN_LIMIT_SETTING, DEFAULT_TRACE_SPAN_LIMIT);
  });

  it('accepts a numeric string', () => {
    expect(getTraceSpanLimit(settings('2000'))).toBe(2000);
  });

  it.each([undefined, null, 0, -5, 1.5, 'abc'])('falls back to the default for %p', (value) => {
    expect(getTraceSpanLimit(settings(value))).toBe(DEFAULT_TRACE_SPAN_LIMIT);
  });

  it('falls back to the default without uiSettings', () => {
    expect(getTraceSpanLimit(undefined)).toBe(DEFAULT_TRACE_SPAN_LIMIT);
  });
});
