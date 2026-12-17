/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { SavedObjectReference } from 'opensearch-dashboards/public';
import { Embeddable, EmbeddableInput, EmbeddableOutput } from '../../../embeddable/public';
import { Filter, IIndexPattern, TimeRange } from '../../../data/public';
import { QueryState, QueryWarning } from '../application/utils/state_management/slices';
import { SortOrder, SavedExplore } from '../types/saved_explore_types';

export interface ExploreInput extends EmbeddableInput {
  timeRange: TimeRange;
  query?: QueryState;
  filters?: Filter[];
  hidePanelTitles?: boolean;
  useSharedCrosshair?: boolean;
  columns?: string[];
  sort?: SortOrder[];
  // attributes and references are used to create embeddables without storing saved object
  attributes?: ExploreByValueAttributes;
  references?: SavedObjectReference[];
}

export interface ExploreOutput extends EmbeddableOutput {
  description?: string;
  editUrl: string;
  indexPatterns?: IIndexPattern[];
  editable: boolean;
  /** Warnings the search strategy attached to the last result, e.g. PARTIAL_RESULT. */
  warnings?: QueryWarning[];
}

export interface ExploreEmbeddable extends Embeddable<ExploreInput, ExploreOutput> {
  type: string;
}

type ExploreByValueAttributes = Pick<
  SavedExplore,
  | 'title'
  | 'description'
  | 'columns'
  | 'sort'
  | 'type'
  | 'visualization'
  | 'uiState'
  | 'kibanaSavedObjectMeta'
>;
