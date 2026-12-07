/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import dompurify from 'dompurify';

let hooksRegistered = false;

const ensureHooksRegistered = () => {
  if (hooksRegistered || typeof dompurify.addHook !== 'function') {
    return;
  }
  hooksRegistered = true;

  dompurify.addHook('afterSanitizeElements', (node) => {
    if (node instanceof Element && node.tagName?.toUpperCase() === 'A') {
      const target = node.getAttribute('target');
      if (target && target !== '_self') {
        node.setAttribute('rel', 'noopener noreferrer');
      }
    }
  });
};

/**
 * Sanitizes HTML produced by field formatters while preserving the `target`
 * attribute on links (e.g., `target="_blank"` for "Open in new tab") and
 * enforcing `rel="noopener noreferrer"` when `target` is not `_self`.
 */
export const sanitizeHtml = (html: string): string => {
  ensureHooksRegistered();
  return dompurify.sanitize(html, { ADD_ATTR: ['target'] });
};
