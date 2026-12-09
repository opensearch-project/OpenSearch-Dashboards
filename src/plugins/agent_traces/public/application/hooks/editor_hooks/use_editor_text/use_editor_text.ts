/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useContext } from 'react';
import { EditorContext } from '../../../context';
import { useOpenSearchDashboards } from '../../../../../../opensearch_dashboards_react/public';
import { AgentTracesServices } from '../../../../types';

/**
 * Gives a callback to get editor text. Callback is used to avoid staleness.
 *
 * With no code editor mounted (the query builder is showing), the text is the draft the builder
 * keeps in the query string manager, so Save query, the metrics bar's error link and other readers
 * see the builder's query instead of an empty one.
 */
export const useEditorText = () => {
  const editorRef = useContext(EditorContext);
  const { services } = useOpenSearchDashboards<AgentTracesServices>();

  return useCallback(() => {
    const editor = editorRef.current;
    if (editor) return editor.getValue() || '';
    return String(services?.data?.query?.queryString?.getQuery?.()?.query ?? '');
  }, [editorRef, services]);
};
