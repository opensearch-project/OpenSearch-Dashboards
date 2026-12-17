/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useRef } from 'react';
import { i18n } from '@osd/i18n';
import { Dataset, EMPTY_QUERY } from '../../../../../data/common';
import { useOpenSearchDashboards } from '../../../../../opensearch_dashboards_react/public';
import { ExploreServices } from '../../../types';
import {
  getSourceTypeRegistry,
  SourceTypeDefinition,
} from '../../../services/source_type_registry';
import { getDatasetTypeConfig } from '../../utils/requires_explicit_run';
import { initialQueryStatus, SupportLanguageType } from '../query_builder/query_builder';
import { useEditorOperations } from './use_editor_operations';
import { useQueryBuilderState } from './use_query_builder_state';

/**
 * The language to open a source's default dataset in: the dataset's own (`resolveDefaultDataset`
 * sets it, as for Explore's query panel) when its type runs it, else the type's first language.
 */
const languageFor = (services: ExploreServices, dataset: Dataset, current: string): string => {
  const typeLanguages = getDatasetTypeConfig(
    services.data.query.queryString,
    dataset.type
  )?.supportedLanguages(dataset);
  if (dataset.language && (!typeLanguages || typeLanguages.includes(dataset.language))) {
    return dataset.language;
  }
  return typeLanguages?.[0] ?? dataset.language ?? current;
};

/**
 * Switches the visualization editor to a source type, as the query panel's "Source type" column
 * does in Explore: opens the source's default dataset (`resolveDefaultDataset`, on the flavor the
 * editor charts the source on) in the dataset's language, with an empty editor and no results.
 * Nothing runs, as after a dataset pick: the editor runs a query only on Run or Refresh, so a
 * dataset type that requires an explicit Run (meta.requiresExplicitRun) is respected too.
 */
export const useSwitchSourceType = () => {
  const { services } = useOpenSearchDashboards<ExploreServices>();
  const { queryBuilder } = useQueryBuilderState();
  const { clearEditor, focusEditor } = useEditorOperations();

  // The pending editor focus is cancelled on unmount, as in Explore's source switch.
  const pendingTimeouts = useRef<Set<ReturnType<typeof setTimeout>>>(new Set());
  useEffect(() => {
    const timeouts = pendingTimeouts.current;
    return () => {
      timeouts.forEach(clearTimeout);
      timeouts.clear();
    };
  }, []);
  const schedule = useCallback((callback: () => void, delay: number) => {
    const id = setTimeout(() => {
      pendingTimeouts.current.delete(id);
      callback();
    }, delay);
    pendingTimeouts.current.add(id);
  }, []);

  return useCallback(
    async (sourceType: SourceTypeDefinition): Promise<void> => {
      const registry = getSourceTypeRegistry();
      const flavor = registry.getVisualizationFlavor(sourceType) ?? null;
      const queryString = services.data.query.queryString;
      try {
        const target = await sourceType.resolveDefaultDataset({ data: services.data, flavor });
        if (!target) {
          services.notifications?.toasts.addWarning({
            title: i18n.translate('explore.sourceType.noDataset', {
              defaultMessage: 'No {sourceType} dataset found to query',
              values: { sourceType: registry.getLabel(sourceType, flavor) },
            }),
          });
          return;
        }

        // The editor reads the dataset's data view from the cache, as after a dataset pick. If it
        // can't be cached, the switch stops here with the reason (below), and the editor stays on
        // its current source rather than opening a dataset it can't load.
        await queryString.getDatasetService().cacheDataset(
          target,
          {
            uiSettings: services.uiSettings,
            savedObjects: services.savedObjects,
            notifications: services.notifications,
            http: services.http,
            data: services.data,
          },
          false,
          target.signalType
        );

        const language = languageFor(
          services,
          target,
          queryBuilder.queryState$.getValue().language
        );
        // Query mode with an empty editor, as on a language switch.
        clearEditor();
        // The dataset first: a language change re-resolves the dataset from the shared query, which
        // this update sets. The previous language's options (e.g. PromQL's step) don't apply.
        queryBuilder.updateQueryState({
          query: EMPTY_QUERY.QUERY,
          language,
          dataset: target,
          queryOptions: undefined,
        });
        // The chart waits for Run: the previous source's results aren't this source's.
        queryBuilder.clearResultState();
        queryBuilder.updateQueryEditorState({
          languageType: language as SupportLanguageType,
          isQueryEditorDirty: true,
          queryStatus: initialQueryStatus,
        });
        schedule(() => focusEditor(true), 100);
      } catch (error) {
        services.notifications?.toasts.addError(error as Error, {
          title: i18n.translate('explore.sourceType.switchError', {
            defaultMessage: 'Could not switch source type',
          }),
        });
      }
    },
    [services, queryBuilder, clearEditor, focusEditor, schedule]
  );
};
