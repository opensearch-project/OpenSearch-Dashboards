/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  DURATION_FIELD_PATHS,
  HTTP_STATUS_CODE_FIELD_PATHS,
  SERVICE_NAME_FIELD_PATHS,
  SPAN_ID_FIELD_PATHS,
  SPAN_NAME_FIELD_PATHS,
  STATUS_CODE_FIELD_PATHS,
  TRACE_ID_FIELD_PATHS,
} from '../utils/trace_field_constants';

// The constants list where a value can sit in a row as well as field names; only the names are
// fields a query can use. A name with an `@` or a `span.` prefix is one (Data Prepper writes
// `span.attributes.http@status_code`): PPL takes it in backticks, which the builder always adds.
const asFieldNames = (paths: readonly string[]) =>
  paths.filter((path) => !/^(_source|fields|tags)\./.test(path));

// `otel.status_code` holds "ERROR" / "OK" text (Jaeger, Zipkin), while the profiles compare the
// numeric `status.code` (2 is an error), so it is not an alias for it.
const NUMERIC_STATUS_ONLY = (name: string) => name !== 'otel.status_code';

// A bare `duration` is microseconds in Jaeger data; the profiles filter and chart nanoseconds, so
// only names that say nanoseconds stand in for `durationInNanos`.
const NANOSECOND_NAMES_ONLY = (name: string) => /nano/i.test(name);

/**
 * Names one signal goes by across the trace formats Explore reads (Data Prepper, OpenTelemetry
 * semantic conventions old and new, the collector exporter). The first is the one the profiles
 * use; the others stand in for it when a dataset names the signal differently.
 */
export const FIELD_ALIAS_SETS: string[][] = [
  ['resource.attributes.service.name', ...asFieldNames(SERVICE_NAME_FIELD_PATHS)],
  ['status.code', ...asFieldNames(STATUS_CODE_FIELD_PATHS).filter(NUMERIC_STATUS_ONLY)],
  [
    'attributes.http.response.status_code',
    ...asFieldNames(HTTP_STATUS_CODE_FIELD_PATHS).filter(
      (name) => name !== 'attributes.http.response.status_code'
    ),
  ],
  ['severityNumber', 'severity.number'],
  ['severityText', 'severity.text'],
  ['traceId', ...asFieldNames(TRACE_ID_FIELD_PATHS)],
  ['spanId', ...asFieldNames(SPAN_ID_FIELD_PATHS)],
  ['name', ...asFieldNames(SPAN_NAME_FIELD_PATHS)],
  ['durationInNanos', ...asFieldNames(DURATION_FIELD_PATHS).filter(NANOSECOND_NAMES_ONLY)],
  ['parentSpanId', 'parent_span_id', 'parentSpanID'],
].map((set) => [...new Set(set)]);

/** The name a dataset uses for what `name` stands for: `name` itself when it has it. */
export const resolveFieldName = (name: string, fieldNames: ReadonlySet<string>): string => {
  if (fieldNames.has(name)) return name;
  const set = FIELD_ALIAS_SETS.find((names) => names.includes(name));
  return set?.find((alias) => fieldNames.has(alias)) ?? name;
};

/** `text` with the field names in it spelled the way a dataset spells them. */
export const resolveFieldNamesIn = (text: string, fieldNames: ReadonlySet<string>): string => {
  let resolved = text;
  for (const set of FIELD_ALIAS_SETS) {
    const wanted = resolveFieldName(set[0], fieldNames);
    if (wanted === set[0]) continue;
    // No lookbehind (older browsers): take the character before the name along and put it back.
    resolved = resolved.replace(
      new RegExp(`(^|[^\\w.])${set[0].replace(/\./g, '\\.')}(?![\\w.])`, 'g'),
      (_match, before: string) => `${before}${wanted}`
    );
  }
  return resolved;
};
