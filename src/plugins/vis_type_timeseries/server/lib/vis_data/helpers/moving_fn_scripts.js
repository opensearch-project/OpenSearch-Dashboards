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

// User supplied settings are passed to the script as params so that they are
// never written into the script source.
const toNumber = (value) => (typeof value === 'string' ? Number(value) : value);
const toBoolean = (value) => {
  if (value === 'true') return true;
  if (value === 'false') return false;
  return value;
};

const painlessScript = (source, params) => ({ source, lang: 'painless', params });

export const MODEL_SCRIPTS = {
  [MODEL_TYPES.UNWEIGHTED]: () => 'MovingFunctions.unweightedAvg(values)',
  [MODEL_TYPES.WEIGHTED_EXPONENTIAL]: ({ alpha }) =>
    painlessScript('MovingFunctions.ewma(values, params.alpha)', { alpha: toNumber(alpha) }),
  [MODEL_TYPES.WEIGHTED_EXPONENTIAL_DOUBLE]: ({ alpha, beta }) =>
    painlessScript('MovingFunctions.holt(values, params.alpha, params.beta)', {
      alpha: toNumber(alpha),
      beta: toNumber(beta),
    }),
  [MODEL_TYPES.WEIGHTED_EXPONENTIAL_TRIPLE]: ({ alpha, beta, gamma, period, multiplicative }) =>
    painlessScript(
      'if (values.length > params.period*2) {MovingFunctions.holtWinters(values, params.alpha, params.beta, params.gamma, params.period, params.multiplicative)}',
      {
        alpha: toNumber(alpha),
        beta: toNumber(beta),
        gamma: toNumber(gamma),
        period: toNumber(period),
        multiplicative: toBoolean(multiplicative),
      }
    ),
  [MODEL_TYPES.WEIGHTED_LINEAR]: () => 'MovingFunctions.linearWeightedAvg(values)',
};
