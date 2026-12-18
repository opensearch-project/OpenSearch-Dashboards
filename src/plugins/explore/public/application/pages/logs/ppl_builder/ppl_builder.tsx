/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import './ppl_builder.scss';

import React, { useCallback, useMemo, useReducer, useRef, useState, useEffect } from 'react';
import { i18n } from '@osd/i18n';
import { EuiButtonEmpty } from '@elastic/eui';
import { isValidTimeField } from '../../../../../../data/common';
import type { DataView } from '../../../../../../data/common';
import { useOpenSearchDashboards } from '../../../../../../opensearch_dashboards_react/public';
import { ExploreServices } from '../../../../types';
import { createHistogramConfigs } from '../../../../components/chart/utils';
import type { SourceTypeVisualBuilder } from '../../../../services/source_type_registry';
import { createBuilderReducer, sortableColumns } from './build_ppl';
import { formatNanosAsDuration } from './duration_units';
import type { QuickFilterChipProps } from './quick_filter_chip';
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
import { AddFilterButton, WhereRow } from './where_row';
import { AddMetricMenu } from './add_metric_menu';
import {
  BuilderProfile,
  ProfileScope,
  ResolvedFilterPreset,
  activeScopeId,
  findPinned,
  alternateFieldNames,
  applyScope,
  isPresetActive,
  presetFilters,
  isScopeFilter,
  isStructuralActive,
  localizeProfile,
  measureLabelsOf,
  matchesShape,
  missingFrom,
  prioritizeFields,
  resolveFilterPresets,
  setPinned,
  setStructural,
  togglePreset,
} from './profile';
import {
  LabeledRow,
  PinnedFilter,
  QuickFilterMenu,
  RowLine,
  ScopeSwitch,
} from './profile_controls';
import { CollapsedSummary } from './collapsed_summary';
import { summarizeQuery } from './describe_query';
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
  /** Shows the query as two lines (after a run) instead of the builder; anywhere in it opens it. */
  collapsed?: boolean;
  onExpand?: () => void;
  /** Esc folds the builder back to its summary, after it was opened from there with nothing changed. */
  onFoldBack?: () => void;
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
  collapsed = false,
  onExpand,
  onFoldBack,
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
    fetchValues,
  } = useFieldData(dataset, { getFields: language.getFields, refreshKey: fieldsRefreshKey });

  // A profile spelled the way this dataset spells its fields (`serviceName` where the profile says
  // `resource.attributes.service.name`), so a dataset that names a signal differently still gets
  // the curated presets.
  const localized = useMemo(
    () => (profile ? localizeProfile(profile, fieldNames, getFieldType) : undefined),
    [profile, fieldNames, getFieldType]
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
  const scopeGroups = useMemo(() => {
    if (!localized) return [];
    const withMissing = (scopes: ProfileScope[]) =>
      scopes.map((scope) => ({
        ...scope,
        missingFields: missingFrom(scope.requiresFields, fieldNames),
      }));
    return [
      { label: localized.scopeLabel, scopes: withMissing(localized.scopes) },
      ...(localized.secondaryScopes
        ? [
            {
              label: localized.secondaryScopes.label,
              scopes: withMissing(localized.secondaryScopes.scopes),
            },
          ]
        : []),
    ];
  }, [localized, fieldNames]);
  const profileMeasures = useMemo(
    () =>
      localized?.measures.length
        ? localized.measures.map((measure) => ({
            ...measure,
            missingFields: missingFrom(measure.requiresFields, fieldNames),
          }))
        : undefined,
    [localized, fieldNames]
  );
  const measureLabels = useMemo(() => (localized ? measureLabelsOf(localized) : {}), [localized]);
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
  const isEmpty =
    !state.searchExpression.trim() &&
    state.filters.length === 0 &&
    !hasAggregation &&
    state.groupBy.fields.length === 0 &&
    !state.groupBy.span &&
    !state.sort;

  const [showGroupBy, setShowGroupBy] = useState(
    () => !!(initialState && (initialState.groupBy.fields.length > 0 || initialState.groupBy.span))
  );
  // Auto-focus the field picker only when group-by is revealed by a click, not when seeded.
  const [autoOpenGroupBy, setAutoOpenGroupBy] = useState(false);

  // The picker opens once, when "Add group by" is clicked: not again each time the rows come back
  // from the collapsed summary.
  useEffect(() => {
    if (autoOpenGroupBy) setAutoOpenGroupBy(false);
  }, [autoOpenGroupBy]);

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
      // Esc closes an open menu first; with none open it folds the builder back.
      if (
        e.key === 'Escape' &&
        !e.defaultPrevented &&
        !document.querySelector('.euiPopover__panel-isOpen')
      ) {
        onFoldBack?.();
      }
    },
    [onRun, onFoldBack]
  );

  const activeScopes = useMemo(
    () => scopeGroups.map((group) => activeScopeId(group.scopes, state.filters)),
    [scopeGroups, state.filters]
  );
  const structuralShape = localized?.structuralToggle?.filter;
  const structuralActive = isStructuralActive(state.filters, structuralShape);
  // Filters a control already shows, so they get no chip of their own.
  const isControlledFilter = useCallback(
    (filter: WhereFilter) =>
      !!localized &&
      (scopeGroups.some((group, i) => isScopeFilter(group.scopes, activeScopes[i], filter)) ||
        (localized.pinnedFilters ?? []).some(
          (pinned) => findPinned(state.filters, pinned.field) === filter
        ) ||
        (!!structuralShape && matchesShape(filter, structuralShape))),
    [localized, scopeGroups, activeScopes, structuralShape, state.filters]
  );
  const fieldLabeler = useMemo(() => createFieldLabeler(localized?.fieldLabels), [localized]);
  const onScopeChange = useCallback(
    (groupIndex: number, scopeId: string) =>
      dispatch({
        type: 'INIT',
        state: {
          ...state,
          filters: applyScope(scopeGroups[groupIndex].scopes, state.filters, scopeId),
        },
      }),
    [scopeGroups, state]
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
          (!resolved.preset.scopeId || activeScopes.includes(resolved.preset.scopeId)),
      })),
    [resolvedPresets, state.filters, activeScopes]
  );
  const onToggleQuickFilter = useCallback(
    (resolved: ResolvedFilterPreset) => {
      const current = stateRef.current;
      const active = isPresetActive(current.filters, resolved);
      let filters = current.filters;
      const scopeId = resolved.preset.scopeId;
      const group =
        scopeId && scopeGroups.find((g) => g.scopes.some((scope) => scope.id === scopeId));
      if (!active && scopeId && group) {
        filters = applyScope(group.scopes, filters, scopeId);
      }
      dispatch({ type: 'INIT', state: { ...current, filters: togglePreset(filters, resolved) } });
    },
    [scopeGroups]
  );
  // The quick filters that are on, one chip each in the Where line. Their conditions get no chips of
  // their own, and a value they can change (a duration) is set from the chip.
  const quickChips = useMemo<QuickFilterChipProps[]>(
    () =>
      quickFilters
        .filter((resolved) => resolved.active)
        .map((resolved) => {
          const matched = presetFilters(state.filters, resolved);
          const edit = resolved.preset.valueEdit;
          const first = matched[0];
          const current = edit && first ? first.values[edit.valueIndex] : undefined;
          const valueLabel =
            current === undefined
              ? ''
              : (edit?.options.find((option) => option.value === current)?.label ??
                (durationFields.has(first.field) ? formatNanosAsDuration(current) : current));
          return {
            id: resolved.preset.id,
            filterIds: matched.map((filter) => filter.id),
            label: edit ? edit.chipLabel(valueLabel) : resolved.preset.label,
            description: resolved.preset.description,
            // As the active language writes them: as one condition, or one filter per line.
            queryText: language.filtersText
              ? (language.filtersText(matched, getFieldType) ?? '')
              : matched
                  .map((filter) => language.filterText(filter, getFieldType))
                  .filter(Boolean)
                  .join('\n'),
            valueEdit:
              edit && first
                ? {
                    title: edit.title,
                    options: edit.options,
                    selected: current,
                    onSelect: (value: string) => {
                      const values = [...first.values];
                      values[edit.valueIndex] = value;
                      dispatch({
                        type: 'SET_FILTER',
                        index: stateRef.current.filters.findIndex(({ id }) => id === first.id),
                        filter: { values },
                      });
                    },
                  }
                : undefined,
            onRemove: () => onToggleQuickFilter(resolved),
          };
        }),
    [quickFilters, state.filters, durationFields, onToggleQuickFilter, getFieldType, language]
  );
  const quickChipFilterIds = useMemo(
    () => new Set(quickChips.flatMap((chip) => chip.filterIds)),
    [quickChips]
  );

  const onAddMeasure = useCallback(
    (agg: Partial<Aggregation>) => dispatch({ type: 'ADD_AGGREGATION', agg }),
    []
  );

  const searchField = (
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
  );

  // What the collapsed builder says: every condition that narrows the results, and what they show.
  const summary = useMemo(
    () =>
      summarizeQuery({
        state,
        fieldLabel: fieldLabeler,
        measureLabel: (alias) => (alias ? measureLabels[alias] : undefined),
        // A quick filter is said by its name, not by the conditions it writes.
        quickFilters: quickChips.map((chip) => chip.label),
        scopes: [
          ...scopeGroups.flatMap((group, index) => {
            const active = group.scopes.find((scope) => scope.id === activeScopes[index]);
            return active && active.filters.length > 0
              ? [
                  i18n.translate('explore.pplBuilder.summary.scope', {
                    defaultMessage: '{label}: {value}',
                    values: { label: group.label, value: active.label },
                  }),
                ]
              : [];
          }),
          ...(structuralActive && localized?.structuralToggle
            ? [localized.structuralToggle.summary]
            : []),
        ],
        pinned: (localized?.pinnedFilters ?? []).flatMap((pinned) => {
          const values = findPinned(state.filters, pinned.field)?.values ?? [];
          const label = (value: string) =>
            pinned.options?.find((option) => option.value === value)?.label ?? value;
          return values.length ? [{ label: pinned.label, values: values.map(label) }] : [];
        }),
        isShownElsewhere: (filter) =>
          quickChipFilterIds.has(filter.id) || (localized ? isControlledFilter(filter) : false),
        durationFields,
        // What the active language would write, not only PPL's.
        isComplete: (filter) => language.filterText(filter, getFieldType) !== null,
        aggregationColumn: language.aggregationColumn,
        everything:
          localized?.summary?.everything ??
          i18n.translate('explore.pplBuilder.summary.everything', { defaultMessage: 'Everything' }),
        items:
          localized?.summary?.items ??
          i18n.translate('explore.pplBuilder.summary.items', { defaultMessage: 'Results' }),
      }),
    [
      state,
      fieldLabeler,
      measureLabels,
      scopeGroups,
      activeScopes,
      structuralActive,
      localized,
      isControlledFilter,
      durationFields,
      language,
      getFieldType,
      quickChips,
      quickChipFilterIds,
    ]
  );

  const rows = (
    <>
      <LabeledRow
        label={i18n.translate('explore.pplBuilder.searchFor', { defaultMessage: 'Search for' })}
      >
        <RowLine>{searchField}</RowLine>
      </LabeledRow>

      <LabeledRow
        label={i18n.translate('explore.pplBuilder.filters', { defaultMessage: 'Filters' })}
        testId="pplBuilderFilters"
      >
        <RowLine>
          {localized && (
            <QuickFilterMenu
              presets={quickFilters}
              onToggle={onToggleQuickFilter}
              checkFailed={populatedCheckFailed}
            />
          )}
          {localized &&
            scopeGroups.map(
              (group, index) =>
                group.scopes.length > 1 && (
                  <ScopeSwitch
                    key={group.label}
                    label={group.label}
                    idSuffix={index > 0 ? 'Second' : ''}
                    hint={
                      index === scopeGroups.length - 1 ? localized.matchHint : localized.scopeHint
                    }
                    scopes={group.scopes}
                    activeId={activeScopes[index]}
                    onChange={(scopeId) => onScopeChange(index, scopeId)}
                    structuralToggle={
                      localized.structuralToggle && index === scopeGroups.length - 1
                        ? {
                            label: localized.structuralToggle.label,
                            includedLabel: localized.structuralToggle.includedLabel,
                            onlyLabel: localized.structuralToggle.onlyLabel,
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
                )
            )}
          {localized?.pinnedFilters?.map((pinned) => (
            <PinnedFilter
              key={pinned.id}
              id={pinned.id}
              label={pinned.label}
              field={pinned.field}
              fixedOptions={pinned.options}
              values={findPinned(state.filters, pinned.field)?.values ?? []}
              missingFields={missingFrom([pinned.field], fieldNames)}
              // The other pinned filters narrow what is offered: the chosen service's span names.
              getValues={(field, searchTerm, signal) =>
                fetchValues(field, {
                  searchTerm,
                  signal,
                  scope: (localized.pinnedFilters ?? [])
                    .filter((other) => other.id !== pinned.id)
                    .map((other) => findPinned(stateRef.current.filters, other.field))
                    .filter((filter): filter is WhereFilter => !!filter),
                })
              }
              onChange={(values) =>
                dispatch({
                  type: 'INIT',
                  state: {
                    ...stateRef.current,
                    filters: setPinned(stateRef.current.filters, pinned.field, values),
                  },
                })
              }
            />
          ))}
          <AddFilterButton
            fieldNames={pickerFieldNames}
            getFieldType={getFieldType}
            isUntypedSourceField={isUntypedSourceField}
            dispatch={dispatch}
          />
          {localized?.filtersHint && (
            <>
              <span className="plqSpacer" />
              <span className="plqRowHint" data-test-subj="pplBuilderFiltersHint">
                {localized.filtersHint}
              </span>
            </>
          )}
        </RowLine>
      </LabeledRow>

      <LabeledRow label={i18n.translate('explore.pplBuilder.where', { defaultMessage: 'Where' })}>
        <RowLine>
          <WhereRow
            hasQuickFilters={quickFilters.length > 0}
            filters={state.filters}
            fieldNames={pickerFieldNames}
            getFieldType={getFieldType}
            isUntypedSourceField={isUntypedSourceField}
            getValues={getValues}
            dispatch={dispatch}
            quickChips={quickChips}
            isHidden={
              localized
                ? (filter) => isControlledFilter(filter) || quickChipFilterIds.has(filter.id)
                : undefined
            }
          />
        </RowLine>
      </LabeledRow>

      <LabeledRow
        label={i18n.translate('explore.pplBuilder.aggregation', { defaultMessage: 'Aggregation' })}
        testId="pplBuilderAggregationRow"
      >
        <RowLine>
          {hasAggregation ? (
            <ControlGroup className="plqGroup--wrap plqGroup--flat" dataTestSubj="pplBuilderStats">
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

          <span className="plqRow__label plqRow__label--inline">
            {i18n.translate('explore.pplBuilder.groupByLabel', { defaultMessage: 'Group by' })}
          </span>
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
              label={i18n.translate('explore.pplBuilder.addGroupBy', {
                defaultMessage: 'Add group by',
              })}
              onClick={expandGroupBy}
              dataTestSubj="pplBuilderAddGroupBy"
            />
          )}
        </RowLine>
      </LabeledRow>

      <LabeledRow
        label={i18n.translate('explore.pplBuilder.sortRow', { defaultMessage: 'Sort' })}
        testId="pplBuilderSortRow"
      >
        <RowLine>
          <SortRow sort={state.sort} columns={sortColumns} dispatch={dispatch} />
          <span className="plqSpacer" />
          <EuiButtonEmpty
            size="xs"
            iconType="cross"
            className="plqGhostAdd"
            isDisabled={isEmpty}
            onClick={() => dispatch({ type: 'RESET' })}
            data-test-subj="pplBuilderClearAll"
          >
            {i18n.translate('explore.pplBuilder.clearAll', { defaultMessage: 'Clear all' })}
          </EuiButtonEmpty>
        </RowLine>
      </LabeledRow>
    </>
  );

  // Folding or opening the builder swaps its rows for the summary and back, which would drop the
  // keyboard focus with them. When focus was in the builder, it follows: to the summary on collapse
  // and to the first Filters control on expand (not the search box, whose suggestions would open
  // over the rows). A run started from elsewhere (the Refresh button) keeps its focus.
  const builderRef = useRef<HTMLDivElement>(null);
  const focusInside = useRef(false);
  const wasCollapsed = useRef(collapsed);
  useEffect(() => {
    if (wasCollapsed.current === collapsed) return;
    wasCollapsed.current = collapsed;
    if (!focusInside.current) return;
    const target = collapsed
      ? builderRef.current?.querySelector<HTMLElement>('[data-test-subj="pplBuilderCollapsed"]')
      : builderRef.current?.querySelector<HTMLElement>(
          '[data-test-subj="pplBuilderFilters"] button'
        );
    target?.focus();
  }, [collapsed]);

  const builder = (
    <div
      ref={builderRef}
      className="plqBuilder plqBuilder--labeled"
      data-test-subj="pplBuilder"
      onKeyDown={onKeyDown}
      onFocus={() => {
        focusInside.current = true;
      }}
      onBlur={(event) => {
        if (!builderRef.current?.contains(event.relatedTarget as Node | null)) {
          focusInside.current = false;
        }
      }}
    >
      {collapsed && onExpand ? (
        <CollapsedSummary
          summary={summary}
          everything={
            localized?.summary?.everything ??
            i18n.translate('explore.pplBuilder.summary.everything', {
              defaultMessage: 'Everything',
            })
          }
          onExpand={onExpand}
        />
      ) : (
        rows
      )}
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
