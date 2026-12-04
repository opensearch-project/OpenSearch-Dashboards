/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * This module is a CommonJS port of decode-uri-component 0.5.1
 * (https://github.com/SamVerschueren/decode-uri-component).
 */

/**
 * @notice
 * The MIT License (MIT)
 *
 * Copyright (c) 2017, Sam Verschueren <sam.verschueren@gmail.com> (github.com/SamVerschueren)
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in
 * all copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE.
 */

// decode-uri-component <= 0.4.2 is affected by GHSA-vcc3-ghjq-m6fr and
// <= 0.5.0 by GHSA-qr28-fpjm-wq7f: both are denials of service through
// malformed percent-encoded input. 0.5.1 is the only patched release, but
// since 0.3.0 the package is ESM-only. 2.19 runs on Node 18, where require()
// cannot load ES modules, and its consumers -- query-string 6 (server and
// browser code) and source-map-resolve (build tooling) -- call
// `require('decode-uri-component')` synchronously. A `**/decode-uri-component`
// resolution therefore points the package name at this CommonJS port of the
// 0.5.1 implementation. Behaviour matches 0.5.1; only the module format and
// syntax differ.
//
// Written in ES5: everything under scripts/ runs before the Node version check,
// so .eslintrc.js restricts this directory to untranspiled syntax.

// Matches one or more consecutive percent-encoded bytes (e.g. `%C3%A5`).
var multiMatcher = /(%[a-f0-9]{2})+/gi;
var hexPair = /^[a-f\d]{2}$/i;
var PERCENT = 37;

// Read a `%XX` sequence at `position`, returning the byte value and where to
// continue scanning.
function parsePercentByte(input, position) {
  if (input.charCodeAt(position) !== PERCENT || position + 3 > input.length) {
    return undefined;
  }

  var digits = input.slice(position + 1, position + 3);

  if (!hexPair.test(digits)) {
    return undefined;
  }

  return { byte: parseInt(digits, 16), next: position + 3 };
}

// Return how many bytes a UTF-8 code point needs based on its lead byte.
// Returns 0 for continuation bytes and other invalid lead bytes.
function utf8SequenceLength(byte) {
  if (byte <= 0x7f) {
    return 1;
  }

  // Start at 0xC2 to exclude overlong 2-byte encodings (0xC0/0xC1).
  if (byte >= 0xc2 && byte <= 0xdf) {
    return 2;
  }

  if (byte >= 0xe0 && byte <= 0xef) {
    return 3;
  }

  if (byte >= 0xf0 && byte <= 0xf4) {
    return 4;
  }

  return 0;
}

function isContinuationByte(byte) {
  return byte >= 0x80 && byte <= 0xbf;
}

// Decode as much of `input` as possible without throwing. Scans left-to-right
// in O(n), decoding valid UTF-8 runs and leaving the rest literal.
function decode(input) {
  try {
    return decodeURIComponent(input);
  } catch (error) {
    var output = '';
    var position = 0;

    while (position < input.length) {
      if (input.charCodeAt(position) !== PERCENT) {
        output += input.charAt(position);
        position++;
        continue;
      }

      var firstByte = parsePercentByte(input, position);

      // `%` not followed by two hex digits (e.g. `%` or `%G`).
      if (!firstByte) {
        output += input.charAt(position);
        position++;
        continue;
      }

      var sequenceLength = utf8SequenceLength(firstByte.byte);

      // Continuation byte or invalid lead byte -- emit one `%XX` literally.
      if (sequenceLength === 0) {
        var pair = input.slice(position, position + 6);

        // UTF-16 BOM byte pairs become two replacement characters.
        if (pair === '%FE%FF' || pair === '%FF%FE') {
          output += '\uFFFD\uFFFD';
          position += 6;
          continue;
        }

        output += input.slice(position, position + 3);
        position += 3;
        continue;
      }

      var end = firstByte.next;
      var validSequence = true;

      for (var index = 1; index < sequenceLength; index++) {
        var nextByte = parsePercentByte(input, end);

        if (!nextByte || !isContinuationByte(nextByte.byte)) {
          validSequence = false;
          break;
        }

        end = nextByte.next;
      }

      if (validSequence) {
        var decoded;

        try {
          decoded = decodeURIComponent(input.slice(position, end));
        } catch (sequenceError) {
          // Invalid UTF-8 despite correct structure -- emit the first byte
          // literally below.
          decoded = undefined;
        }

        if (decoded !== undefined) {
          output += decoded;
          position = end;
          continue;
        }
      }

      // Missing continuation bytes or decode failure -- emit the first byte
      // literally.
      var literal = input.slice(position, position + 3);

      // A truncated `%C2` becomes a replacement character.
      output += literal === '%C2' ? '\uFFFD' : literal;
      position += 3;
    }

    return output;
  }
}

function customDecodeURIComponent(input) {
  // Decode each percent-encoded run in place in a single pass. Decoded output
  // is never rescanned.
  return input.replace(multiMatcher, function (run) {
    return decode(run);
  });
}

function decodeUriComponent(encodedURI) {
  if (typeof encodedURI !== 'string') {
    throw new TypeError(
      'Expected `encodedURI` to be of type `string`, got `' + typeof encodedURI + '`'
    );
  }

  try {
    // Try the built in decoder first
    return decodeURIComponent(encodedURI);
  } catch (error) {
    // Fallback to a more advanced decoder
    return customDecodeURIComponent(encodedURI);
  }
}

module.exports = decodeUriComponent;
// 0.5.1 has a default export; keep `import decode from 'decode-uri-component'`
// working for any consumer compiled with ESM interop.
module.exports.default = decodeUriComponent;
