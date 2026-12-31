/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import { getSavedObjects as getLogsSavedObjects } from './logs/saved_objects';
import { fieldMappings as logsFieldMappings } from './logs/field_mappings';
import { getSavedObjects as getFlightsSavedObjects } from './flights/saved_objects';
import { fieldMappings as flightsFieldMappings } from './flights/field_mappings';

// hour_of_day used to be a Painless scripted field on these index patterns
// (`doc['timestamp'].value.getHour()` / `.hour`). It is now a real field stored
// in the sample documents, so the sample visualizations keep working when
// Painless is disabled.
const dataSets = [
  {
    name: 'logs',
    dataPath: path.join(__dirname, 'logs', 'logs.json.gz'),
    fieldMappings: logsFieldMappings,
    getSavedObjects: getLogsSavedObjects,
  },
  {
    name: 'flights',
    dataPath: path.join(__dirname, 'flights', 'flights.json.gz'),
    fieldMappings: flightsFieldMappings,
    getSavedObjects: getFlightsSavedObjects,
  },
];

// The UTC hour the old scripted field returned. The installer only changes the
// date part of `timestamp` and keeps the time text, so the hour is the same
// after installation. Date-only timestamps are indexed as midnight UTC.
const expectedHour = (timestamp: string) =>
  timestamp.length > 10
    ? new Date(timestamp.endsWith('Z') ? timestamp : `${timestamp}Z`).getUTCHours()
    : 0;

describe.each(dataSets)(
  '$name sample data hour_of_day',
  ({ dataPath, fieldMappings, getSavedObjects }) => {
    test('is mapped as an integer field', () => {
      expect(fieldMappings).toHaveProperty('hour_of_day', { type: 'integer' });
    });

    test('is a regular field in the index pattern, with no scripted fields left', () => {
      const indexPattern = getSavedObjects().find((obj) => obj.type === 'index-pattern')!;
      const fields = JSON.parse((indexPattern.attributes as { fields: string }).fields);
      expect(fields.filter((field: { scripted: boolean }) => field.scripted)).toEqual([]);
      expect(fields.find((field: { name: string }) => field.name === 'hour_of_day')).toEqual({
        name: 'hour_of_day',
        type: 'number',
        esTypes: ['integer'],
        count: 0,
        scripted: false,
        searchable: true,
        aggregatable: true,
        readFromDocValues: true,
      });
    });

    test('matches the UTC hour of timestamp in every document', () => {
      const docs = zlib
        .gunzipSync(fs.readFileSync(dataPath))
        .toString('utf8')
        .split('\n')
        .filter((line) => line.trim())
        .map((line) => JSON.parse(line));
      expect(docs.length).toBeGreaterThan(0);
      const mismatches = docs.filter((doc) => doc.hour_of_day !== expectedHour(doc.timestamp));
      expect(mismatches).toEqual([]);
    });
  }
);
