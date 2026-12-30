/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import dompurify from 'dompurify';
import { sanitizeHtml } from './sanitize_html';

describe('sanitizeHtml', () => {
  it('preserves target="_blank" and enforces rel="noopener noreferrer" on anchor tags', () => {
    const result = sanitizeHtml('<a href="https://example.com" target="_blank">Link</a>');
    expect(result).toContain('href="https://example.com"');
    expect(result).toContain('target="_blank"');
    expect(result).toContain('rel="noopener noreferrer"');
  });

  it('preserves target="_self" without adding rel="noopener noreferrer"', () => {
    const result = sanitizeHtml('<a href="https://example.com" target="_self">Link</a>');
    expect(result).toContain('target="_self"');
    expect(result).not.toContain('rel="noopener noreferrer"');
  });

  it('strips unsafe scripts and event handlers', () => {
    const result = sanitizeHtml(
      '<script>alert("xss")</script><a href="https://example.com" onclick="alert(1)" target="_blank">Safe</a>'
    );
    expect(result).not.toContain('<script>');
    expect(result).not.toContain('onclick');
    expect(result).toContain('target="_blank"');
    expect(result).toContain('rel="noopener noreferrer"');
  });

  it('preserves existing rel tokens while adding noopener and noreferrer', () => {
    const result = sanitizeHtml(
      '<a href="https://example.com" target="_blank" rel="nofollow">Link</a>'
    );
    expect(result).toContain('target="_blank"');
    expect(result).toContain('rel="nofollow noopener noreferrer"');
  });

  it('strips unexpected link target values', () => {
    const result = sanitizeHtml(
      '<a href="https://example.com" target="javascript:alert(1)">Link</a>'
    );
    expect(result).not.toContain('target=');
  });

  it('does not mutate the global dompurify singleton', () => {
    sanitizeHtml('<a href="https://example.com" target="_blank">Link</a>');
    const globalResult = dompurify.sanitize(
      '<a href="https://example.com" target="_blank">Link</a>'
    );
    expect(globalResult).not.toContain('target="_blank"');
    expect(globalResult).not.toContain('rel="noopener noreferrer"');
  });
});
