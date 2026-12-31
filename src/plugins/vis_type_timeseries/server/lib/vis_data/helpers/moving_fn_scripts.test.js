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

import { MODEL_TYPES } from '../../../../common/model_options';
import { MODEL_SCRIPTS } from './moving_fn_scripts';

describe('src/legacy/core_plugins/metrics/server/lib/vis_data/helpers/moving_fn_scripts.js', () => {
  describe('MODEL_SCRIPTS', () => {
    let bucket;

    beforeEach(() => {
      bucket = {
        alpha: 0.1,
        beta: 0.2,
        gamma: 0.3,
        period: 5,
        multiplicative: true,
      };
    });

    test('should return an expected result of the UNWEIGHTED model type', () => {
      expect(MODEL_SCRIPTS[MODEL_TYPES.UNWEIGHTED](bucket)).toBe(
        'MovingFunctions.unweightedAvg(values)'
      );
    });

    test('should return an expected result of the WEIGHTED_LINEAR model type', () => {
      expect(MODEL_SCRIPTS[MODEL_TYPES.WEIGHTED_LINEAR](bucket)).toBe(
        'MovingFunctions.linearWeightedAvg(values)'
      );
    });

    test('should return an expected result of the WEIGHTED_EXPONENTIAL model type', () => {
      // Previously: 'MovingFunctions.ewma(values, 0.1)'
      expect(MODEL_SCRIPTS[MODEL_TYPES.WEIGHTED_EXPONENTIAL](bucket)).toEqual({
        source: 'MovingFunctions.ewma(values, params.alpha)',
        lang: 'painless',
        params: { alpha: 0.1 },
      });
    });

    test('should return an expected result of the WEIGHTED_EXPONENTIAL_DOUBLE model type', () => {
      // Previously: 'MovingFunctions.holt(values, 0.1, 0.2)'
      expect(MODEL_SCRIPTS[MODEL_TYPES.WEIGHTED_EXPONENTIAL_DOUBLE](bucket)).toEqual({
        source: 'MovingFunctions.holt(values, params.alpha, params.beta)',
        lang: 'painless',
        params: { alpha: 0.1, beta: 0.2 },
      });
    });

    test('should return an expected result of the WEIGHTED_EXPONENTIAL_TRIPLE model type', () => {
      // Previously:
      // 'if (values.length > 5*2) {MovingFunctions.holtWinters(values, 0.1, 0.2, 0.3, 5, true)}'
      expect(MODEL_SCRIPTS[MODEL_TYPES.WEIGHTED_EXPONENTIAL_TRIPLE](bucket)).toEqual({
        source:
          'if (values.length > params.period*2) {MovingFunctions.holtWinters(values, params.alpha, params.beta, params.gamma, params.period, params.multiplicative)}',
        lang: 'painless',
        params: { alpha: 0.1, beta: 0.2, gamma: 0.3, period: 5, multiplicative: true },
      });
    });

    test('should convert numeric strings and boolean strings in settings', () => {
      expect(
        MODEL_SCRIPTS[MODEL_TYPES.WEIGHTED_EXPONENTIAL_TRIPLE]({
          alpha: '0.1',
          beta: '0.2',
          gamma: '0.3',
          period: '5',
          multiplicative: 'false',
        }).params
      ).toEqual({ alpha: 0.1, beta: 0.2, gamma: 0.3, period: 5, multiplicative: false });
    });

    test('should never write settings into the script source', () => {
      const { source } = MODEL_SCRIPTS[MODEL_TYPES.WEIGHTED_EXPONENTIAL]({
        alpha: '0.1); Math.random(',
      });
      expect(source).toBe('MovingFunctions.ewma(values, params.alpha)');
    });
  });
});
