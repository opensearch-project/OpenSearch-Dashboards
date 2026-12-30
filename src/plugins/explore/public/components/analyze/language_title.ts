/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

interface LanguageServiceLike {
  getLanguageService?: () => {
    getLanguage?: (languageId: string) => { title?: string } | undefined;
  };
}

/**
 * How a query language reads to a person: the title it is registered with, or its id in capitals
 * when it has none.
 */
export const getLanguageTitle = (queryString: LanguageServiceLike, languageId?: string): string => {
  const id = String(languageId || '');
  // The language service is the data plugin's; a page without it still has the id to show.
  return queryString.getLanguageService?.()?.getLanguage?.(id)?.title || id.toUpperCase();
};
