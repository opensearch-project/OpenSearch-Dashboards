/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * @elastic/charts@31 was compiled against uuid@3 and reads the v4 generator
 * from a default import (`__importDefault(require('uuid')).default.v4()`).
 * uuid@11 only has named exports and marks itself `__esModule`, so that
 * default is undefined and every <Chart> without an explicit id throws.
 *
 * Copy the named exports onto a plain object. Without `__esModule`,
 * `__importDefault` wraps it as `{ default: <this object> }`, so both the
 * default access and the named `uuid.v1()` access in charts keep working.
 * Only requests for `uuid` issued from @elastic/charts are routed here, see
 * webpack.config.js.
 */
module.exports = { ...require('uuid') };
