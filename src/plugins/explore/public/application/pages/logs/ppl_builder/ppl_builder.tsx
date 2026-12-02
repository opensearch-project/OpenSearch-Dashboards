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
  alternateFieldNames,
  applyScope,
  isPresetActive,
  isScopeFilter,
  isStructuralActive,
  localizeProfile,
  matchesShape,
  missingFrom,
  prioritizeFields,
  resolveFilterPresets,
  setStructural,
  togglePreset,
} from './profile';
import { QuickFilterMenu, ScopeSwitch } from './profile_controls';
import {
  DurationFieldsContext,
  FieldLabelContext,
  MeasureLabelContext,
  createFieldLabeler,
} from './field_labels';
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

  // A profile spelled the way this dataset spells its fields (`serviceName` where the profile says
  // `resource.attributes.service.name`), so a dataset that names a signal differently still gets
  // the curated presets.
  const localized = useMemo(
    () => (profile ? localizeProfile(profile, fieldNames) : undefined),
    [profile, fieldNames]
  );
  // A profile puts the fields that matter for its data first.
  const pickerFieldNames = useMemo(
    () => (localized ? prioritizeFields(fieldNames, localized.fieldPriority) : fieldNames),
    [localized, fieldNames]
  );
  const pickerGroupByNames = useMemo(
    () =>
      localized
        ? prioritizeFields(groupByFieldNames, localized.groupBySuggestions)
        : groupByFieldNames,
    [localized, groupByFieldNames]
  );
  // Scopes and measures the dataset can't support stay, switched off with the reason, instead of
  // leaving a builder with parts missing and nothing saying why.
  const profileScopes = useMemo(
    () =>
      (localized?.scopes ?? []).map((scope) => ({
        ...scope,
        missingFields: missingFrom(scope.requiresFields, fieldNames),
      })),
    [localized, fieldNames]
  );
  const profileMeasures = useMemo(
    () =>
      localized?.measures.map((measure) => ({
        ...measure,
        missingFields: missingFrom(measure.requiresFields, fieldNames),
      })),
    [localized, fieldNames]
  );
  const measureLabels = useMemo(
    () =>
      Object.fromEntries(
        (localized?.measures ?? [])
          .filter((measure) => measure.agg.alias)
          .map((measure) => [measure.agg.alias as string, measure.label])
      ),
    [localized]
  );
  const durationFields = useMemo(() => new Set(localized?.durationFields ?? []), [localized]);
  // Which of a quick filter's alternative field names hold data, found when the builder opens (a
  // dataset can map both OpenTelemetry names for a signal and fill only one).
  const { populated: populatedFields, failed: populatedCheckFailed } = usePopulatedFields(
    localized ? dataset : undefined,
    useMemo(
      () => (localized ? alternateFieldNames(localized.filterPresets, fieldNames) : []),
      [localized, fieldNames]
    )
  );
  const resolvedPresets = useMemo(
    () =>
      localized ? resolveFilterPresets(localized.filterPresets, fieldNames, populatedFields) : [],
    [localized, fieldNames, populatedFields]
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
    () => (localized ? activeScopeId(profileScopes, state.filters) : undefined),
    [localized, profileScopes, state.filters]
  );
  const structuralShape = localized?.structuralToggle?.filter;
  const structuralActive = isStructuralActive(state.filters, structuralShape);
  // Filters a control already shows, so they get no chip of their own.
  const isControlledFilter = useCallback(
    (filter: WhereFilter) =>
      !!localized &&
      (isScopeFilter(profileScopes, activeScope, filter) ||
        (!!structuralShape && matchesShape(filter, structuralShape))),
    [localized, profileScopes, activeScope, structuralShape]
  );
  const fieldLabeler = useMemo(() => createFieldLabeler(localized?.fieldLabels), [localized]);
  const onScopeChange = useCallback(
    (scopeId: string) =>
      dispatch({
        type: 'INIT',
        state: { ...state, filters: applyScope(profileScopes, state.filters, scopeId) },
      }),
    [profileScopes, state]
  );
  const onStructuralChange = useCallback(
    (on: boolean) => {
      if (!structuralShape) return;
      dispatch({
        type: 'INIT',
        state: { ...state, filters: setStructural(state.filters, structuralShape, on) },
      });
    },
    [structuralShape, state]
  );
  // A quick filter is on when all of its conditions are in the query, and picking it again takes
  // them out. One that also narrows to a scope (external calls are client spans) sets that too.
  const quickFilters = useMemo(
    () =>
      resolvedPresets.map((resolved) => ({
        ...resolved,
        active:
          isPresetActive(state.filters, resolved) &&
          (!resolved.preset.scopeId || activeScope === resolved.preset.scopeId),
      })),
    [resolvedPresets, state.filters, activeScope]
  );
  const onToggleQuickFilter = useCallback(
    (resolved: ResolvedFilterPreset) => {
      const current = stateRef.current;
      const active = isPresetActive(current.filters, resolved);
      let filters = current.filters;
      if (!active && resolved.preset.scopeId) {
        filters = applyScope(profileScopes, filters, resolved.preset.scopeId);
      }
      dispatch({ type: 'INIT', state: { ...current, filters: togglePreset(filters, resolved) } });
    },
    [profileScopes]
  );
  const onAddMeasure = useCallback(
    (agg: Partial<Aggregation>) => dispatch({ type: 'ADD_AGGREGATION', agg }),
    []
  );

  const builder = (
    <div className="plqBuilder" data-test-subj="pplBuilder" onKeyDown={onKeyDown}>
      {localized && activeScope && profileScopes.length > 1 && (
        <div className="plqRow">
          <ScopeSwitch
            label={localized.scopeLabel}
            hint={localized.matchHint}
            scopes={profileScopes}
            activeId={activeScope}
            onChange={onScopeChange}
            structuralToggle={
              localized.structuralToggle
                ? {
                    label: localized.structuralToggle.label,
                    active: structuralActive,
                    missingFields: missingFrom(
                      localized.structuralToggle.requiresFields,
                      fieldNames
                    ),
                    onChange: onStructuralChange,
                  }
                : undefined
            }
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
            placeholder={localized?.searchPlaceholder}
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
          isHidden={localized ? isControlledFilter : undefined}
        />
        {localized && (
          <QuickFilterMenu
            presets={quickFilters}
            onToggle={onToggleQuickFilter}
            checkFailed={populatedCheckFailed}
          />
        )}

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
      <FieldLabelContext.Provider value={fieldLabeler}>
        <MeasureLabelContext.Provider value={measureLabels}>
          <DurationFieldsContext.Provider value={durationFields}>
            {builder}
          </DurationFieldsContext.Provider>
        </MeasureLabelContext.Provider>
      </FieldLabelContext.Provider>
    </VisualBuilderContext.Provider>
  );
};
