/*
 * SPDX-License-Identifier: Apache-2.0
 *
 * The OpenSearch Contributors require contributions made to
 * this file be licensed under the Apache-2.0 license or a
 * compatible open source license.
 *
 * Any modifications Copyright OpenSearch Contributors. See
 * GitHub history for details.
 */

/*
 * Licensed to Elasticsearch B.V. under one or more contributor
 * license agreements. See the NOTICE file distributed with
 * this work for additional information regarding copyright
 * ownership. Elasticsearch B.V. licenses this file to you under
 * the Apache License, Version 2.0 (the "License"); you may
 * not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *    http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing,
 * software distributed under the License is distributed on an
 * "AS IS" BASIS, WITHOUT WARRANTIES OR CONDITIONS OF ANY
 * KIND, either express or implied.  See the License for the
 * specific language governing permissions and limitations
 * under the License.
 */
const path = require('path');

jest.mock('glob', () => ({
  globSync: jest
    .fn()
    .mockReturnValue([
      require('path').resolve('/data/oldest.yml'),
      require('path').resolve('/data/newest.yml'),
      require('path').resolve('/data/middle.yml'),
    ]),
}));

jest.mock('fs', () => ({
  ...jest.requireActual('fs'),
  statSync: jest.fn().mockImplementation((filePath) => {
    if (filePath.includes('oldest')) {
      return {
        ctime: new Date(2018, 2, 1),
      };
    }

    if (filePath.includes('newest')) {
      return {
        ctime: new Date(2018, 2, 3),
      };
    }

    if (filePath.includes('middle')) {
      return {
        ctime: new Date(2018, 2, 2),
      };
    }
  }),
}));

const { findMostRecentlyChanged } = require('./find_most_recently_changed');

test('returns newest file', () => {
  const file = findMostRecentlyChanged('/data/*.yml');
  expect(file).toEqual(path.resolve('/data/newest.yml'));
});

afterAll(() => {
  jest.restoreAllMocks();
});
