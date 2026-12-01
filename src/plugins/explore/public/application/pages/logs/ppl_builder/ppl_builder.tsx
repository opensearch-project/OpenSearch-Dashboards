/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import './ppl_builder.scss';

import React, { useCallback, useMemo, useReducer, useRef, useState, useEffect } from 'react';
import { i18n } from '@osd/i18n';
import { isValidTimeField } from '../../../../../../data/common';
import type { DataView } from '../../../../../../data/common';
import { useOpenSearchDashboards } from '../../../../../../opensearch_dashboards_react/public';
import { ExploreServices } from '../../../../types';
import { createHistogramConfigs } from '../../../../components/chart/utils';
import type { SourceTypeVisualBuilder } from '../../../../services/source_type_registry';
import { createBuilderReducer, sortableColumns } from './build_ppl';
import {
  VisualBuilderContext,
  defaultAggregationFor,
  pplVisualBuilder,
} from './visual_builder_language';
import { Aggregation, PPLBuilderState, WhereFilter, emptyState } from './types';
import { SearchBox } from './search_box';
import { AggregationRow } from './aggregation_row';
import { SortRow } from './sort_row';
import { GroupByRow } from './group_by_row';
import { WhereRow } from './where_row';
import { AddMetricMenu } from './add_metric_menu';
import {
  BuilderProfile,
  ResolvedFilterPreset,
  activeScopeId,
  applyScope,
  availableFor,
  appendSearchExpression,
  isScopeFilter,
  prioritizeFields,
  resolveFilterPresets,
  variantCandidates,
} from './builder_profile';
import { QuickFilterMenu, ScopeSwitch } from './profile_controls';
import { FieldLabelContext, createFieldLabeler } from './field_labels';
import { useFieldData } from './use_field_data';
import { usePopulatedFields } from './use_populated_fields';
import { useDatasetContext } from '../../../context';
import { ControlGroup, GhostAddButton } from '../../../components/query_builder';
import { isImeComposing } from '../../../../../../../core/public/utils';

interface PPLBuilderProps {
  initialState?: PPLBuilderState;
  /** The language the builder writes and reads. Defaults to PPL. */
  language?: SourceTypeVisualBuilder;
  datasetOverride?: DataView;
  /** Changes each time a query finishes, so the language's `getFields` is asked again. */
  fieldsRefreshKey?: string | null;
  onQueryChange: (query: string, state: PPLBuilderState) => void;
  onRun?: () => void;
  /** Curates the builder for one kind of data: scope switch, quick filters, metrics, fields. */
  profile?: BuilderProfile;
}

const CHART_BAR_TARGET = 15;

export const PPLBuilder: React.FC<PPLBuilderProps> = ({
  initialState,
  language = pplVisualBuilder,
  datasetOverride,
  fieldsRefreshKey,
  onQueryChange,
  onRun,
  profile,
}) => {
  const { services } = useOpenSearchDashboards<ExploreServices>();
  const { dataset: contextDataset } = useDatasetContext();
  const dataset = datasetOverride ?? contextDataset;
  const reducer = useMemo(() => createBuilderReducer(language.aggregationColumn), [language]);
  const [state, dispatch] = useReducer(
    reducer,
    initialState ?? null,
    (seed) => seed ?? emptyState()
  );
  // The latest state, for handlers that add to it without re-creating on every keystroke.
  const stateRef = useRef(state);
  stateRef.current = state;
  const {
    fieldNames,
    numericAndAggregatableNames,
    numericFieldNames,
    groupByFieldNames,
    timeFieldName,
    getFieldType,
    isUntypedSourceField,
    getValues,
  } = useFieldData(dataset, { getFields: language.getFields, refreshKey: fieldsRefreshKey });

  // A profile puts the fields that matter for its data first and offers only presets whose
  // fields the dataset has.
  const pickerFieldNames = useMemo(
    () => (profile ? prioritizeFields(fieldNames, profile.fieldPriority) : fieldNames),
    [profile, fieldNames]
  );
  const pickerGroupByNames = useMemo(
    () =>
      profile ? prioritizeFields(groupByFieldNames, profile.groupBySuggestions) : groupByFieldNames,
    [profile, groupByFieldNames]
  );
  const profileScopes = useMemo(
    () => (profile ? availableFor(profile.scopes, fieldNames) : []),
    [profile, fieldNames]
  );
  // Which of a quick filter's alternative field names hold data, found when the builder opens so
  // the menu never changes under the user (a dataset can map both OpenTelemetry names for a
  // signal and fill only one).
  const populatedFields = usePopulatedFields(
    profile ? dataset : undefined,
    useMemo(
      () => (profile ? variantCandidates(profile.filterPresets, fieldNames) : []),
      [profile, fieldNames]
    )
  );
  const profileFilterPresets = useMemo(
    () => (profile ? resolveFilterPresets(profile.filterPresets, fieldNames, populatedFields) : []),
    [profile, fieldNames, populatedFields]
  );
  const profileMeasures = useMemo(
    () => (profile ? availableFor(profile.measures, fieldNames) : undefined),
    [profile, fieldNames]
  );

  const deriveAutoInterval = useCallback((): string => {
    if (!dataset?.timeFieldName) return '1m';
    // The interval comes from a date histogram config, which rejects (with an error toast) a time
    // field it can't aggregate on, e.g. one a source lists without `aggregatable`.
    const timeField = dataset.fields?.getByName?.(dataset.timeFieldName);
    // The data view's field, not its spec: it reads a missing `aggregatable` as false, as aggs do.
    if (!timeField || !isValidTimeField(timeField)) return '1m';
    try {
      const configs = createHistogramConfigs(
        dataset,
        'auto',
        services.data,
        services.uiSettings,
        undefined,
        CHART_BAR_TARGET
      );
      const bucketAgg = configs?.aggs?.[1] as any;
      return bucketAgg?.buckets?.getInterval?.()?.expression || '1m';
    } catch {
      return '1m';
    }
  }, [services, dataset]);

  const autoInterval = useMemo(() => deriveAutoInterval(), [deriveAutoInterval]);

  const query = useMemo(() => language.build(state, getFieldType), [language, state, getFieldType]);

  const onQueryChangeRef = useRef(onQueryChange);
  onQueryChangeRef.current = onQueryChange;
  useEffect(() => {
    onQueryChangeRef.current(query, state);
  }, [query, state]);

  const onSearchChange = useCallback(
    (text: string) => {
      dispatch({ type: 'SET_SEARCH_EXPRESSION', searchExpression: text });
    },
    [dispatch]
  );

  const hasAggregation = state.aggregations.length > 0;

  const [showGroupBy, setShowGroupBy] = useState(
    () => !!(initialState && (initialState.groupBy.fields.length > 0 || initialState.groupBy.span))
  );
  // Auto-focus the field picker only when group-by is revealed by a click, not when seeded.
  const [autoOpenGroupBy, setAutoOpenGroupBy] = useState(false);

  const expandGroupBy = useCallback(() => {
    if (state.aggregations.length === 0) {
      dispatch({ type: 'ADD_AGGREGATION', agg: { fn: defaultAggregationFor(language) } });
    }
    setShowGroupBy(true);
    setAutoOpenGroupBy(true);
  }, [state.aggregations.length, language]);

  // Group-by requires an aggregation; collapse and reset it once the last one is removed.
  useEffect(() => {
    if (!hasAggregation) {
      setShowGroupBy(false);
      setAutoOpenGroupBy(false);
      dispatch({ type: 'RESET_GROUPBY' });
    }
  }, [hasAggregation]);

  const sortColumns = useMemo(
    () => (hasAggregation ? sortableColumns(state, language.aggregationColumn) : fieldNames),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [hasAggregation, state.aggregations, state.groupBy.fields, fieldNames, language]
  );

  const addSpan = () => {
    dispatch({
      type: 'SET_SPAN',
      span: { field: timeFieldName, interval: deriveAutoInterval(), auto: true },
    });
  };

  const onKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && !isImeComposing(e)) {
        e.preventDefault();
        onRun?.();
      }
    },
    [onRun]
  );

  const activeScope = useMemo(
    () => (profile ? activeScopeId(profileScopes, state.filters) : undefined),
    [profile, profileScopes, state.filters]
  );
  const isScopeChip = useCallback(
    (filter: WhereFilter) => !!profile && isScopeFilter(profileScopes, activeScope, filter),
    [profile, profileScopes, activeScope]
  );
  const fieldLabeler = useMemo(() => createFieldLabeler(profile?.fieldLabels), [profile]);
  const onScopeChange = useCallback(
    (scopeId: string) =>
      dispatch({
        type: 'INIT',
        state: { ...state, filters: applyScope(profileScopes, state.filters, scopeId) },
      }),
    [profileScopes, state]
  );
  const onAddQuickFilter = useCallback((resolved: ResolvedFilterPreset) => {
    resolved.filters.forEach((filter) => dispatch({ type: 'ADD_FILTER', filter }));
    if (resolved.searchExpression) {
      const addition = resolved.searchExpression;
      dispatch({
        type: 'SET_SEARCH_EXPRESSION',
        searchExpression: appendSearchExpression(stateRef.current.searchExpression, addition),
      });
    }
  }, []);
  const onAddMeasure = useCallback(
    (agg: Partial<Aggregation>) => dispatch({ type: 'ADD_AGGREGATION', agg }),
    []
  );

  const builder = (
    <div className="plqBuilder" data-test-subj="pplBuilder" onKeyDown={onKeyDown}>
      {profile && activeScope && profileScopes.length > 1 && (
        <div className="plqRow">
          <ScopeSwitch
            label={profile.scopeLabel}
            scopes={profileScopes}
            activeId={activeScope}
            onChange={onScopeChange}
          />
        </div>
      )}
      <div className="plqRow">
        <span className="plqRow__label">
          {i18n.translate('explore.pplBuilder.searchFor', { defaultMessage: 'Search for' })}
        </span>
        <div className="plqSearchBoxWrap">
          <SearchBox
            value={state.searchExpression}
            fieldNames={pickerFieldNames}
            placeholder={profile?.searchPlaceholder}
            onRequestValues={getValues}
            onChange={onSearchChange}
            onRun={onRun}
            // The search box's autocomplete parses PPL's search syntax.
            autocomplete={language === pplVisualBuilder}
          />
        </div>
      </div>

      <div className="plqRow plqRow--builder">
        <WhereRow
          filters={state.filters}
          fieldNames={pickerFieldNames}
          getFieldType={getFieldType}
          isUntypedSourceField={isUntypedSourceField}
          getValues={getValues}
          dispatch={dispatch}
          isHidden={profile ? isScopeChip : undefined}
        />
        {profile && <QuickFilterMenu presets={profileFilterPresets} onAdd={onAddQuickFilter} />}

        {hasAggregation ? (
          <ControlGroup
            className="plqGroup--wrap"
            label={i18n.translate('explore.pplBuilder.aggregations', {
              defaultMessage: 'Aggregations',
            })}
            dataTestSubj="pplBuilderStats"
          >
            {state.aggregations.map((agg, idx) => (
              <AggregationRow
                key={agg.id}
                agg={agg}
                idx={idx}
                numericFieldOptions={numericFieldNames}
                anyFieldOptions={numericAndAggregatableNames}
                dispatch={dispatch}
              />
            ))}
            <AddMetricMenu
              hasMetrics
              measures={profileMeasures}
              onAddMeasure={onAddMeasure}
              onAdd={(fn) => dispatch({ type: 'ADD_AGGREGATION', agg: { fn } })}
              dataTestSubj="pplBuilderAddAggregation"
            />
          </ControlGroup>
        ) : (
          <AddMetricMenu
            measures={profileMeasures}
            onAddMeasure={onAddMeasure}
            onAdd={(fn) => dispatch({ type: 'ADD_AGGREGATION', agg: { fn } })}
            dataTestSubj="pplBuilderAddAggregation"
          />
        )}

        {showGroupBy ? (
          <GroupByRow
            groupBy={state.groupBy}
            options={pickerGroupByNames}
            timeFieldName={timeFieldName}
            autoInterval={autoInterval}
            onAddSpan={addSpan}
            autoOpen={autoOpenGroupBy}
            dispatch={dispatch}
          />
        ) : (
          <GhostAddButton
            label={i18n.translate('explore.pplBuilder.addGroupBy', { defaultMessage: 'Group by' })}
            onClick={expandGroupBy}
            dataTestSubj="pplBuilderAddGroupBy"
          />
        )}

        <span className="plqSpacer" />
        <span className="plqDivider" />
        <SortRow sort={state.sort} columns={sortColumns} dispatch={dispatch} />
      </div>
    </div>
  );

  // The rows' menus read the language's options from this context.
  return (
    <VisualBuilderContext.Provider value={language}>
      <FieldLabelContext.Provider value={fieldLabeler}>{builder}</FieldLabelContext.Provider>
    </VisualBuilderContext.Provider>
  );
};
