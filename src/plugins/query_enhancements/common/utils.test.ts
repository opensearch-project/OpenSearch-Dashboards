/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  fetch,
  formatFieldValue,
  isPPLAggregationQuery,
  isPPLSearchQuery,
  queryEndsWithHead,
  throwFacetError,
} from './utils';
import { EnhancedFetchContext } from './types';
import { Query } from 'src/plugins/data/common';
import { OSD_FIELD_TYPES } from '../../data/common';

describe('formatFieldValue', () => {
  it('formats date values as UTC ISO strings', () => {
    expect(formatFieldValue('2026-10-01 12:34:56.789', OSD_FIELD_TYPES.DATE)).toBe(
      '2026-10-01T12:34:56.789+00:00'
    );
  });

  it.each([null, undefined])('returns %p date values unchanged', (value) => {
    expect(formatFieldValue(value, OSD_FIELD_TYPES.DATE)).toBe(value);
  });

  it('returns non-date values unchanged', () => {
    expect(formatFieldValue('2026-10-01 12:34:56.789', OSD_FIELD_TYPES.STRING)).toBe(
      '2026-10-01 12:34:56.789'
    );
  });
});

describe('throwFacetError', () => {
  it('should throw an error with message from response.data.body.message', () => {
    const response = {
      data: {
        body: {
          message: 'test error message',
        },
        status: '400',
      },
    };

    expect(() => throwFacetError(response)).toThrow();
    try {
      throwFacetError(response);
    } catch (err: any) {
      expect(err.message).toBe('test error message');
      expect(err.name).toBe('400');
      expect(err.status).toBe('400');
    }
  });

  it('should throw an error with message from response.data.body if it is a string', () => {
    const response = {
      data: {
        body: 'string error message',
        status: '500',
      },
    };

    expect(() => throwFacetError(response)).toThrow();
    try {
      throwFacetError(response);
    } catch (err: any) {
      expect(err.message).toBe('string error message');
      expect(err.name).toBe('500');
      expect(err.status).toBe('500');
    }
  });

  it('should throw an error with message from response.data if body is undefined', () => {
    const response = {
      data: {
        message: 'fallback error message',
        status: '404',
      },
    };

    expect(() => throwFacetError(response)).toThrow();
    try {
      throwFacetError(response);
    } catch (err: any) {
      expect(err.message).toBe('"fallback error message"');
      expect(err.name).toBe('404');
      expect(err.status).toBe('404');
    }
  });

  it('should throw an error with message from Error object', () => {
    const error = new Error('error object message');
    const response = {
      data: error,
    };

    expect(() => throwFacetError(response)).toThrow();
    try {
      throwFacetError(response);
    } catch (err: any) {
      expect(err.message).toBe('error object message');
      expect(err.name).toBeUndefined();
      expect(err.status).toBeUndefined();
    }
  });

  it('should throw an error with stringified message if response.data.body is a plain object', () => {
    const response = {
      data: {
        body: { key: 'value' },
        status: '400',
      },
    };

    expect(() => throwFacetError(response)).toThrow();
    try {
      throwFacetError(response);
    } catch (err: any) {
      expect(err.message).toBe('{"key":"value"}');
      expect(err.name).toBe('400');
      expect(err.status).toBe('400');
    }
  });

  it('should throw an error with default message if no valid message is found', () => {
    const response = {
      data: {},
    };

    expect(() => throwFacetError(response)).toThrow();
    try {
      throwFacetError(response);
    } catch (err: any) {
      expect(err.message).toBe('{}');
      expect(err.name).toBeUndefined();
      expect(err.status).toBeUndefined();
    }
  });
});

describe('queryEndsWithHead', () => {
  it('should detect head at end of query', () => {
    expect(queryEndsWithHead('source=t | head 100')).toBe(true);
  });

  it('should return false when head is followed by other commands', () => {
    expect(queryEndsWithHead('source=t | head 100 | fields age')).toBe(false);
    expect(queryEndsWithHead('source=t | head 100 | sort name ASC')).toBe(false);
  });

  it('should detect head at end after other commands', () => {
    expect(queryEndsWithHead('source=t | where age > 20 | head 200')).toBe(true);
  });

  it('should return false when no head is present', () => {
    expect(queryEndsWithHead('source=t | fields age')).toBe(false);
  });

  it('should allow trailing where clause (time-range filter)', () => {
    expect(
      queryEndsWithHead(
        "source=t | head 800 | where timestamp >= '2024-01-01' and timestamp <= '2024-12-31'"
      )
    ).toBe(true);
  });

  it('should return false when head is followed by non-where commands then where', () => {
    expect(
      queryEndsWithHead("source=t | head 800 | sort name ASC | where timestamp >= '2024-01-01'")
    ).toBe(false);
  });

  it('should return false when head is only inside a subquery', () => {
    expect(queryEndsWithHead('source=t | where id in [source=other | head 10] | fields age')).toBe(
      false
    );
  });

  it('should return false for join query with head only in subquery', () => {
    expect(
      queryEndsWithHead(
        'source=state_country | inner join left=a, right=b ON a.name = b.name' +
          ' [source=state_country | sort name | head 3] | sort a.name | fields a.name, a.age'
      )
    ).toBe(false);
  });

  it('should detect head at end of join query', () => {
    expect(
      queryEndsWithHead(
        'source=state_country | inner join left=a, right=b ON a.name = b.name' +
          ' [source=state_country | sort name | head 3] | sort a.name | head 100'
      )
    ).toBe(true);
  });

  it('should be case insensitive', () => {
    expect(queryEndsWithHead('source=t | HEAD 100')).toBe(true);
    expect(queryEndsWithHead('source=t | Head 50')).toBe(true);
  });

  it('should detect head without a number (PPL defaults to 10)', () => {
    expect(queryEndsWithHead('source=t | head')).toBe(true);
  });

  it('should not match field names containing head', () => {
    expect(queryEndsWithHead('source=t | fields header, headline')).toBe(false);
  });

  it('should detect head with extra whitespace', () => {
    expect(queryEndsWithHead('source=t |   head   100')).toBe(true);
  });

  it('should detect head with from offset syntax', () => {
    expect(queryEndsWithHead('source=t | head 1 from 1')).toBe(true);
    expect(queryEndsWithHead('source=t | head 600 from 100')).toBe(true);
  });

  it('should detect head with from offset and trailing where', () => {
    expect(queryEndsWithHead("source=t | head 100 from 50 | where timestamp >= '2024-01-01'")).toBe(
      true
    );
  });
});

describe('isPPLAggregationQuery', () => {
  it.each([
    'source=t | stats count()',
    'source=t | stats count() by span(`@timestamp`, 1h), extension',
    'source=t | timechart span=1h count() by extension',
    'source=t | chart count() over extension',
    'source=t | top 5 extension',
    'source=t | rare extension',
    'source=t | transpose',
    'source=t | xyseries extension bytes clientip',
    'source=t | timewrap 1d',
    'source=t | patterns message mode=aggregation',
    // Listed unconditionally — the default mode is a cluster setting, so the query text alone
    // cannot tell us whether this aggregates.
    'source=t | patterns message',
  ])('should detect aggregating query: %s', (query) => {
    expect(isPPLAggregationQuery(query)).toBe(true);
  });

  it.each([
    'source=t',
    'source=t | fields firstname, lastname',
    'source=t | where age > 20',
    'source=t | sort name ASC | head 100',
    'source=t | eval x = bytes * 2',
    'source=t | dedup extension',
    // Row-preserving: append fields or a summary row, ~one row per document, not bucket-producing.
    'source=t | eventstats avg(bytes) by extension',
    'source=t | addtotals',
    'source=t | addcoltotals',
  ])('should not detect non-aggregating query: %s', (query) => {
    expect(isPPLAggregationQuery(query)).toBe(false);
  });

  it('should be case insensitive', () => {
    expect(isPPLAggregationQuery('source=t | STATS count()')).toBe(true);
    expect(isPPLAggregationQuery('source=t | Stats count()')).toBe(true);
  });

  it('should ignore aggregations inside subquery brackets', () => {
    expect(
      isPPLAggregationQuery('source=t | where id in [source=other | stats count() by id]')
    ).toBe(false);
  });

  it('should still detect an outer aggregation alongside a subquery', () => {
    expect(
      isPPLAggregationQuery(
        'source=t | where id in [source=other | stats count() by id] | stats count() by extension'
      )
    ).toBe(true);
  });

  it('should not match field names containing a command name', () => {
    expect(isPPLAggregationQuery('source=t | fields statsValue, topLevel')).toBe(false);
  });

  it('should not match a bare source query naming a stats index', () => {
    expect(isPPLAggregationQuery('source=stats_index')).toBe(false);
  });
});

describe('isPPLSearchQuery', () => {
  it('should return false if query language is not PPL', () => {
    const query: Query = {
      language: 'lucene',
      query: 'test',
    };

    expect(isPPLSearchQuery(query)).toBe(false);
  });

  it('should return false if query is not string', () => {
    const query: Query = {
      language: 'PPL',
      query: {
        field: 'something',
      },
    };

    expect(isPPLSearchQuery(query)).toBe(false);
  });

  it('should return false if query is not using search command', () => {
    const query: Query = {
      language: 'PPL',
      query: 'test',
    };

    expect(isPPLSearchQuery(query)).toBe(false);
  });

  it('should return true if query is using search command', () => {
    const query: Query = {
      language: 'PPL',
      query: 'source = test | stats count',
    };

    expect(isPPLSearchQuery(query)).toBe(true);

    query.query = 'search source = test | stats count';
    expect(isPPLSearchQuery(query)).toBe(true);
  });

  it.each([
    'index=test | head 1',
    "search level='ERROR' source=test | head 1",
    '/* note */ source=test',
    '\n  source = test',
  ])('should return true for other forms of the search command: %s', (text) => {
    expect(isPPLSearchQuery({ language: 'PPL', query: text })).toBe(true);
  });

  it.each([
    'multisearch [search source=a] [search source=b]',
    'union a, b',
    'describe test',
    '| where a = 1',
    "search level='source=x'",
  ])('should return false for queries that do not open with a search command: %s', (text) => {
    expect(isPPLSearchQuery({ language: 'PPL', query: text })).toBe(false);
  });
});

describe('fetch', () => {
  const createContext = (body?: EnhancedFetchContext['body']) => ({
    http: { fetch: jest.fn().mockResolvedValue({}) } as any,
    path: '/api/enhancements/search/promql',
    body,
  });

  const query: Query = { language: 'PROMQL', query: 'up' };

  it('forwards search options when provided', () => {
    const context = createContext({ options: { maxDataPoints: 500 } });

    fetch(context, query).subscribe();

    expect(JSON.parse(context.http.fetch.mock.calls[0][0].body).options).toEqual({
      maxDataPoints: 500,
    });
  });

  it('omits options when the context has none', () => {
    const context = createContext({ timeRange: { from: 'now-1h', to: 'now' } });

    fetch(context, query).subscribe();

    expect(JSON.parse(context.http.fetch.mock.calls[0][0].body)).not.toHaveProperty('options');
  });

  it('forwards fetchSize when the context has one', () => {
    const context = createContext({ fetchSize: 1000 });

    fetch(context, query).subscribe();

    expect(JSON.parse(context.http.fetch.mock.calls[0][0].body).fetchSize).toBe(1000);
  });

  it('omits fetchSize when the context has none', () => {
    const context = createContext({ timeRange: { from: 'now-1h', to: 'now' } });

    fetch(context, query).subscribe();

    expect(JSON.parse(context.http.fetch.mock.calls[0][0].body)).not.toHaveProperty('fetchSize');
  });
});
