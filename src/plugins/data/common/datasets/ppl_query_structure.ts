/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Structure-aware helpers for the PPL text that Explore, the PPL search interceptor, the streaming
 * path and the PPL lint all rewrite before sending: whether a query opens with a command that names
 * its own data, where its top-level commands start, and where a `where` command must go so that it
 * constrains every dataset the query reads.
 *
 * They read the query the way the PPL lexer does: quoted strings, backtick identifiers, comments
 * and bracketed subsearches (which can nest) are never split, so a `|` inside any of them is not a
 * command boundary. The grammar they follow is the 3.x `OpenSearchPPLParser.g4`:
 * `queryStatement : (PIPE)? pplCommands (PIPE commands?)*`, where `pplCommands` is one of
 * describe, show datasources, search, multisearch, graphLookup and union.
 */

/** Commands that read their own data and therefore must open the query. */
export type PPLFirstCommand =
  'search' | 'multisearch' | 'union' | 'graphLookup' | 'describe' | 'show' | 'other';

interface PPLTopLevel {
  /** Offsets of the `|` characters that separate top-level commands. */
  pipes: number[];
  /** `[start, end]` offsets (inclusive) of top-level bracketed subsearches. */
  brackets: Array<[number, number]>;
}

const scanTopLevel = (query: string): PPLTopLevel => {
  const pipes: number[] = [];
  const brackets: Array<[number, number]> = [];
  let depth = 0;
  let bracketStart = -1;
  let i = 0;
  while (i < query.length) {
    const ch = query[i];
    const next = query[i + 1];
    if (ch === "'" || ch === '"' || ch === '`') {
      // Quoted string or backtick identifier. Backslash escapes apply to quoted strings.
      let j = i + 1;
      while (j < query.length && query[j] !== ch) {
        j += ch !== '`' && query[j] === '\\' ? 2 : 1;
      }
      i = j + 1;
      continue;
    }
    if (ch === '/' && next === '*') {
      const end = query.indexOf('*/', i + 2);
      i = end === -1 ? query.length : end + 2;
      continue;
    }
    if (ch === '/' && next === '/') {
      const end = query.indexOf('\n', i + 2);
      i = end === -1 ? query.length : end + 1;
      continue;
    }
    if (ch === '[') {
      if (depth === 0) bracketStart = i;
      depth++;
    } else if (ch === ']' && depth > 0) {
      depth--;
      if (depth === 0) brackets.push([bracketStart, i]);
    } else if (ch === '|' && depth === 0) {
      pipes.push(i);
    }
    i++;
  }
  return { pipes, brackets };
};

/** The text between top-level `|`s, untrimmed. A leading `|` yields an empty first entry. */
export const splitPPLTopLevelCommands = (query: string): string[] => {
  const { pipes } = scanTopLevel(query);
  const parts: string[] = [];
  let start = 0;
  for (const pipe of pipes) {
    parts.push(query.slice(start, pipe));
    start = pipe + 1;
  }
  parts.push(query.slice(start));
  return parts;
};

const LEADING_COMMENTS = /^(?:\s+|\/\*[\s\S]*?\*\/|\/\/[^\n]*(?:\n|$))*/;

const stripLeadingComments = (text: string): string => text.replace(LEADING_COMMENTS, '');

/**
 * `text` with string literals, comments and subsearches blanked, offsets kept. Backtick
 * identifiers are blanked too unless `keepIdentifiers` is set, in which case each is replaced by
 * one run of `\u0001` so it still reads as a single token.
 */
const maskNested = (text: string, keepIdentifiers = false): string => {
  const { brackets } = scanTopLevel(text);
  let masked = text;
  for (const [start, end] of brackets) {
    masked = masked.slice(0, start) + ' '.repeat(end - start + 1) + masked.slice(end + 1);
  }
  return masked
    .replace(/'(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*"|`[^`]*`/g, (m) =>
      (keepIdentifiers && m[0] === '`' ? '\u0001' : ' ').repeat(m.length)
    )
    .replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, (m) => ' '.repeat(m.length));
};

// The search command's from clause, `source=` or `index=`, as its own word: not `log.source=`.
const SOURCE_CLAUSE = /(?:^|[\s(])(?:source|index)\s*=/i;

const firstKeyword = (text: string): string | undefined =>
  /^([a-z]+)\b/i.exec(text)?.[1]?.toLowerCase();

/**
 * Classifies the command that opens the query, ignoring leading whitespace and comments. `search`
 * covers every form of the search command, `(search)? <expression>* (source|index)=x
 * <expression>*`, e.g. `source=x`, `index=x`, `search source=x`, `level=ERROR source=x`.
 */
export const getPPLFirstCommand = (query: string): PPLFirstCommand => {
  const first = stripLeadingComments(splitPPLTopLevelCommands(query)[0] ?? '');
  const keyword = firstKeyword(first);
  if (keyword === 'multisearch' || keyword === 'union' || keyword === 'describe') return keyword;
  if (keyword === 'show') return 'show';
  if (keyword === 'graphlookup') return 'graphLookup';
  return SOURCE_CLAUSE.test(maskNested(first)) ? 'search' : 'other';
};

/** Whether the first top-level command names its data with `source=` or `index=`. */
export const pplFirstCommandHasSource = (query: string): boolean =>
  SOURCE_CLAUSE.test(maskNested(splitPPLTopLevelCommands(query)[0] ?? ''));

/**
 * Whether the query opens with a command that reads data of its own (a search command with
 * `source=`/`index=`, `multisearch`, `union`, `graphLookup`, `describe`, `show`), so that
 * `source = <dataset>` must not be put in front of it.
 */
export const pplQueryNamesItsOwnData = (query: string): boolean =>
  getPPLFirstCommand(query) !== 'other';

/** Whether the query reads several datasets that each need the time filter. */
export const isPPLMultiDatasetQuery = (query: string): boolean => {
  const first = getPPLFirstCommand(query);
  return first === 'multisearch' || first === 'union';
};

const insertAfterFirstCommand = (query: string, whereCommand: string): string => {
  const commands = splitPPLTopLevelCommands(query);
  commands.splice(1, 0, whereCommand);
  return commands.map((cmd) => cmd.trim()).join(' | ');
};

interface DatasetSlot {
  /** Offsets in the first command of the text to replace. */
  start: number;
  end: number;
  /** The dataset as a query of its own, e.g. `search source=a | head 1` or `source=a`. */
  query: string;
  /** Rewrites the dataset with `where` applied. */
  apply: (where: string) => string;
}

/** The datasets the first command of a multisearch or union query reads. */
const getDatasetSlots = (firstCommand: string, kind: 'multisearch' | 'union'): DatasetSlot[] => {
  const { brackets } = scanTopLevel(firstCommand);
  const slots: DatasetSlot[] = brackets.map(([start, end]) => {
    const inner = firstCommand.slice(start + 1, end);
    return {
      start,
      end: end + 1,
      query: inner,
      apply: (where: string) => `[${insertAfterFirstCommand(inner, where)}]`,
    };
  });
  if (kind === 'multisearch') return slots;

  // union also accepts bare dataset names: `union [maxout=N] a, b, [search ...]`.
  const masked = maskNested(firstCommand, true);
  const header = /^\s*union\b(?:\s+maxout\s*=\s*\d+)?/i.exec(masked);
  if (!header) return slots;
  const nameToken = /[^\s,\[\]]+/g;
  nameToken.lastIndex = header[0].length;
  const inBracket = (pos: number) => brackets.some(([s, e]) => pos >= s && pos <= e);
  let m: RegExpExecArray | null;
  while ((m = nameToken.exec(masked)) !== null) {
    if (inBracket(m.index)) continue;
    const name = firstCommand.slice(m.index, m.index + m[0].length);
    slots.push({
      start: m.index,
      end: m.index + m[0].length,
      query: `source=${name}`,
      apply: (where: string) => `[search source=${name} | ${where.trim()}]`,
    });
  }
  return slots.sort((a, b) => a.start - b.start);
};

/**
 * Drops a leading `|` when the next command opens the query, as the PPL API reads it. Prepending
 * `source = <dataset>` in front of that `|` would push the command out of first position.
 *
 * A leading `|` before anything else is kept, because there the editor text continues the selected
 * dataset: `| where ...`, `| graphLookup ...` (whose first-command form the 3.5 engine cannot run),
 * and `| union [search ...]` with one dataset. The engine runs `| union` as the first command only
 * with two or more datasets, and then reads just those; with one, the only query that runs is the
 * selected dataset unioned with it.
 */
export const stripPPLLeadingPipeBeforeFirstCommand = (query: string): string => {
  const match = /^\s*\|([\s\S]*)$/.exec(query);
  if (!match) return query;
  const rest = match[1];
  const next = stripLeadingComments(rest);
  const keyword = firstKeyword(next);
  const opensQuery =
    /^(?:source|index)\s*=/i.test(next) ||
    keyword === 'describe' ||
    keyword === 'show' ||
    keyword === 'multisearch' ||
    (keyword === 'search' && pplFirstCommandHasSource(next)) ||
    (keyword === 'union' &&
      getDatasetSlots(splitPPLTopLevelCommands(next)[0], 'union').length >= 2);
  return opensQuery ? rest.replace(/^\s+/, '') : query;
};

// A from-clause value the quoting may wrap: a plain name, pattern or comma list, with an optional
// trailing comma that is kept inside the backticks. Values that start with a quote, backtick or `[`
// (subsearch, dynamic source), or are followed by `(` (table function), are left alone.
const SOURCE_VALUE = /^[^\s|,[\]()`'"]+(?:\s*,\s*[^\s|,[\]()`'"]+)*,?/;

/**
 * Backtick-quotes the dataset named by the from clause (`source=`/`index=`) of every search
 * command in the query: the one that opens it and the one that opens each subsearch, at any depth.
 * A workaround for names the PPL grammar cannot read unquoted (`*`, `remote:logs-01-v3`;
 * opensearch-project/sql#4444, #4445). Field comparisons elsewhere (`| where source="prod"`,
 * `| eval source='x'`) and the `]` that closes a subsearch are never touched. A comma list is
 * quoted as one name, `a, b` becoming `` `a,b` ``, which the engine reads as both indices.
 */
export const quotePPLSourceIdentifiers = (query: string): string => {
  const edits: Array<{ start: number; end: number; text: string }> = [];

  const quoteFirstSource = (text: string, offset: number) => {
    const first = splitPPLTopLevelCommands(text)[0];
    const hit = SOURCE_CLAUSE.exec(maskNested(first));
    if (!hit) return;
    // Skip spaces in the text itself: in the masked text a subsearch value reads as spaces too.
    const afterEquals = hit.index + hit[0].length;
    const valueStart = afterEquals + (/^\s*/.exec(first.slice(afterEquals))?.[0].length ?? 0);
    const value = SOURCE_VALUE.exec(first.slice(valueStart))?.[0];
    if (!value || first[valueStart + value.length] === '(') return;
    // A comma list that goes on with a quoted name (`a, `b``) is the user's own quoting: leave it.
    const rest = first.slice(valueStart + value.length);
    if ((value.endsWith(',') ? /^\s*[`'"]/ : /^\s*,\s*[`'"]/).test(rest)) return;
    edits.push({
      start: offset + valueStart,
      end: offset + valueStart + value.length,
      text: `\`${value.replace(/\s*,\s*/g, ',')}\``,
    });
  };

  const visit = (text: string, offset: number) => {
    if (getPPLFirstCommand(text) === 'search') quoteFirstSource(text, offset);
    for (const [start, end] of scanTopLevel(text).brackets) {
      visit(text.slice(start + 1, end), offset + start + 1);
    }
  };

  visit(query, 0);
  // Applied from the end so earlier offsets stay valid.
  return edits
    .sort((a, b) => b.start - a.start)
    .reduce(
      (current, edit) => current.slice(0, edit.start) + edit.text + current.slice(edit.end),
      query
    );
};

export interface PPLDatasetSourceOptions {
  /** The selected dataset's title. When undefined, a query without its own data is returned as is. */
  title?: string;
  /** Backtick-quote the dataset and every from-clause value (INDEXES / INDEX_PATTERN datasets). */
  quoteIdentifiers: boolean;
}

/**
 * The query to run for editor text on a selected dataset: the text itself when it opens with a
 * command that names its own data (minus an optional leading `|`), otherwise the text continuing
 * `source = <dataset>`. Text without a leading `|` continues the source clause (`level='ERROR'`
 * becomes `source = ds level='ERROR'`); text with one continues the pipeline.
 */
export const prependPPLDatasetSource = (
  queryString: string,
  { title, quoteIdentifiers }: PPLDatasetSourceOptions
): string => {
  const query = stripPPLLeadingPipeBeforeFirstCommand(queryString);
  // multisearch and union name their own datasets in their subsearches and are sent exactly as
  // written, unquoted, as multisearch already was.
  if (isPPLMultiDatasetQuery(query)) return query;
  if (pplQueryNamesItsOwnData(query)) {
    return quoteIdentifiers ? quotePPLSourceIdentifiers(query) : query;
  }
  if (title === undefined) return query;
  const source = quoteIdentifiers ? `\`${title}\`` : title;
  return query.trim() === '' ? `source = ${source}` : `source = ${source} ${query}`;
};

/**
 * The queries a time filter must constrain, in order: the whole query for a search query, each
 * subsearch (and bare union name) for multisearch and union, none for anything else. Callers use
 * them to decide per dataset whether its index has the time field.
 */
export const getPPLTimeFilterTargets = (query: string): string[] => {
  const first = getPPLFirstCommand(query);
  if (first === 'search') return [query];
  if (first !== 'multisearch' && first !== 'union') return [];
  const firstCommand = splitPPLTopLevelCommands(query)[0];
  return getDatasetSlots(firstCommand, first).map((slot) => slot.query);
};

/**
 * Inserts `whereCommand` so that it constrains every dataset the query reads:
 * - multisearch and union: right after the opening command of each subsearch, and around each bare
 *   union name (`a` becomes `[search source=a | where ...]`), so that commands inside a subsearch
 *   (`head`, `stats`, ...) and union's `maxout` see filtered rows, as they would if the user had
 *   written the filter there;
 * - any other query: right after its first top-level command, as before. Whether such a query
 *   should be filtered at all (e.g. not `describe`) is the caller's decision.
 *
 * `skipTarget` receives each entry of {@link getPPLTimeFilterTargets} (the whole query when it is
 * not multisearch or union); returning true leaves that dataset unfiltered (e.g. its index lacks
 * the time field).
 */
export const insertPPLWhereCommand = (
  query: string,
  whereCommand: string,
  skipTarget?: (target: string) => boolean
): string => {
  if (!whereCommand) return query;
  const first = getPPLFirstCommand(query);
  if (first !== 'multisearch' && first !== 'union') {
    return skipTarget?.(query) ? query : insertAfterFirstCommand(query, whereCommand);
  }

  const commands = splitPPLTopLevelCommands(query);
  let firstCommand = commands[0];
  const slots = getDatasetSlots(firstCommand, first);
  // Rewrite from the end so earlier offsets stay valid.
  for (const slot of [...slots].reverse()) {
    if (skipTarget?.(slot.query)) continue;
    firstCommand =
      firstCommand.slice(0, slot.start) + slot.apply(whereCommand) + firstCommand.slice(slot.end);
  }
  commands[0] = firstCommand;
  return commands.join('|');
};
