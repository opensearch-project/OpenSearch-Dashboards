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

import path from 'path';
import os from 'os';

import del from 'del';
import { globSync } from 'glob';

import { analyzeArchive, extractArchive } from './zip';

describe('opensearchDashboards cli', function () {
  describe('zip', function () {
    const repliesPath = path.resolve(__dirname, '__fixtures__', 'replies');
    const archivePath = path.resolve(repliesPath, 'test_plugin.zip');

    let tempPath;

    beforeEach(() => {
      const randomDir = Math.random().toString(36);
      tempPath = path.resolve(os.tmpdir(), randomDir);
    });

    afterEach(async () => {
      await del(tempPath, { force: true });
    });

    describe('analyzeArchive', function () {
      it('returns array of plugins', async () => {
        const packages = await analyzeArchive(archivePath);
        expect(packages).toMatchInlineSnapshot(`
          Array [
            Object {
              "id": "testPlugin",
              "opensearchDashboardsVersion": "1.0.0",
              "stripPrefix": "opensearch-dashboards/test-plugin",
            },
          ]
        `);
      });
    });

    describe('extractArchive', () => {
      it('extracts files using the extractPath filter', async () => {
        const archive = path.resolve(repliesPath, 'test_plugin.zip');
        await extractArchive(archive, tempPath, 'opensearch-dashboards/test-plugin');

        expect(globSync('**/*', { cwd: tempPath, posix: true }).sort()).toMatchInlineSnapshot(`
          Array [
            "bin",
            "bin/executable",
            "bin/not-executable",
            "node_modules",
            "node_modules/some-package",
            "node_modules/some-package/index.js",
            "node_modules/some-package/package.json",
            "opensearch_dashboards.json",
            "public",
            "public/index.js",
          ]
        `);
      });

      it('does not extract entries whose names merely start with the strip prefix (suffix-safety)', async () => {
        // prefix_confusion.zip contains:
        //   opensearch-dashboards/test-plugin-evil/malware.js  <- must be skipped
        //   opensearch-dashboards/test-plugin/safe.txt         <- must be extracted
        const archive = path.resolve(repliesPath, 'prefix_confusion.zip');
        await extractArchive(archive, tempPath, 'opensearch-dashboards/test-plugin');

        const extracted = globSync('**/*', { cwd: tempPath });
        expect(extracted).toEqual(['safe.txt']);
        expect(extracted).not.toContain('malware.js');
      });

      it('rejects zip-slip path traversal attempts', async () => {
        const archive = path.resolve(repliesPath, 'zip_slip.zip');
        // yauzl v3 may itself reject traversal paths before our guard fires;
        // either rejection is acceptable — both protect against zip-slip.
        await expect(
          extractArchive(archive, tempPath, 'opensearch-dashboards/test-plugin')
        ).rejects.toThrow(/Zip slip detected|invalid relative path/i);
      });
    });

    it('handles a corrupt zip archive', async () => {
      await expect(
        extractArchive(path.resolve(repliesPath, 'corrupt.zip'))
      ).rejects.toThrowErrorMatchingInlineSnapshot(
        `"End of central directory record signature not found. Either not a zip file, or file is truncated."`
      );
    });
  });
});
