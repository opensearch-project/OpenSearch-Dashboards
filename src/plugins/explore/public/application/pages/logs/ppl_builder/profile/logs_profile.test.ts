/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { LOGS_PROFILE } from './logs_profile';
import { localizeProfile, resolveFilterPresets } from './resolve';

describe('LOGS_PROFILE', () => {
  it('offers a log count and an error rate, and still has nothing to scope', () => {
    expect(LOGS_PROFILE.measures.map((measure) => measure.id)).toEqual(['count', 'errorRate']);
    expect(LOGS_PROFILE.measures[1].agg.derive?.expression).toBe(
      'if(`severityNumber` >= 17, 100.0, 0.0)'
    );
    expect(LOGS_PROFILE.scopes).toHaveLength(1);
  });

  it('offers level, trace and exception quick filters', () => {
    expect(LOGS_PROFILE.filterPresets.map((preset) => preset.id)).toEqual([
      'errors',
      'warnings',
      'warningsAndAbove',
      'hasTrace',
      'hasException',
      'hasStackTrace',
      'fatal',
      'hideDebug',
      'httpClientErrors',
      'httpServerErrors',
    ]);
  });

  it('tells a level by its text, by another text field, or by its number', () => {
    const errors = LOGS_PROFILE.filterPresets.find((preset) => preset.id === 'errors');
    const condition = errors?.conditions[0];
    expect(condition?.field).toBe('severityText');
    expect(condition?.values).toEqual([
      'ERROR',
      'Error',
      'error',
      'FATAL',
      'Fatal',
      'fatal',
      'CRITICAL',
      'Critical',
      'critical',
    ]);
    expect(condition?.orWith).toEqual([
      { field: ['level', 'log.level'], operator: 'is_one_of', values: condition?.values },
      { field: 'severityNumber', operator: 'is_between', values: ['17', ''] },
    ]);
  });

  it('is offered when any one of the fields exists, and joins the ones that do', () => {
    const resolve = (names: string[]) =>
      resolveFilterPresets(localizeProfile(LOGS_PROFILE, names).filterPresets, names).find(
        (r) => r.preset.id === 'errors'
      );
    // Only the number.
    const number = resolve(['severityNumber'])?.filters[0];
    expect(number).toMatchObject({ field: 'severityNumber', operator: 'is_between' });
    expect(number?.orWith).toBeUndefined();
    // Only a `level` text field.
    const level = resolve(['level'])?.filters[0];
    expect(level).toMatchObject({ field: 'level', operator: 'is_one_of' });
    expect(level?.orWith).toBeUndefined();
    // Text and number: both, in one filter.
    const both = resolve(['severityText', 'severityNumber'])?.filters[0];
    expect(both).toMatchObject({ field: 'severityText', operator: 'is_one_of' });
    expect(both?.orWith?.map((other) => other.field)).toEqual(['severityNumber']);
    // All three, and the collector export's dotted names.
    expect(
      resolve(['severity.text', 'log.level', 'severity.number'])?.filters[0].orWith?.map(
        (other) => other.field
      )
    ).toEqual(['log.level', 'severity.number']);
    // None: off, naming what it needs.
    expect(resolve(['body'])?.missingFields).toBeDefined();
  });

  it('links to a trace only when the id is set: Data Prepper writes an empty string, not null', () => {
    const linked = LOGS_PROFILE.filterPresets.find((preset) => preset.id === 'hasTrace');
    expect(linked?.conditions).toEqual([
      { field: 'traceId', operator: 'exists', values: [] },
      { field: 'traceId', operator: 'is_not', values: [''] },
    ]);
  });

  it('says what an exception filter lacks', () => {
    const names = ['severity.number', 'traceId'];
    const local = localizeProfile(LOGS_PROFILE, names);
    const exception = resolveFilterPresets(local.filterPresets, names).find(
      (r) => r.preset.id === 'hasException'
    );
    expect(exception?.missingFields).toEqual(['attributes.exception.type']);
  });
});

describe('LOGS_PROFILE: the pinned dropdowns and hiding debug', () => {
  it('pins the service and the severity as the data spells it', () => {
    expect(LOGS_PROFILE.pinnedFilters?.map((pinned) => [pinned.id, pinned.field])).toEqual([
      ['service', 'resource.attributes.service.name'],
      ['severity', 'severityText'],
    ]);
  });

  it('hides debug and trace by text that is not them, or a number above them', () => {
    const hide = LOGS_PROFILE.filterPresets.find((preset) => preset.id === 'hideDebug');
    const condition = hide?.conditions[0];
    expect(condition?.operator).toBe('is_not_one_of');
    expect(condition?.values).toContain('DEBUG');
    expect(condition?.orWith?.map((other) => other.operator)).toEqual([
      'is_not_one_of',
      'is_between',
    ]);
    expect(condition?.orWith?.[1].values).toEqual(['9', '']);
  });
});
