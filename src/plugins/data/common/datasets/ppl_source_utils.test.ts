/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  extractPPLSourceIndex,
  getPPLSourceTimeFieldChecker,
  isPPLMultisearchQuery,
  pplSourceDiffersFromDataset,
  PPLSourceTimeFieldChecker,
  stripLeadingPipeBeforeFirstCommand,
} from './ppl_source_utils';

describe('extractPPLSourceIndex', () => {
  it('extracts a plain source index', () => {
    expect(extractPPLSourceIndex('source=my_index | head 10')).toBe('my_index');
  });

  it('tolerates whitespace around =', () => {
    expect(extractPPLSourceIndex('source = my_index')).toBe('my_index');
  });

  it('strips backticks and quotes', () => {
    expect(extractPPLSourceIndex('source=`my_index`')).toBe('my_index');
    expect(extractPPLSourceIndex("source='my_index'")).toBe('my_index');
    expect(extractPPLSourceIndex('source="my_index"')).toBe('my_index');
  });

  it('is case-insensitive on the keyword', () => {
    expect(extractPPLSourceIndex('SOURCE=my_index')).toBe('my_index');
  });

  it('keeps a cross-cluster prefix', () => {
    expect(extractPPLSourceIndex('source=remote:logs | head 1')).toBe('remote:logs');
  });

  it('returns undefined when there is no source=', () => {
    expect(extractPPLSourceIndex('search field=1')).toBeUndefined();
    expect(extractPPLSourceIndex('')).toBeUndefined();
  });

  it('reads only the first source=', () => {
    expect(extractPPLSourceIndex('source=first | join source=second')).toBe('first');
  });

  it('returns undefined for a multisearch query', () => {
    expect(
      extractPPLSourceIndex('multisearch [search source=logs-*] [search source=b]')
    ).toBeUndefined();
    expect(extractPPLSourceIndex('| multisearch [search source=logs-*]')).toBeUndefined();
  });

  it('stops at a closing bracket', () => {
    expect(extractPPLSourceIndex('source=main | join [search source=lookup-*] on id')).toBe('main');
    expect(extractPPLSourceIndex('search source=logs-*]')).toBe('logs-*');
  });

  it('reads index=, the synonym of source=', () => {
    expect(extractPPLSourceIndex('index=my_index | head 1')).toBe('my_index');
    expect(extractPPLSourceIndex("search level='x' index=`my_index`")).toBe('my_index');
  });

  it('does not read a field that merely ends in source', () => {
    expect(extractPPLSourceIndex('log.source=1 source=my_index')).toBe('my_index');
  });
});

describe('stripLeadingPipeBeforeFirstCommand', () => {
  it('drops a leading pipe before commands that must open the query', () => {
    expect(stripLeadingPipeBeforeFirstCommand('| source=logs | head 1')).toBe(
      'source=logs | head 1'
    );
    expect(stripLeadingPipeBeforeFirstCommand('  |  search source=logs')).toBe(
      'search source=logs'
    );
    expect(stripLeadingPipeBeforeFirstCommand('| describe logs')).toBe('describe logs');
    expect(stripLeadingPipeBeforeFirstCommand('| show datasources')).toBe('show datasources');
    expect(stripLeadingPipeBeforeFirstCommand('| multisearch [search source=a]')).toBe(
      'multisearch [search source=a]'
    );
  });

  it('matches describe and show followed by a tab or the end of the query', () => {
    expect(stripLeadingPipeBeforeFirstCommand('|describe\tlogs')).toBe('describe\tlogs');
    expect(stripLeadingPipeBeforeFirstCommand('| show')).toBe('show');
  });

  it('keeps the pipe when the query continues from the dataset', () => {
    expect(stripLeadingPipeBeforeFirstCommand('| where source="prod"')).toBe(
      '| where source="prod"'
    );
    expect(stripLeadingPipeBeforeFirstCommand('| multisearchable=true')).toBe(
      '| multisearchable=true'
    );
    expect(stripLeadingPipeBeforeFirstCommand('| describe_field=1')).toBe('| describe_field=1');
  });
});

describe('isPPLMultisearchQuery', () => {
  it('detects multisearch with or without a leading pipe, case-insensitively', () => {
    expect(isPPLMultisearchQuery('multisearch [search source=a]')).toBe(true);
    expect(isPPLMultisearchQuery('  | MULTISEARCH [search source=a]')).toBe(true);
  });

  it('is false for other queries', () => {
    expect(isPPLMultisearchQuery('source=logs | multisearch')).toBe(false);
    expect(isPPLMultisearchQuery('| multisearchable=true')).toBe(false);
    expect(isPPLMultisearchQuery('')).toBe(false);
  });
});

describe('PPLSourceTimeFieldChecker checkCoveredSource', () => {
  const dataset = { title: 'logs-*', timeFieldName: '@timestamp', dataSource: { id: 'ds' } };

  it('skips the lookup for a covered source by default, as before', async () => {
    const resolve = jest.fn(async () => [{ name: 'key' }]);
    const checker = new PPLSourceTimeFieldChecker(resolve);
    await expect(checker.sourceLacksTimeField('source=logs-lookup', dataset)).resolves.toBe(false);
    expect(resolve).not.toHaveBeenCalled();
  });

  it('looks a covered source up when asked, and answers from its fields', async () => {
    const resolve = jest.fn(async (pattern: string) =>
      pattern === 'logs-lookup' ? [{ name: 'key' }] : [{ name: '@timestamp' }]
    );
    const checker = new PPLSourceTimeFieldChecker(resolve);
    const opts = { checkCoveredSource: true };
    await expect(
      checker.sourceLacksTimeField('search source=logs-lookup', dataset, opts)
    ).resolves.toBe(true);
    await expect(checker.sourceLacksTimeField('search source=logs-a', dataset, opts)).resolves.toBe(
      false
    );
    expect(resolve).toHaveBeenCalledWith('logs-lookup', 'ds');
    expect(checker.peek('search source=logs-lookup', dataset, opts)).toBe(true);
  });

  it('still needs a source and a dataset time field', async () => {
    const resolve = jest.fn(async () => []);
    const checker = new PPLSourceTimeFieldChecker(resolve);
    const opts = { checkCoveredSource: true };
    await expect(checker.sourceLacksTimeField('where a = 1', dataset, opts)).resolves.toBe(false);
    await expect(checker.sourceLacksTimeField('source=x', { title: 'x' }, opts)).resolves.toBe(
      false
    );
    expect(resolve).not.toHaveBeenCalled();
  });
});

describe('pplSourceDiffersFromDataset', () => {
  it('is false for an exact match', () => {
    expect(pplSourceDiffersFromDataset('source=request_logs', 'request_logs')).toBe(false);
  });

  it('is false when the source is covered by a wildcard title', () => {
    expect(pplSourceDiffersFromDataset('source=request_logs', 'request_logs*')).toBe(false);
    expect(pplSourceDiffersFromDataset('source=logs-2026.10', 'logs-*')).toBe(false);
    expect(pplSourceDiffersFromDataset('source=logs-a-prod', 'logs-*-prod')).toBe(false);
  });

  it('is false when the source is the wildcard title itself', () => {
    expect(pplSourceDiffersFromDataset('source = logs-* | stats count()', 'logs-*')).toBe(false);
  });

  it('is case-insensitive', () => {
    expect(pplSourceDiffersFromDataset('source=Request_Logs', 'request_logs')).toBe(false);
  });

  it('is true for a clearly different index', () => {
    expect(pplSourceDiffersFromDataset('source=endpoints', 'request_logs*')).toBe(true);
  });

  it('treats a comma-separated title as a list of patterns', () => {
    expect(pplSourceDiffersFromDataset('source=b', 'a, b*')).toBe(false);
    expect(pplSourceDiffersFromDataset('source=c', 'a,b*')).toBe(true);
  });

  it('escapes regex metacharacters in the title', () => {
    expect(pplSourceDiffersFromDataset('source=logsXprod', 'logs.prod')).toBe(true);
  });

  it('is false when either side is missing', () => {
    expect(pplSourceDiffersFromDataset('search field=1', 'request_logs')).toBe(false);
    expect(pplSourceDiffersFromDataset('source=endpoints', undefined)).toBe(false);
  });
});

describe('PPLSourceTimeFieldChecker', () => {
  const dataset = {
    title: 'logs-a',
    timeFieldName: '@timestamp',
    dataSource: { id: 'ds-1' },
  };
  const fieldsByPattern: Record<string, Array<{ name: string }>> = {
    'logs-b': [{ name: '@timestamp' }, { name: 'host' }],
    lookup: [{ name: 'key' }, { name: 'value' }],
  };

  let resolveFields: jest.Mock;
  let checker: PPLSourceTimeFieldChecker;

  beforeEach(() => {
    resolveFields = jest.fn(async (pattern: string) => {
      const fields = fieldsByPattern[pattern];
      if (!fields) throw new Error(`no such index: ${pattern}`);
      return fields;
    });
    checker = new PPLSourceTimeFieldChecker(resolveFields);
  });

  it('does not check (and never skips) when the source matches the dataset', async () => {
    await expect(
      checker.sourceLacksTimeField('source=logs-a | fields host', dataset)
    ).resolves.toBe(false);
    expect(checker.peek('source=logs-a | fields host', dataset)).toBe(false);
    expect(resolveFields).not.toHaveBeenCalled();
  });

  it('does not check when the dataset has no time field', async () => {
    await expect(
      checker.sourceLacksTimeField('source=lookup', { ...dataset, timeFieldName: undefined })
    ).resolves.toBe(false);
    expect(resolveFields).not.toHaveBeenCalled();
  });

  it('reports false for a different source that has the time field', async () => {
    await expect(checker.sourceLacksTimeField('source=logs-b', dataset)).resolves.toBe(false);
    expect(resolveFields).toHaveBeenCalledWith('logs-b', 'ds-1');
  });

  it('reports true for a different source that lacks the time field', async () => {
    await expect(checker.sourceLacksTimeField('source=lookup | head 5', dataset)).resolves.toBe(
      true
    );
  });

  it('is unknown before the first check and cached after it', async () => {
    expect(checker.peek('source=lookup', dataset)).toBeUndefined();
    await checker.sourceLacksTimeField('source=lookup', dataset);
    expect(checker.peek('source=lookup | stats count()', dataset)).toBe(true);
    await checker.sourceLacksTimeField('source=lookup | head 1', dataset);
    expect(resolveFields).toHaveBeenCalledTimes(1);
  });

  it('shares one request between concurrent checks of the same source', async () => {
    await Promise.all([
      checker.sourceLacksTimeField('source=lookup', dataset),
      checker.sourceLacksTimeField('source=lookup | head 1', dataset),
    ]);
    expect(resolveFields).toHaveBeenCalledTimes(1);
  });

  it('keys the cache by data source and time field', async () => {
    await checker.sourceLacksTimeField('source=lookup', dataset);
    await checker.sourceLacksTimeField('source=lookup', {
      ...dataset,
      dataSource: { id: 'ds-2' },
    });
    await checker.sourceLacksTimeField('source=lookup', { ...dataset, timeFieldName: 'ts' });
    expect(resolveFields).toHaveBeenCalledTimes(3);
  });

  it('reports false (apply the filter) when the field lookup fails, and retries later', async () => {
    await expect(checker.sourceLacksTimeField('source=missing', dataset)).resolves.toBe(false);
    // A failure is not an answer: it is not cached, so peek stays unknown and the next query retries.
    expect(checker.peek('source=missing', dataset)).toBeUndefined();
    await checker.sourceLacksTimeField('source=missing', dataset);
    expect(resolveFields).toHaveBeenCalledTimes(2);
  });

  it('reports false when the resolver returns something other than a field list', async () => {
    resolveFields.mockResolvedValueOnce(undefined);
    await expect(checker.sourceLacksTimeField('source=lookup', dataset)).resolves.toBe(false);
    expect(checker.peek('source=lookup', dataset)).toBeUndefined();
  });
});

describe('getPPLSourceTimeFieldChecker', () => {
  it('returns one checker per index patterns service', () => {
    const indexPatterns = { getFieldsForWildcard: jest.fn() };
    expect(getPPLSourceTimeFieldChecker(indexPatterns)).toBe(
      getPPLSourceTimeFieldChecker(indexPatterns)
    );
    expect(getPPLSourceTimeFieldChecker(indexPatterns)).not.toBe(
      getPPLSourceTimeFieldChecker({ getFieldsForWildcard: jest.fn() })
    );
  });

  it('asks getFieldsForWildcard for the source pattern on the dataset data source', async () => {
    const indexPatterns = {
      getFieldsForWildcard: jest.fn().mockResolvedValue([{ name: 'key' }]),
    };
    const lacks = await getPPLSourceTimeFieldChecker(indexPatterns).sourceLacksTimeField(
      'source=lookup',
      { title: 'logs', timeFieldName: '@timestamp', dataSource: { id: 'ds-9' } }
    );
    expect(lacks).toBe(true);
    expect(indexPatterns.getFieldsForWildcard).toHaveBeenCalledWith({
      pattern: 'lookup',
      dataSourceId: 'ds-9',
    });
  });
});
