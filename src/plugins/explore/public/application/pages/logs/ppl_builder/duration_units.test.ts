/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { formatNanosAsDuration, parseDurationToNanos } from './duration_units';

describe('duration units', () => {
  describe('parseDurationToNanos', () => {
    it.each([
      ['500ms', '500000000'],
      ['2s', '2000000000'],
      ['1.5s', '1500000000'],
      ['1.5 m', '90000000000'],
      ['2h', '7200000000000'],
      ['300us', '300000'],
      ['300µs', '300000'],
      ['42ns', '42'],
      ['  250MS ', '250000000'],
    ])('reads %s', (text, nanos) => {
      expect(parseDurationToNanos(text)).toBe(nanos);
    });

    it('reads a bare number as milliseconds', () => {
      expect(parseDurationToNanos('250')).toBe('250000000');
    });

    it.each(['', 'fast', '-1s', '1x', '1..5s', 's', '1e3s'])('rejects %p', (text) => {
      expect(parseDurationToNanos(text)).toBeNull();
    });

    it('rejects a value too big to hold exactly', () => {
      expect(parseDurationToNanos('99999999999999d')).toBeNull();
    });
  });

  describe('formatNanosAsDuration', () => {
    it.each([
      ['1000000000', '1s'],
      ['1500000000', '1.5s'],
      ['250000000', '250ms'],
      ['60000000000', '1m'],
      ['86400000000000', '1d'],
      ['1500', '1.5µs'],
      ['7', '7ns'],
      ['0', '0ms'],
    ])('shows %s as %s', (nanos, text) => {
      expect(formatNanosAsDuration(nanos)).toBe(text);
    });

    it('leaves an empty bound empty and an unreadable one as it is', () => {
      expect(formatNanosAsDuration('')).toBe('');
      expect(formatNanosAsDuration('abc')).toBe('abc');
    });

    it('reads back what it wrote', () => {
      ['1000000000', '250000000', '1500000', '90000000000'].forEach((nanos) => {
        expect(parseDurationToNanos(formatNanosAsDuration(nanos))).toBe(nanos);
      });
    });
  });
});
