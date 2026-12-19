/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import dompurify, { DOMPurify } from 'dompurify';

const SAFE_LINK_TARGETS = new Set(['_self', '_blank', '_parent', '_top']);

let scopedPurifier: DOMPurify | null = null;

const getPurifier = (): DOMPurify => {
  if (scopedPurifier) {
    return scopedPurifier;
  }

  // Create an isolated DOMPurify instance when available so hooks do not
  // mutate the shared global dompurify singleton. Fall back to the default
  // export when dompurify is mocked in unit tests.
  const instance =
    typeof dompurify === 'function' && typeof window !== 'undefined'
      ? (dompurify as unknown as (root: Window) => DOMPurify)(window)
      : dompurify;

  if (typeof instance.addHook === 'function') {
    instance.addHook('afterSanitizeElements', (node) => {
      if (node instanceof Element && node.tagName?.toUpperCase() === 'A') {
        const target = node.getAttribute('target');
        if (!target) {
          return;
        }
        if (!SAFE_LINK_TARGETS.has(target)) {
          node.removeAttribute('target');
          return;
        }
        if (target !== '_self') {
          const existingRel = node.getAttribute('rel') || '';
          const relTokens = new Set(existingRel.split(/\s+/).filter(Boolean));
          relTokens.add('noopener');
          relTokens.add('noreferrer');
          node.setAttribute('rel', Array.from(relTokens).join(' '));
        }
      }
    });

    scopedPurifier = instance;
  }

  return instance;
};

/**
 * Sanitizes HTML produced by field formatters while preserving the `target`
 * attribute on links (e.g., `target="_blank"` for "Open in new tab") and
 * enforcing `rel="noopener noreferrer"` when `target` is not `_self`.
 */
export const sanitizeHtml = (html: string): string => {
  return getPurifier().sanitize(html, { ADD_ATTR: ['target'] });
};
