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

import { isAbsolute, join, relative } from 'path';
import { standardize } from '@osd/cross-platform';
import { copyWorkspacePackages } from '@osd/pm';

import { read, write, Task } from '../lib';

// The extract-zip shim resolution only redirects devDependencies, which are not
// installed in the build, and scripts/extract_zip_shim is not copied into it, so
// yarn would fail on the missing directory.
const EXTRACT_ZIP_SHIM_RESOLUTION = 'file:./scripts/extract_zip_shim';
const FILE_LINK_PREFIX = 'file:';

// Other `file:` resolutions, such as the decode-uri-component shim, redirect
// production dependencies, so they must stay in the build. Their relative paths
// are resolved from the build directory, where the target does not exist, so
// rewrite them to point back to the repo. This matches how copyYarnLock rewrites
// the same links in the build yarn.lock, which keeps `--frozen-lockfile` happy.
// yarn copies `file:` packages into node_modules, so the distributable does not
// depend on the repo afterwards.
export const getBuildResolutions = (
  resolutions: Record<string, string> = {},
  repoRoot?: string,
  buildRoot?: string
) =>
  Object.fromEntries(
    Object.entries(resolutions)
      .filter(([, value]) => value !== EXTRACT_ZIP_SHIM_RESOLUTION)
      .map(([name, value]) => {
        if (!repoRoot || !buildRoot || !value.startsWith(FILE_LINK_PREFIX)) {
          return [name, value];
        }

        const target = value.slice(FILE_LINK_PREFIX.length);
        if (isAbsolute(target)) {
          return [name, value];
        }

        return [
          name,
          `${FILE_LINK_PREFIX}${standardize(relative(buildRoot, join(repoRoot, target)))}`,
        ];
      })
  );

export const CreatePackageJson: Task = {
  description: 'Creating build-ready version of package.json',

  async run(config, log, build) {
    const pkg = config.getOpenSearchDashboardsPkg();

    const newPkg = {
      name: pkg.name,
      private: true,
      description: pkg.description,
      keywords: pkg.keywords,
      version: config.getBuildVersion(),
      branch: pkg.branch,
      build: {
        number: config.getBuildNumber(),
        sha: config.getBuildSha(),
        distributable: true,
        release: config.isRelease,
      },
      repository: pkg.repository,
      engines: {
        node: pkg.engines.node,
      },
      resolutions: getBuildResolutions(
        pkg.resolutions,
        config.resolveFromRepo(),
        build.resolvePath()
      ),
      workspaces: pkg.workspaces,
      dependencies: pkg.dependencies,
    };

    await write(build.resolvePath('package.json'), JSON.stringify(newPkg, null, '  '));
  },
};

export const RemovePackageJsonDeps: Task = {
  description: 'Removing dependencies from package.json',

  async run(config, log, build) {
    const path = build.resolvePath('package.json');
    const pkg = JSON.parse(await read(path));

    delete pkg.dependencies;
    delete pkg.private;
    delete pkg.resolutions;

    await write(build.resolvePath('package.json'), JSON.stringify(pkg, null, '  '));
  },
};

export const RemoveWorkspaces: Task = {
  description: 'Remove workspace artifacts',

  async run(config, log, build) {
    await copyWorkspacePackages(build.resolvePath());

    const path = build.resolvePath('package.json');
    const pkg = JSON.parse(await read(path));

    delete pkg.workspaces;

    await write(build.resolvePath('package.json'), JSON.stringify(pkg, null, '  '));
  },
};
