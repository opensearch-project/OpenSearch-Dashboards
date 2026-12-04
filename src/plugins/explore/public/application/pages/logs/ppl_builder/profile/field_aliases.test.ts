/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { FIELD_ALIAS_SETS, resolveFieldName, resolveFieldNamesIn } from './field_aliases';

const fields = (...names: string[]) => new Set(names);

describe('field aliases', () => {
  it('lists only names a query can use, not places a value sits in a row', () => {
    FIELD_ALIAS_SETS.flat().forEach((name) => {
      expect(name).not.toMatch(/^(_source|fields|tags)\./);
    });
  });

  it('keeps the Data Prepper names with an @ or a span. prefix, which PPL takes in backticks', () => {
    const set = FIELD_ALIAS_SETS.find(
      (names) => names[0] === 'attributes.http.response.status_code'
    );
    expect(set).toContain('span.attributes.http@status_code');
    expect(
      resolveFieldName(
        'attributes.http.response.status_code',
        fields('span.attributes.http@status_code')
      )
    ).toBe('span.attributes.http@status_code');
  });

  it('does not take a text status or a microsecond duration for the numeric status and nanoseconds', () => {
    const status = FIELD_ALIAS_SETS.find((names) => names[0] === 'status.code');
    expect(status).not.toContain('otel.status_code');
    const duration = FIELD_ALIAS_SETS.find((names) => names[0] === 'durationInNanos');
    expect(duration).not.toContain('duration');
    expect(duration).toContain('durationNanos');
  });

  it('keeps the name a dataset has', () => {
    expect(
      resolveFieldName(
        'resource.attributes.service.name',
        fields('resource.attributes.service.name', 'serviceName')
      )
    ).toBe('resource.attributes.service.name');
  });

  it('uses the name a Data Prepper index has for the service', () => {
    expect(resolveFieldName('resource.attributes.service.name', fields('serviceName'))).toBe(
      'serviceName'
    );
  });

  it('uses the legacy HTTP status name when only that is there', () => {
    expect(
      resolveFieldName(
        'attributes.http.response.status_code',
        fields('attributes.http.status_code')
      )
    ).toBe('attributes.http.status_code');
  });

  it('leaves a name no alias covers, and a name the dataset lacks entirely', () => {
    expect(resolveFieldName('attributes.gen_ai.agent.name', fields('x'))).toBe(
      'attributes.gen_ai.agent.name'
    );
    expect(resolveFieldName('traceId', fields('other'))).toBe('traceId');
  });

  describe('resolveFieldNamesIn', () => {
    it('respells the names in an expression', () => {
      expect(resolveFieldNamesIn('if(`status.code` = 2, 1, 0)', fields('statusCode'))).toBe(
        'if(`statusCode` = 2, 1, 0)'
      );
      expect(resolveFieldNamesIn('durationInNanos / 1000000.0', fields('duration_in_nanos'))).toBe(
        'duration_in_nanos / 1000000.0'
      );
    });

    it('does not touch a name inside a longer one', () => {
      expect(resolveFieldNamesIn('x.status.code + 1', fields('statusCode'))).toBe(
        'x.status.code + 1'
      );
      expect(resolveFieldNamesIn('status.codes', fields('statusCode'))).toBe('status.codes');
    });

    it('leaves text alone when the dataset has the profile names', () => {
      expect(resolveFieldNamesIn('`status.code` = 2', fields('status.code'))).toBe(
        '`status.code` = 2'
      );
    });
  });
});
