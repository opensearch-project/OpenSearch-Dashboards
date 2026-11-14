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

import { http } from './index_patterns_api_client.test.mock';
import { IndexPatternsApiClient } from './index_patterns_api_client';

describe('IndexPatternsApiClient', () => {
  let fetchSpy: jest.SpyInstance;
  let indexPatternsApiClient: IndexPatternsApiClient;

  beforeEach(() => {
    fetchSpy = jest.spyOn(http, 'fetch').mockImplementation(() => Promise.resolve({}));
    indexPatternsApiClient = new IndexPatternsApiClient(http);
  });

  test('uses the right URI to fetch fields for time patterns', async function () {
    const expectedPath = '/api/index_patterns/_fields_for_time_pattern';

    await indexPatternsApiClient.getFieldsForTimePattern();

    expect(fetchSpy).toHaveBeenCalledWith(expectedPath, expect.any(Object));
  });

  test('uses the right URI to fetch fields for wildcard', async function () {
    const expectedPath = '/api/index_patterns/_fields_for_wildcard';

    await indexPatternsApiClient.getFieldsForWildcard();

    expect(fetchSpy).toHaveBeenCalledWith(expectedPath, expect.any(Object));
  });

  test('uses the right URI to fetch fields for wildcard given a type', async function () {
    const expectedPath = '/api/index_patterns/rollup/_fields_for_wildcard';

    await indexPatternsApiClient.getFieldsForWildcard({ type: 'rollup' });

    expect(fetchSpy).toHaveBeenCalledWith(expectedPath, expect.any(Object));
  });

  test('posts to the right URI to refresh fields', async function () {
    await indexPatternsApiClient.refreshFields('id', { metaFields: ['_id'] });

    expect(fetchSpy).toHaveBeenCalledWith('/api/index_patterns/id/_refresh_fields', {
      method: 'POST',
      query: { meta_fields: ['_id'] },
    });
  });

  test('posts field changes as JSON to the right URI', async function () {
    const request = { version: 'v1', counts: [{ name: 'bytes', count: 2 }] };

    await indexPatternsApiClient.updateFields('id', request);

    expect(fetchSpy).toHaveBeenCalledWith('/api/index_patterns/id/_update_fields', {
      method: 'POST',
      body: JSON.stringify(request),
    });
  });

  test('uses the standard URI to fetch fields for dataset types', async function () {
    const expectedPath = '/api/index_patterns/_fields_for_wildcard';

    await indexPatternsApiClient.getFieldsForWildcard({ type: 'INDEXES' });

    expect(fetchSpy).toHaveBeenLastCalledWith(expectedPath, expect.any(Object));
  });
});
