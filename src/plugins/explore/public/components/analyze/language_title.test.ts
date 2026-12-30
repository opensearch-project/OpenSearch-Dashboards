/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { getLanguageTitle } from './language_title';

describe('getLanguageTitle', () => {
  it('reads the title the language is registered with', () => {
    const queryString = { getLanguageService: () => ({ getLanguage: () => ({ title: 'PPL' }) }) };
    expect(getLanguageTitle(queryString, 'ppl')).toBe('PPL');
  });

  it('falls back to the id in capitals for a language with no title, or one that is unknown', () => {
    const noTitle = { getLanguageService: () => ({ getLanguage: () => ({}) }) };
    const unknown = { getLanguageService: () => ({ getLanguage: () => undefined }) };
    expect(getLanguageTitle(noTitle, 'promql')).toBe('PROMQL');
    expect(getLanguageTitle(unknown, 'sql')).toBe('SQL');
  });

  it('falls back when there is no language service, or no language', () => {
    expect(getLanguageTitle({}, 'dql')).toBe('DQL');
    expect(getLanguageTitle({}, undefined)).toBe('');
  });
});
