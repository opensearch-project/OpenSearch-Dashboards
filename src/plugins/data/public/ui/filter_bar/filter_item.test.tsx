/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { render, screen, waitFor } from '@testing-library/react';
import { I18nProvider, injectI18n } from '@osd/i18n/react';
import { FilterItem } from './filter_item';
import { Filter, IIndexPattern } from '../../../common';
import { setIndexPatterns, setQueryService } from '../../services';

const FilterItemWithIntl = injectI18n(FilterItem);

const RESULT_COLUMN_TYPE = 'RESULT_COLUMN_TYPE';
const OTHER_TYPE = 'OTHER_TYPE';

// A data view that lists only `@message`; its type decides whether a filter on another column applies.
const createIndexPattern = (type: string): IIndexPattern => ({
  id: `${type}-view`,
  title: 'logs',
  type,
  fields: [{ name: '@message', type: 'string', filterable: true, aggregatable: false }],
  getFormatterForField: () => ({ convert: (value: unknown) => `formatted ${value}` }) as any,
});

// A phrase filter as the filter manager maps it: its value takes the field's formatter.
const createPhraseFilter = (key: string, value: string, index?: string): Filter => ({
  meta: {
    alias: null,
    disabled: false,
    negate: false,
    index,
    key,
    type: 'phrase',
    params: { query: value },
    value: ((formatter?: { convert: (v: string) => string }) =>
      formatter ? formatter.convert(value) : value) as any,
  },
  query: { match_phrase: { [key]: value } },
});

const renderFilterItem = (filter: Filter, indexPattern: IIndexPattern) => {
  const onUpdate = jest.fn();
  setIndexPatterns({ get: jest.fn().mockResolvedValue(indexPattern) } as any);
  render(
    <I18nProvider>
      <FilterItemWithIntl
        id="0"
        filter={filter}
        indexPatterns={[indexPattern]}
        onUpdate={onUpdate}
        onRemove={jest.fn()}
        uiSettings={{ get: jest.fn() } as any}
      />
    </I18nProvider>
  );
  return { onUpdate };
};

describe('FilterItem', () => {
  beforeEach(() => {
    setQueryService({
      queryString: {
        getDatasetService: () => ({
          getType: (type: string) =>
            type === RESULT_COLUMN_TYPE
              ? { id: type, meta: { supportsResultColumnFilters: true } }
              : { id: type, meta: {} },
        }),
      },
    } as any);
  });

  it('shows a filter on a column its data view lacks when the type supports result column filters', async () => {
    const indexPattern = createIndexPattern(RESULT_COLUMN_TYPE);
    const { onUpdate } = renderFilterItem(
      createPhraseFilter('service', 'payments', indexPattern.id),
      indexPattern
    );

    const badge = await screen.findByTestId(/filter-key-service/);
    expect(badge).toHaveTextContent('service: payments');
    expect(badge.getAttribute('data-test-subj')).toContain('filter-enabled');
    expect(onUpdate).not.toHaveBeenCalled();
  });

  it('treats a filter on a column no data view lists as applicable when the type supports it', async () => {
    const indexPattern = createIndexPattern(RESULT_COLUMN_TYPE);
    renderFilterItem(createPhraseFilter('level', 'ERROR'), indexPattern);

    const badge = await screen.findByTestId(/filter-key-level/);
    expect(badge).toHaveTextContent('level: ERROR');
    expect(badge).not.toHaveTextContent('Warning');
  });

  it('still formats a filter on a field the data view lists', async () => {
    const indexPattern = createIndexPattern(RESULT_COLUMN_TYPE);
    renderFilterItem(createPhraseFilter('@message', 'timeout', indexPattern.id), indexPattern);

    expect(await screen.findByTestId(/filter-key-@message/)).toHaveTextContent(
      '@message: formatted timeout'
    );
  });

  it.each([
    ['query_string', { query_string: { query: 'service:payments' } }],
    ['custom', { match_phrase: { service: 'payments' } }],
  ])(
    'warns about a %s filter on a column no data view lists, also when the type supports result column filters',
    async (type, query) => {
      const indexPattern = createIndexPattern(RESULT_COLUMN_TYPE);
      const filter: Filter = {
        meta: {
          alias: null,
          disabled: false,
          negate: false,
          key: 'service',
          type,
          value: 'service:payments',
        },
        query,
      };
      renderFilterItem(filter, indexPattern);

      const badge = await screen.findByTestId(/filter-key-service/);
      expect(badge.getAttribute('data-test-subj')).toContain('filter-value-warn');
    }
  );

  it('disables a filter on a column its data view lacks for other types, as before', async () => {
    const indexPattern = createIndexPattern(OTHER_TYPE);
    const { onUpdate } = renderFilterItem(
      createPhraseFilter('service', 'payments', indexPattern.id),
      indexPattern
    );

    await waitFor(() => expect(onUpdate).toHaveBeenCalled());
    expect(onUpdate.mock.calls[0][0].meta.disabled).toBe(true);
  });

  it('warns about a filter on a column no data view lists for other types, as before', async () => {
    const indexPattern = createIndexPattern(OTHER_TYPE);
    renderFilterItem(createPhraseFilter('level', 'ERROR'), indexPattern);

    expect(await screen.findByTestId(/filter-key-level/)).toHaveTextContent('level: Warning');
  });
});
