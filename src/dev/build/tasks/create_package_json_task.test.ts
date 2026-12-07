/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import path from 'path';
import { standardize } from '@osd/cross-platform';
import { getBuildResolutions } from './create_package_json_task';

describe('getBuildResolutions', () => {
  it('drops the extract-zip shim resolution', () => {
    expect(
      getBuildResolutions({
        '**/extract-zip': 'file:./scripts/extract_zip_shim',
        '**/js-yaml': '^4.3.2',
      })
    ).toEqual({ '**/js-yaml': '^4.3.2' });
  });

  it('keeps all other resolutions', () => {
    const resolutions = { '**/tar': '^7.5.22', '**/js-cookie': '^3.0.8' };
    expect(getBuildResolutions(resolutions)).toEqual(resolutions);
  });

  it('handles missing resolutions', () => {
    expect(getBuildResolutions(undefined)).toEqual({});
  });

  describe('with repo and build roots', () => {
    const repoRoot = path.resolve('/repo');
    const buildRoot = path.join(repoRoot, 'build/opensearch-dashboards');

    it('rewrites relative file: resolutions to point back to the repo', () => {
      expect(
        getBuildResolutions(
          { '**/decode-uri-component': 'file:./scripts/decode_uri_component_shim' },
          repoRoot,
          buildRoot
        )
      ).toEqual({ '**/decode-uri-component': 'file:../../scripts/decode_uri_component_shim' });
    });

    it('matches the path copyYarnLock writes for the same link', () => {
      const target = './scripts/decode_uri_component_shim';
      expect(
        getBuildResolutions({ '**/decode-uri-component': `file:${target}` }, repoRoot, buildRoot)
      ).toEqual({
        '**/decode-uri-component': `file:${standardize(
          path.relative(buildRoot, path.join(repoRoot, target))
        )}`,
      });
    });

    it('still drops the extract-zip shim resolution', () => {
      expect(
        getBuildResolutions(
          { '**/extract-zip': 'file:./scripts/extract_zip_shim' },
          repoRoot,
          buildRoot
        )
      ).toEqual({});
    });

    it('keeps absolute file: and version resolutions unchanged', () => {
      const absolute = `file:${path.resolve('/absolute/pkg')}`;
      expect(
        getBuildResolutions({ '**/a': absolute, '**/tar': '^7.5.22' }, repoRoot, buildRoot)
      ).toEqual({ '**/a': absolute, '**/tar': '^7.5.22' });
    });
  });
});
