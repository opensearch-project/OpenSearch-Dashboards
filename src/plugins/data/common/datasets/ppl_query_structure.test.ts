/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  getPPLFirstCommand,
  getPPLTimeFilterTargets,
  insertPPLWhereCommand,
  isPPLMultiDatasetQuery,
  pplFirstCommandHasSource,
  pplQueryNamesItsOwnData,
  prependPPLDatasetSource,
  quotePPLSourceIdentifiers,
  splitPPLTopLevelCommands,
  stripPPLLeadingPipeBeforeFirstCommand,
} from './ppl_query_structure';

const WHERE =
  "WHERE `@timestamp` >= '2026-01-01 00:00:00.000' AND `@timestamp` <= '2026-01-01 00:15:00.000'";

describe('splitPPLTopLevelCommands', () => {
  it('splits on top-level pipes only', () => {
    expect(
      splitPPLTopLevelCommands(
        "source=a | where m = 'x|y' | append [search source=b | head 1] | eval `c|d` = 1"
      ).map((c) => c.trim())
    ).toEqual([
      'source=a',
      "where m = 'x|y'",
      'append [search source=b | head 1]',
      'eval `c|d` = 1',
    ]);
  });

  it('keeps nested brackets and escaped quotes together', () => {
    expect(
      splitPPLTopLevelCommands(
        "multisearch [search source=a | append [search source=b | head 1]] [search source=c] | where m = 'it\\'s|x'"
      ).map((c) => c.trim())
    ).toEqual([
      'multisearch [search source=a | append [search source=b | head 1]] [search source=c]',
      "where m = 'it\\'s|x'",
    ]);
  });

  it('ignores pipes in comments', () => {
    expect(splitPPLTopLevelCommands('/* a | b */ source=a | head 1').length).toBe(2);
    expect(splitPPLTopLevelCommands('// a | b\nsource=a | head 1').length).toBe(2);
  });

  it('yields an empty first command for a leading pipe', () => {
    expect(splitPPLTopLevelCommands('| where a = 1')).toEqual(['', ' where a = 1']);
  });
});

describe('getPPLFirstCommand', () => {
  it.each([
    ['source=a | head 1', 'search'],
    ['source = a', 'search'],
    ['SOURCE=a', 'search'],
    ['index=a | head 1', 'search'],
    ['search source=a level=ERROR', 'search'],
    ["search level='ERROR' source=a | head 1", 'search'],
    ['search index=a', 'search'],
    ['/* note */ source=a', 'search'],
    ['// note\n  source=a', 'search'],
    // The grammar's search command: (search)? expression* fromClause expression*.
    ["level='ERROR' source=a", 'search'],
    ['(a=1 OR b=2) source=a', 'search'],
    ['multisearch [search source=a] [search source=b]', 'multisearch'],
    ['union a, b', 'union'],
    ['union [search source=a], [search source=b]', 'union'],
    ['describe a', 'describe'],
    ['show datasources', 'show'],
    ["graphLookup employees start='Eliot' edge=reportsTo-->name as h", 'graphLookup'],
    ['| where a = 1', 'other'],
    ['| multisearch [search source=a] [search source=b]', 'other'],
    ['| union [search source=a], [search source=b]', 'other'],
    ["search level='source=x'", 'other'],
    ['log.source=1 | head 1', 'other'],
    ['level=ERROR', 'other'],
    ['', 'other'],
  ])('%s -> %s', (query, expected) => {
    expect(getPPLFirstCommand(query)).toBe(expected);
  });
});

describe('pplFirstCommandHasSource', () => {
  it('looks only at the first top-level command', () => {
    expect(pplFirstCommandHasSource('source=a | head 1')).toBe(true);
    expect(pplFirstCommandHasSource("search level='ERROR' source=a")).toBe(true);
    expect(pplFirstCommandHasSource('index=a')).toBe(true);
    expect(pplFirstCommandHasSource('| where source = 1')).toBe(false);
    expect(pplFirstCommandHasSource('union [search source=a], [search source=b]')).toBe(false);
    expect(pplFirstCommandHasSource("where m = 'source=a'")).toBe(false);
  });
});

describe('stripPPLLeadingPipeBeforeFirstCommand', () => {
  it.each([
    [
      '| multisearch [search source=a] [search source=b]',
      'multisearch [search source=a] [search source=b]',
    ],
    ['|\n  multisearch [search source=a]', 'multisearch [search source=a]'],
    ['| source=a | head 1', 'source=a | head 1'],
    ['| index=a', 'index=a'],
    ['| search source=a', 'search source=a'],
    ['| describe a', 'describe a'],
    ['| show datasources', 'show datasources'],
    ["| search level='ERROR' source=a", "search level='ERROR' source=a"],
    ['| /* c */ source=a', '/* c */ source=a'],
    // union opens the query only with two or more datasets, as the engine requires there.
    ['| union [search source=a], [search source=b]', 'union [search source=a], [search source=b]'],
    ['| union a, b | head 1', 'union a, b | head 1'],
    ['| union maxout=5 a [search source=b]', 'union maxout=5 a [search source=b]'],
  ])('drops the pipe before a command that opens a query: %s', (query, expected) => {
    expect(stripPPLLeadingPipeBeforeFirstCommand(query)).toBe(expected);
  });

  it.each([
    '| where a = 1',
    '| where source="prod"',
    '| union [search source=a]',
    '| union b',
    '| graphLookup b start=x edge=x-->y as g',
    '| stats count()',
    "| level='ERROR'",
    '| multisearchable=true',
    'source=a | head 1',
  ])('keeps everything else: %s', (query) => {
    expect(stripPPLLeadingPipeBeforeFirstCommand(query)).toBe(query);
  });
});

describe('isPPLMultiDatasetQuery', () => {
  it('is true only for multisearch and union as the first command', () => {
    expect(isPPLMultiDatasetQuery('multisearch [search source=a] [search source=b]')).toBe(true);
    expect(isPPLMultiDatasetQuery('union a, b')).toBe(true);
    expect(isPPLMultiDatasetQuery('source=a | union [search source=b]')).toBe(false);
    expect(isPPLMultiDatasetQuery('source=a')).toBe(false);
  });
});

describe('insertPPLWhereCommand', () => {
  it('returns the query when there is no where command', () => {
    expect(insertPPLWhereCommand('source=a | head 1', '')).toBe('source=a | head 1');
  });

  describe('search queries', () => {
    it('inserts after the first command, formatted as before', () => {
      expect(insertPPLWhereCommand('source=a  |  fields  *  ', '  WHERE x = 1  ')).toBe(
        'source=a | WHERE x = 1 | fields  *'
      );
      expect(insertPPLWhereCommand('source=a', 'WHERE x = 1')).toBe('source=a | WHERE x = 1');
    });

    it('does not split string literals, identifiers or subsearches', () => {
      expect(
        insertPPLWhereCommand(
          "source=a | where m = 'x|y' | append [search source=b | head 1]",
          'WHERE x = 1'
        )
      ).toBe("source=a | WHERE x = 1 | where m = 'x|y' | append [search source=b | head 1]");
    });

    it('handles search expressions before the source and leading comments', () => {
      expect(insertPPLWhereCommand("search level='WARN' source=a | head 3", 'WHERE x = 1')).toBe(
        "search level='WARN' source=a | WHERE x = 1 | head 3"
      );
      expect(insertPPLWhereCommand('/* n */ source=a | head 3', 'WHERE x = 1')).toBe(
        '/* n */ source=a | WHERE x = 1 | head 3'
      );
    });

    it('skips the query when the target is skipped', () => {
      expect(insertPPLWhereCommand('source=a | head 1', 'WHERE x = 1', () => true)).toBe(
        'source=a | head 1'
      );
    });
  });

  describe('multisearch', () => {
    it('inserts into every subsearch, before its own commands', () => {
      expect(
        insertPPLWhereCommand(
          "multisearch [search source=a | head 1] [search source=b | where level='ERROR' | head 1] | stats count()",
          WHERE
        )
      ).toBe(
        `multisearch [search source=a | ${WHERE} | head 1] [search source=b | ${WHERE} | where level='ERROR' | head 1] | stats count()`
      );
    });

    it('handles subsearches without commands, newlines and nested subsearches', () => {
      expect(
        insertPPLWhereCommand(
          'multisearch\n  [search source=a]\n  [search source=b | append [search source=c]]',
          'WHERE x = 1'
        )
      ).toBe(
        'multisearch\n  [search source=a | WHERE x = 1]\n  [search source=b | WHERE x = 1 | append [search source=c]]'
      );
    });

    it('leaves skipped subsearches alone', () => {
      expect(
        insertPPLWhereCommand(
          'multisearch [search source=a] [search source=lookup]',
          'WHERE x = 1',
          (target) => target.includes('lookup')
        )
      ).toBe('multisearch [search source=a | WHERE x = 1] [search source=lookup]');
    });
  });

  describe('union', () => {
    it('inserts into every subsearch dataset', () => {
      expect(
        insertPPLWhereCommand(
          'union maxout=10 [search source=a | head 1], [search source=b] | head 5',
          'WHERE x = 1'
        )
      ).toBe(
        'union maxout=10 [search source=a | WHERE x = 1 | head 1], [search source=b | WHERE x = 1] | head 5'
      );
    });

    it('wraps bare dataset names in a filtered subsearch', () => {
      expect(insertPPLWhereCommand('union a, `b-*` | head 3', 'WHERE x = 1')).toBe(
        'union [search source=a | WHERE x = 1], [search source=`b-*` | WHERE x = 1] | head 3'
      );
    });

    it('handles mixed datasets', () => {
      expect(insertPPLWhereCommand('union a [search source=b]', 'WHERE x = 1')).toBe(
        'union [search source=a | WHERE x = 1] [search source=b | WHERE x = 1]'
      );
    });
  });

  it.each([
    ['describe a', 'describe a | WHERE x = 1'],
    ['| where a = 1', ' | WHERE x = 1 | where a = 1'],
    ['source=a | union [search source=b]', 'source=a | WHERE x = 1 | union [search source=b]'],
  ])('inserts after the first command for any other query, as before: %s', (query, expected) => {
    expect(insertPPLWhereCommand(query, 'WHERE x = 1')).toBe(expected);
  });
});

describe('getPPLTimeFilterTargets', () => {
  it('lists the datasets a time filter constrains', () => {
    expect(getPPLTimeFilterTargets('source=a | head 1')).toEqual(['source=a | head 1']);
    expect(
      getPPLTimeFilterTargets('multisearch [search source=a | head 1] [search source=b]')
    ).toEqual(['search source=a | head 1', 'search source=b']);
    expect(getPPLTimeFilterTargets('union a, [search source=b]')).toEqual([
      'source=a',
      'search source=b',
    ]);
    expect(getPPLTimeFilterTargets('describe a')).toEqual([]);
  });
});

describe('pplQueryNamesItsOwnData', () => {
  it.each([
    'source=a',
    'index=a',
    "level='ERROR' source=a",
    'multisearch [search source=a] [search source=b]',
    'union a, b',
    'describe a',
    'show datasources',
    "graphLookup e start='x' edge=a-->b as g",
  ])('is true for %s', (query) => {
    expect(pplQueryNamesItsOwnData(query)).toBe(true);
  });

  it.each(['', '| where a = 1', "level='ERROR'", '| union [search source=b]'])(
    'is false for %s',
    (query) => {
      expect(pplQueryNamesItsOwnData(query)).toBe(false);
    }
  );
});

describe('quotePPLSourceIdentifiers', () => {
  it.each([
    ['source=logs-* | head 1', 'source=`logs-*` | head 1'],
    ['SOURCE = remote:logs-01-v3|head 1', 'SOURCE = `remote:logs-01-v3`|head 1'],
    ['index=logs', 'index=`logs`'],
    ["search level='ERROR' source=logs", "search level='ERROR' source=`logs`"],
    ['source=a, b | head 1', 'source=`a,b` | head 1'],
    // A trailing comma stays inside the backticks; a list that already quotes a name is left alone.
    ['source=a,', 'source=`a,`'],
    ['source=a, b, | head 1', 'source=`a,b,` | head 1'],
    ['source=a,`b` | head 1', 'source=a,`b` | head 1'],
    ['source=a , `b`', 'source=a , `b`'],
    ['source=`a` | head 1', 'source=`a` | head 1'],
    // Every search command's from clause, including subsearches; the closing `]` is kept.
    [
      'source=a | append [search source=b] | join left=l right=r ON l.x = r.x [search source=c | head 1]',
      'source=`a` | append [search source=`b`] | join left=l right=r ON l.x = r.x [search source=`c` | head 1]',
    ],
    [
      'multisearch [search source=a | append [search source=b]] [search source=c]',
      'multisearch [search source=`a` | append [search source=`b`]] [search source=`c`]',
    ],
    // Field comparisons are not from clauses.
    [
      'source=a | where source="prod" | eval source=\'x\', index=1',
      'source=`a` | where source="prod" | eval source=\'x\', index=1',
    ],
    // Subsearch, table-function and non-search forms are left alone.
    ['source=[search source=a] as t', 'source=[search source=`a`] as t'],
    ['source=fn(a=1)', 'source=fn(a=1)'],
    ['describe logs-*', 'describe logs-*'],
    ['union a, b', 'union a, b'],
  ])('%s', (query, expected) => {
    expect(quotePPLSourceIdentifiers(query)).toBe(expected);
  });
});

describe('prependPPLDatasetSource', () => {
  const quoted = { title: 'logs-*', quoteIdentifiers: true };
  const plain = { title: 'logs-*', quoteIdentifiers: false };

  it.each([
    ['', 'source = `logs-*`'],
    ['   ', 'source = `logs-*`'],
    ['| where a = 1', 'source = `logs-*` | where a = 1'],
    ["level='ERROR'", "source = `logs-*` level='ERROR'"],
    ['| union [search source=b]', 'source = `logs-*` | union [search source=b]'],
    [
      '| graphLookup b start=x edge=x-->y as g',
      'source = `logs-*` | graphLookup b start=x edge=x-->y as g',
    ],
  ])('continues the dataset: %s', (query, expected) => {
    expect(prependPPLDatasetSource(query, quoted)).toBe(expected);
  });

  it.each([
    ['source=other | head 1', 'source=`other` | head 1'],
    ['| index=other', 'index=`other`'],
    ["search level='ERROR' source=other", "search level='ERROR' source=`other`"],
    ['/* c */ source=other', '/* c */ source=`other`'],
    // multisearch and union are sent exactly as written, unquoted.
    [
      '| multisearch [search source=a] [search source=b]',
      'multisearch [search source=a] [search source=b]',
    ],
    ['union a, b', 'union a, b'],
    ['| union [search source=a], [search source=b]', 'union [search source=a], [search source=b]'],
    ['describe logs', 'describe logs'],
    ['| show datasources', 'show datasources'],
    ["graphLookup e start='x' edge=a-->b as g", "graphLookup e start='x' edge=a-->b as g"],
  ])('sends a query that names its own data as written: %s', (query, expected) => {
    expect(prependPPLDatasetSource(query, quoted)).toBe(expected);
  });

  it('quotes nothing when the dataset type does not need it', () => {
    expect(prependPPLDatasetSource('| where a = 1', plain)).toBe('source = logs-* | where a = 1');
    expect(prependPPLDatasetSource('source=other', plain)).toBe('source=other');
  });

  it('returns a query without its own data unchanged when there is no dataset title', () => {
    expect(prependPPLDatasetSource('| where a = 1', { quoteIdentifiers: true })).toBe(
      '| where a = 1'
    );
  });
});
