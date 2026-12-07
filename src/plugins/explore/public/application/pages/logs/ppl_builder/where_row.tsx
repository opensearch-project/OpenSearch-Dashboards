/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import classNames from 'classnames';
import { i18n } from '@osd/i18n';
import { EuiButtonIcon, EuiIcon, EuiToolTip } from '@elastic/eui';
import { BuilderAction } from './build_ppl';
import { WhereFilter, WhereOperator } from './types';
import { OPERATOR_DEF_MAP, operatorArity, operatorsForFieldType } from './where_operators';
import { SearchPopoverMenu, SearchMenuOption } from './search_popover_menu';
import {
  defaultFilterOperatorFor,
  filterOperatorsFor,
  useVisualBuilder,
} from './visual_builder_language';
import { useDurationFields, useFieldLabel } from './field_labels';
import { formatNanosAsDuration, parseDurationToNanos } from './duration_units';
import {
  ControlGroup,
  GhostAddButton,
  RemoveButton,
  inputWidth,
} from '../../../components/query_builder';

interface WhereRowProps {
  filters: WhereFilter[];
  fieldNames: string[];
  getFieldType: (field: string) => string | undefined;
  /** True for a field only the source's `getFields` lists, with no type: any operator applies. */
  isUntypedSourceField?: (field: string) => boolean;
  getValues: (field: string, searchTerm?: string) => Promise<string[]>;
  dispatch: React.Dispatch<BuilderAction>;
  /** Filters another control already shows (a profile's scope); they get no chip. */
  isHidden?: (filter: WhereFilter) => boolean;
  /**
   * In a row that has its own label, with the add button elsewhere: no box, no caption and no add
   * button here, and a line saying so when there is nothing yet.
   */
  labeled?: boolean;
}

const NOT_FROM_SOURCE = () => false;

/**
 * The type operators are offered for: the field's own, any for an untyped source field, and
 * string's otherwise (as for a field not picked yet).
 */
const operatorFieldType = (
  field: string,
  fieldType: string | undefined,
  isUntypedSourceField: (field: string) => boolean
): string | undefined => fieldType || (field && isUntypedSourceField(field) ? undefined : 'string');

const fieldSuggestsValues = (fieldType?: string): boolean => !fieldType || fieldType === 'string';

const CHIP_MONO_FONT = '11.5px "Source Code Pro", Consolas, Menlo, Courier, monospace';

const emptyValueLabel = () =>
  i18n.translate('explore.pplBuilder.filterEmptyValue', { defaultMessage: '(empty)' });

const renderValue = (value: string): React.ReactNode =>
  value === '' ? <span className="plqWhereChip__emptyVal">{emptyValueLabel()}</span> : value;

const valueForLabel = (field: string) =>
  i18n.translate('explore.pplBuilder.filterValueFor', {
    defaultMessage: 'Value for {field}',
    values: { field },
  });

const ChipCaretButton: React.FC<{
  className: string;
  labelClassName?: string;
  label: React.ReactNode;
  ariaLabel: string;
  dataTestSubj: string;
  onClick: () => void;
}> = ({ className, labelClassName, label, ariaLabel, dataTestSubj, onClick }) => (
  <button
    type="button"
    className={className}
    onClick={onClick}
    aria-label={ariaLabel}
    data-test-subj={dataTestSubj}
  >
    <span className={labelClassName}>{label}</span>
    <EuiIcon type="arrowDown" size="s" className="plqWhereChip__caret" />
  </button>
);

const AddFilterMenu: React.FC<{
  fieldNames: string[];
  onPick: (field: string) => void;
  anchor: (toggle: () => void) => React.ReactElement;
}> = ({ fieldNames, onPick, anchor }) => {
  const onPickRef = useRef(onPick);
  onPickRef.current = onPick;
  const fieldLabel = useFieldLabel();
  const options: SearchMenuOption[] = useMemo(
    () =>
      fieldNames.map((field) => ({
        key: field,
        label: fieldLabel(field),
        // A plain name keeps the field's path next to it, and search matches either.
        description: fieldLabel(field) !== field ? field : undefined,
        filterText: fieldLabel(field) !== field ? `${fieldLabel(field)} ${field}` : undefined,
        onSelect: () => onPickRef.current(field),
        dataTestSubj: `pplBuilderFilterFieldOption-${field}`,
      })),
    [fieldNames, fieldLabel]
  );
  return (
    <SearchPopoverMenu
      options={options}
      rankByQuery
      allowCreate={{ onCreate: onPick, dataTestSubj: 'pplBuilderFilterFieldOptionCreate' }}
      searchPlaceholder={i18n.translate('explore.pplBuilder.filterFieldSearch', {
        defaultMessage: 'Filter on field…',
      })}
      emptyMessage={i18n.translate('explore.pplBuilder.noMatchingField', {
        defaultMessage: 'No matching field',
      })}
      searchDataTestSubj="pplBuilderFilterField-search"
      trigger={(toggle) => ({ anchor: anchor(toggle) })}
    />
  );
};

const OperatorPopover: React.FC<{
  filter: WhereFilter;
  index: number;
  /** The type to offer operators for (see operatorFieldType); undefined offers them all. */
  operatorType?: string;
  onChange: (operator: WhereOperator) => void;
}> = ({ filter, index, operatorType, onChange }) => {
  const language = useVisualBuilder();
  const current = OPERATOR_DEF_MAP[filter.operator];
  const options: SearchMenuOption[] = operatorsForFieldType(
    operatorType,
    filterOperatorsFor(language)
  ).map((def) => ({
    key: def.value,
    label: def.label,
    filterText: `${def.label} ${def.shortLabel}`,
    selected: def.value === filter.operator,
    onSelect: () => onChange(def.value),
    dataTestSubj: `pplBuilderFilterOperatorOption-${def.value}-${index}`,
  }));
  return (
    <SearchPopoverMenu
      options={options}
      checkable
      searchPlaceholder={i18n.translate('explore.pplBuilder.filterOperatorSearch', {
        defaultMessage: 'Operator…',
      })}
      emptyMessage={i18n.translate('explore.pplBuilder.noMatchingOperator', {
        defaultMessage: 'No matching operator',
      })}
      searchDataTestSubj={`pplBuilderFilterOperator-${index}-search`}
      trigger={(toggle) => ({
        anchor: (
          <ChipCaretButton
            className="plqWhereChip__op"
            label={current.shortLabel}
            ariaLabel={i18n.translate('explore.pplBuilder.filterOperatorFor', {
              defaultMessage: 'Operator for {field}',
              values: { field: filter.field },
            })}
            dataTestSubj={`pplBuilderFilterOperator-${index}`}
            onClick={toggle}
          />
        ),
      })}
    />
  );
};

const ChipValuePopover: React.FC<{
  field: string;
  values: string[];
  multi: boolean;
  index: number;
  suggest: boolean;
  getValues: (field: string, searchTerm?: string) => Promise<string[]>;
  onChange: (values: string[]) => void;
}> = ({ field, values, multi, index, suggest, getValues, onChange }) => {
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const lastTerm = useRef<string | undefined>();

  const liveRef = useRef(true);
  // Monotonic request id so a slow earlier fetch can't overwrite a later one.
  const requestSeqRef = useRef(0);
  useEffect(() => {
    setSuggestions([]);
  }, [field]);
  useEffect(() => {
    liveRef.current = true;
    return () => {
      liveRef.current = false;
    };
  }, []);

  const loadSuggestions = (searchTerm?: string) => {
    if (!suggest) return;
    const seq = ++requestSeqRef.current;
    setLoading(true);
    const settle = (apply: () => void) => {
      if (!liveRef.current || seq !== requestSeqRef.current) return;
      apply();
      setLoading(false);
    };
    lastTerm.current = searchTerm;
    getValues(field, searchTerm).then(
      (vals) =>
        settle(() => {
          setSuggestions(vals);
          setFailed(false);
        }),
      // A failure is said as one, not shown as a field with no values; a typed value still works.
      () =>
        settle(() => {
          setSuggestions([]);
          setFailed(true);
        })
    );
  };

  const toggleValue = (value: string) => {
    if (!multi) {
      onChange([value]);
      return;
    }
    onChange(values.includes(value) ? values.filter((v) => v !== value) : [...values, value]);
  };

  // Keep selected values missing from the fetched suggestions (custom typed-in
  // values) as checked rows so they can be toggled back off.
  const optionValues = [...suggestions, ...values.filter((v) => !suggestions.includes(v))];
  const options: SearchMenuOption[] = optionValues.map((value) => ({
    key: value,
    label: renderValue(value),
    filterText: value === '' ? emptyValueLabel() : value,
    selected: values.includes(value),
    onSelect: () => toggleValue(value),
    dataTestSubj: `pplBuilderFilterValueOption-${index}-${value}`,
  }));

  const placeholder = multi
    ? i18n.translate('explore.pplBuilder.filterValuesPlaceholder', {
        defaultMessage: 'values',
      })
    : i18n.translate('explore.pplBuilder.filterValuePlaceholder', { defaultMessage: 'value' });
  const display =
    values.length > 0
      ? values.map((value, i) => (
          <React.Fragment key={i}>
            {i > 0 && ', '}
            {renderValue(value)}
          </React.Fragment>
        ))
      : placeholder;
  const triggerSubj = multi ? `pplBuilderFilterValues-${index}` : `pplBuilderFilterValue-${index}`;

  return (
    <SearchPopoverMenu
      options={options}
      checkable={multi}
      keepOpenOnSelect={multi}
      loading={loading}
      error={
        failed
          ? {
              message: i18n.translate('explore.pplBuilder.valuesLoadFailed', {
                defaultMessage: "Couldn't load values.",
              }),
              retryLabel: i18n.translate('explore.pplBuilder.valuesRetry', {
                defaultMessage: 'Retry',
              }),
              onRetry: () => loadSuggestions(lastTerm.current),
            }
          : undefined
      }
      rankByQuery
      onOpen={() => loadSuggestions()}
      onSearchChange={(searchTerm) => loadSuggestions(searchTerm)}
      allowCreate={{
        onCreate: (value) => {
          if (!multi) {
            onChange([value]);
          } else if (!values.includes(value)) {
            onChange([...values, value]);
          }
        },
        dataTestSubj: `pplBuilderFilterValueCreate-${index}`,
      }}
      searchPlaceholder={i18n.translate('explore.pplBuilder.filterValueSearch', {
        defaultMessage: 'Value…',
      })}
      emptyMessage={i18n.translate('explore.pplBuilder.filterNoValues', {
        defaultMessage: 'Type a value',
      })}
      searchDataTestSubj={`${triggerSubj}-search`}
      trigger={(toggle) => ({
        anchor: (
          <ChipCaretButton
            className={classNames('plqWhereChip__val', {
              'plqWhereChip__val--empty': values.length === 0,
            })}
            labelClassName="plqWhereChip__valText"
            label={display}
            ariaLabel={valueForLabel(field)}
            dataTestSubj={triggerSubj}
            onClick={toggle}
          />
        ),
      })}
    />
  );
};

const ChipTextInput: React.FC<{
  value: string;
  placeholder: string;
  ariaLabel: string;
  inputMode?: 'numeric' | 'text';
  onChange: (value: string) => void;
  dataTestSubj: string;
}> = ({ value, placeholder, ariaLabel, inputMode = 'text', onChange, dataTestSubj }) => (
  <input
    className="plqWhereChip__range"
    value={value}
    placeholder={placeholder}
    inputMode={inputMode}
    onChange={(e) => onChange(e.target.value)}
    style={{ width: inputWidth(value || placeholder, 12, 32, 4000, CHIP_MONO_FONT) }}
    aria-label={ariaLabel}
    data-test-subj={dataTestSubj}
  />
);

// `a, b` as values, and back. A value can't contain a comma here.
const parseValueList = (text: string): string[] =>
  text
    .split(',')
    .map((value) => value.trim())
    .filter((value) => value !== '');

/**
 * Several typed values, comma-separated, for a source that can't suggest values. Keeps the text as
 * typed (a trailing comma or space would be lost going through the values), and takes the values
 * again when they change from outside, e.g. a reset on a field change.
 */
const ChipListInput: React.FC<{
  values: string[];
  ariaLabel: string;
  onChange: (values: string[]) => void;
  dataTestSubj: string;
}> = ({ values, ariaLabel, onChange, dataTestSubj }) => {
  const [text, setText] = useState(() => values.join(', '));
  const joined = values.join('\u0000');
  useEffect(() => {
    if (parseValueList(text).join('\u0000') !== joined) setText(values.join(', '));
    // Only an outside change to the values should reset the text.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [joined]);
  return (
    <ChipTextInput
      value={text}
      placeholder={i18n.translate('explore.pplBuilder.filterValuesListPlaceholder', {
        defaultMessage: 'value, value',
      })}
      ariaLabel={ariaLabel}
      onChange={(next) => {
        setText(next);
        onChange(parseValueList(next));
      }}
      dataTestSubj={dataTestSubj}
    />
  );
};

/**
 * A duration bound: shown as people say it (`1s`, `250ms`), kept as nanoseconds. Takes the text
 * when it is committed (blur or Enter), so a half-typed `2` isn't read as two milliseconds.
 */
const DurationBoundInput: React.FC<{
  nanos: string;
  placeholder: string;
  ariaLabel: string;
  onChange: (nanos: string) => void;
  dataTestSubj: string;
}> = ({ nanos, placeholder, ariaLabel, onChange, dataTestSubj }) => {
  const [text, setText] = useState(() => formatNanosAsDuration(nanos));
  const [invalid, setInvalid] = useState(false);
  // Takes the value again when it changes from outside, e.g. a reset on a field change.
  useEffect(() => {
    setText(formatNanosAsDuration(nanos));
    setInvalid(false);
  }, [nanos]);

  const commit = () => {
    // Text the person did not change is not read back: it shows a rounded value (1234567 as
    // 1.235ms), so tabbing through a filter that came from Code would rewrite it.
    if (text === formatNanosAsDuration(nanos)) {
      setInvalid(false);
      return;
    }
    if (text.trim() === '') {
      setInvalid(false);
      if (nanos !== '') onChange('');
      return;
    }
    const parsed = parseDurationToNanos(text);
    if (parsed === null) {
      setInvalid(true);
      return;
    }
    setInvalid(false);
    setText(formatNanosAsDuration(parsed));
    if (parsed !== nanos) onChange(parsed);
  };

  return (
    <input
      className="plqWhereChip__range"
      value={text}
      placeholder={placeholder}
      onChange={(e) => setText(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') commit();
      }}
      style={{ width: inputWidth(text || placeholder, 12, 32, 400, CHIP_MONO_FONT) }}
      aria-label={ariaLabel}
      aria-invalid={invalid}
      title={
        invalid
          ? i18n.translate('explore.pplBuilder.durationInvalid', {
              defaultMessage: 'Enter a duration such as 250ms, 2s or 1.5m',
            })
          : undefined
      }
      data-test-subj={dataTestSubj}
    />
  );
};

const ChipValues: React.FC<{
  filter: WhereFilter;
  index: number;
  fieldType?: string;
  getValues: (field: string, searchTerm?: string) => Promise<string[]>;
  onChange: (values: string[]) => void;
}> = ({ filter, index, fieldType, getValues, onChange }) => {
  const arity = operatorArity(filter.operator);
  const durationFields = useDurationFields();
  // A source that can't suggest values gets text boxes, not a dropdown that only says "Type a value".
  const typedOnly = useVisualBuilder().valueSuggestions === false;

  if (arity === 'none') return null;

  const numeric = fieldType === 'number';

  const inputMode = numeric ? 'numeric' : 'text';

  if (arity === 'range' && durationFields.has(filter.field)) {
    return (
      <>
        <DurationBoundInput
          nanos={filter.values[0] ?? ''}
          placeholder={i18n.translate('explore.pplBuilder.durationFrom', {
            defaultMessage: 'no minimum',
          })}
          ariaLabel={i18n.translate('explore.pplBuilder.durationFromValue', {
            defaultMessage: 'From value, such as 250ms',
          })}
          onChange={(v) => onChange([v, filter.values[1] ?? ''])}
          dataTestSubj={`pplBuilderFilterRangeFrom-${index}`}
        />
        <span className="plqWhereChip__nat">
          {i18n.translate('explore.pplBuilder.filterAnd', { defaultMessage: 'and' })}
        </span>
        <DurationBoundInput
          nanos={filter.values[1] ?? ''}
          placeholder={i18n.translate('explore.pplBuilder.durationTo', {
            defaultMessage: 'no limit',
          })}
          ariaLabel={i18n.translate('explore.pplBuilder.durationToValue', {
            defaultMessage: 'To value, such as 2s',
          })}
          onChange={(v) => onChange([filter.values[0] ?? '', v])}
          dataTestSubj={`pplBuilderFilterRangeTo-${index}`}
        />
      </>
    );
  }

  if (arity === 'range') {
    return (
      <>
        <ChipTextInput
          value={filter.values[0] ?? ''}
          placeholder={i18n.translate('explore.pplBuilder.filterFrom', { defaultMessage: 'from' })}
          ariaLabel={i18n.translate('explore.pplBuilder.filterFromValue', {
            defaultMessage: 'From value',
          })}
          inputMode={inputMode}
          onChange={(v) => onChange([v, filter.values[1] ?? ''])}
          dataTestSubj={`pplBuilderFilterRangeFrom-${index}`}
        />
        <span className="plqWhereChip__nat">
          {i18n.translate('explore.pplBuilder.filterAnd', { defaultMessage: 'and' })}
        </span>
        <ChipTextInput
          value={filter.values[1] ?? ''}
          placeholder={i18n.translate('explore.pplBuilder.filterTo', { defaultMessage: 'to' })}
          ariaLabel={i18n.translate('explore.pplBuilder.filterToValue', {
            defaultMessage: 'To value',
          })}
          inputMode={inputMode}
          onChange={(v) => onChange([filter.values[0] ?? '', v])}
          dataTestSubj={`pplBuilderFilterRangeTo-${index}`}
        />
      </>
    );
  }

  if (arity === 'many' && typedOnly) {
    return (
      <ChipListInput
        values={filter.values}
        ariaLabel={valueForLabel(filter.field)}
        onChange={onChange}
        dataTestSubj={`pplBuilderFilterValues-${index}`}
      />
    );
  }

  if (arity === 'one' && (typedOnly || !fieldSuggestsValues(fieldType))) {
    return (
      <ChipTextInput
        value={filter.values[0] ?? ''}
        placeholder={i18n.translate('explore.pplBuilder.filterValuePlaceholder', {
          defaultMessage: 'value',
        })}
        ariaLabel={valueForLabel(filter.field)}
        inputMode={inputMode}
        onChange={(v) => onChange([v])}
        dataTestSubj={`pplBuilderFilterValue-${index}`}
      />
    );
  }

  return (
    // Key by arity so switching single<->multi-value operators mounts a fresh
    // popover; reuse would leak uncommitted search text into the next value.
    <ChipValuePopover
      key={arity}
      field={filter.field}
      values={filter.values}
      multi={arity === 'many'}
      index={index}
      suggest={fieldSuggestsValues(fieldType)}
      getValues={getValues}
      onChange={onChange}
    />
  );
};

/** A condition as short text for a read-only chip: "≥ 17", "in Error, Fatal +2". */
const conditionText = (operator: WhereOperator, values: string[]): string => {
  if (operator === 'is_between' || operator === 'is_not_between') {
    const [from = '', to = ''] = values;
    const range = from && to ? `${from} – ${to}` : from ? `≥ ${from}` : `< ${to}`;
    return operator === 'is_not_between' ? `not ${range}` : range;
  }
  const shown = values.slice(0, 2).join(', ');
  const more = values.length > 2 ? ` +${values.length - 2}` : '';
  return `${OPERATOR_DEF_MAP[operator].shortLabel} ${shown}${more}`.trim();
};

/**
 * A filter that any one of several conditions on different fields satisfies (a level by its text
 * or by its number). It is shown whole and can be removed; to change it, use Code.
 */
const OrChip: React.FC<{
  filter: WhereFilter;
  index: number;
  tooltip: string;
  dispatch: React.Dispatch<BuilderAction>;
}> = ({ filter, index, tooltip, dispatch }) => {
  const fieldLabel = useFieldLabel();
  // Two names for one signal (the HTTP status under its old and new name) read the same, so they
  // are one entry saying so, as in a filter on alternate names, not the same text twice.
  const conditions = [filter, ...(filter.orWith ?? [])].reduce<
    Array<{ key: string; label: string; count: number; operator: WhereOperator; values: string[] }>
  >((groups, condition) => {
    const label = fieldLabel(condition.field);
    const key = `${label}|${condition.operator}|${condition.values.join('\u0001')}`;
    const found = groups.find((group) => group.key === key);
    if (found) found.count += 1;
    else {
      groups.push({ key, label, count: 1, operator: condition.operator, values: condition.values });
    }
    return groups;
  }, []);
  return (
    <span className="plqWhereChip" data-test-subj={`pplBuilderFilterChip-${index}`}>
      <EuiToolTip content={tooltip} position="top">
        <span className="plqWhereChip__or" data-test-subj={`pplBuilderFilterOr-${index}`}>
          {conditions.map((condition, i) => (
            <React.Fragment key={condition.key}>
              {i > 0 && (
                <span className="plqWhereChip__nat">
                  {i18n.translate('explore.pplBuilder.filterOr', { defaultMessage: 'or' })}
                </span>
              )}
              <span className="plqWhereChip__field">
                {condition.count > 1
                  ? i18n.translate('explore.pplBuilder.eitherName', {
                      defaultMessage: '{label} (any of {count} names)',
                      values: { label: condition.label, count: condition.count },
                    })
                  : condition.label}
              </span>
              <span className="plqWhereChip__valText">
                {conditionText(condition.operator, condition.values)}
              </span>
            </React.Fragment>
          ))}
        </span>
      </EuiToolTip>
      <RemoveButton
        variant="chip"
        ariaLabel={i18n.translate('explore.pplBuilder.removeFilter', {
          defaultMessage: 'Remove filter on {field}',
          values: { field: filter.field },
        })}
        onClick={() => dispatch({ type: 'REMOVE_FILTER', index })}
        dataTestSubj={`pplBuilderRemoveFilter-${index}`}
      />
    </span>
  );
};

const WhereChip: React.FC<{
  filter: WhereFilter;
  index: number;
  fieldType?: string;
  fieldNames: string[];
  getFieldType: (field: string) => string | undefined;
  isUntypedSourceField: (field: string) => boolean;
  getValues: (field: string, searchTerm?: string) => Promise<string[]>;
  dispatch: React.Dispatch<BuilderAction>;
}> = ({
  filter,
  index,
  fieldType,
  fieldNames,
  getFieldType,
  isUntypedSourceField,
  getValues,
  dispatch,
}) => {
  const language = useVisualBuilder();
  const fieldLabel = useFieldLabel();
  // Use this chip's field type so the tooltip quotes values as the query does.
  const tooltip =
    language.filterText(filter, () => fieldType) ??
    i18n.translate('explore.pplBuilder.filterChipIncomplete', {
      defaultMessage: 'Finish this condition',
    });

  if (filter.orWith?.length) {
    return <OrChip filter={filter} index={index} tooltip={tooltip} dispatch={dispatch} />;
  }

  // One name for a condition on alternate names ("HTTP status code (either name)"); the paths
  // are in the tooltip.
  const names = [filter.field, ...(filter.alternates ?? [])];
  const labels = [...new Set(names.map(fieldLabel))];
  const chipFieldLabel =
    names.length === 1
      ? fieldLabel(filter.field)
      : labels.length === 1
        ? i18n.translate('explore.pplBuilder.eitherName', {
            defaultMessage: '{label} (any of {count} names)',
            values: { label: labels[0], count: names.length },
          })
        : labels.join(' / ');

  const setField = (field: string) => {
    if (field === filter.field) return;
    const operator = defaultFilterOperatorFor(
      language,
      operatorFieldType(field, getFieldType(field), isUntypedSourceField)
    );
    dispatch({
      type: 'SET_FILTER',
      index,
      filter: { field, operator, values: [], alternates: undefined },
    });
  };
  const setOperator = (operator: WhereOperator) => {
    const values = operatorArity(operator) === operatorArity(filter.operator) ? filter.values : [];
    dispatch({ type: 'SET_FILTER', index, filter: { operator, values } });
  };
  const setValues = (values: string[]) =>
    dispatch({ type: 'SET_FILTER', index, filter: { values } });

  return (
    <span className="plqWhereChip" data-test-subj={`pplBuilderFilterChip-${index}`}>
      <AddFilterMenu
        fieldNames={fieldNames}
        onPick={setField}
        anchor={(toggle) => (
          <EuiToolTip content={tooltip} position="top">
            <ChipCaretButton
              className="plqWhereChip__field"
              label={chipFieldLabel}
              ariaLabel={i18n.translate('explore.pplBuilder.filterFieldFor', {
                defaultMessage: 'Field for filter {index}',
                values: { index: index + 1 },
              })}
              dataTestSubj={`pplBuilderFilterField-${index}`}
              onClick={toggle}
            />
          </EuiToolTip>
        )}
      />
      <OperatorPopover
        filter={filter}
        index={index}
        operatorType={operatorFieldType(filter.field, fieldType, isUntypedSourceField)}
        onChange={setOperator}
      />
      <ChipValues
        filter={filter}
        index={index}
        fieldType={fieldType}
        getValues={getValues}
        onChange={setValues}
      />
      <RemoveButton
        variant="chip"
        ariaLabel={i18n.translate('explore.pplBuilder.removeFilter', {
          defaultMessage: 'Remove filter on {field}',
          values: { field: filter.field },
        })}
        onClick={() => dispatch({ type: 'REMOVE_FILTER', index })}
        dataTestSubj={`pplBuilderRemoveFilter-${index}`}
      />
    </span>
  );
};

export const WhereRow: React.FC<WhereRowProps> = ({
  filters,
  fieldNames,
  getFieldType,
  isUntypedSourceField = NOT_FROM_SOURCE,
  getValues,
  dispatch,
  isHidden,
  labeled = false,
}) => {
  const language = useVisualBuilder();
  const addFilter = (field: string) => {
    const operator = defaultFilterOperatorFor(
      language,
      operatorFieldType(field, getFieldType(field), isUntypedSourceField)
    );
    dispatch({ type: 'ADD_FILTER', filter: { field, operator, values: [] } });
  };

  // Filters a profile's scope control stands for aren't shown again as chips.
  const visibleCount = filters.filter((filter) => !isHidden?.(filter)).length;

  if (labeled) {
    if (visibleCount === 0) {
      return (
        <span className="plqWhere plqWhere--empty" data-test-subj="pplBuilderWhere">
          {i18n.translate('explore.pplBuilder.whereEmpty', {
            defaultMessage: 'No conditions yet. Pick a quick filter or a field above.',
          })}
        </span>
      );
    }
    return (
      <ControlGroup className="plqGroup--wrap plqGroup--flat" dataTestSubj="pplBuilderWhere">
        {filters.map((filter, index) =>
          isHidden?.(filter) ? null : (
            <WhereChip
              key={filter.id}
              filter={filter}
              index={index}
              fieldType={getFieldType(filter.field)}
              fieldNames={fieldNames}
              getFieldType={getFieldType}
              isUntypedSourceField={isUntypedSourceField}
              getValues={getValues}
              dispatch={dispatch}
            />
          )
        )}
      </ControlGroup>
    );
  }

  if (visibleCount === 0) {
    return (
      <span className="plqWhere" data-test-subj="pplBuilderWhere">
        <AddFilterMenu
          fieldNames={fieldNames}
          onPick={addFilter}
          anchor={(toggle) => (
            <GhostAddButton
              label={i18n.translate('explore.pplBuilder.where', { defaultMessage: 'Where' })}
              onClick={toggle}
              dataTestSubj="pplBuilderAddFilter"
            />
          )}
        />
      </span>
    );
  }

  return (
    <ControlGroup
      className="plqGroup--wrap"
      label={i18n.translate('explore.pplBuilder.where', { defaultMessage: 'Where' })}
      dataTestSubj="pplBuilderWhere"
    >
      {filters.map((filter, index) =>
        isHidden?.(filter) ? null : (
          <WhereChip
            key={filter.id}
            filter={filter}
            index={index}
            fieldType={getFieldType(filter.field)}
            fieldNames={fieldNames}
            getFieldType={getFieldType}
            isUntypedSourceField={isUntypedSourceField}
            getValues={getValues}
            dispatch={dispatch}
          />
        )
      )}
      <AddFilterMenu
        fieldNames={fieldNames}
        onPick={addFilter}
        anchor={(toggle) => (
          <EuiButtonIcon
            className="plqIconBtn plqIconBtn--ghost plqWhere__add"
            iconType="plus"
            color="text"
            size="s"
            aria-label={i18n.translate('explore.pplBuilder.addFilterCondition', {
              defaultMessage: 'Add filter condition',
            })}
            onClick={toggle}
            data-test-subj="pplBuilderAddFilterCondition"
          />
        )}
      />
    </ControlGroup>
  );
};

/** "+ Add filter": picks a field and adds a condition on it to the Where filters. */
export const AddFilterButton: React.FC<{
  fieldNames: string[];
  getFieldType: (field: string) => string | undefined;
  isUntypedSourceField?: (field: string) => boolean;
  dispatch: React.Dispatch<BuilderAction>;
}> = ({ fieldNames, getFieldType, isUntypedSourceField = NOT_FROM_SOURCE, dispatch }) => {
  const language = useVisualBuilder();
  const addFilter = (field: string) => {
    const operator = defaultFilterOperatorFor(
      language,
      operatorFieldType(field, getFieldType(field), isUntypedSourceField)
    );
    dispatch({ type: 'ADD_FILTER', filter: { field, operator, values: [] } });
  };
  return (
    <AddFilterMenu
      fieldNames={fieldNames}
      onPick={addFilter}
      anchor={(toggle) => (
        <GhostAddButton
          label={i18n.translate('explore.pplBuilder.addFilter', { defaultMessage: 'Add filter' })}
          onClick={toggle}
          dataTestSubj="pplBuilderAddFilter"
        />
      )}
    />
  );
};
