/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { AddFilterButton, WhereRow } from './where_row';
import { WhereFilter } from './types';
import { VisualBuilderContext, pplVisualBuilder } from './visual_builder_language';
import { DurationFieldsContext, FieldLabelContext } from './field_labels';

const fieldNames = ['response', 'service', 'bytes'];

const fieldTypes: Record<string, string> = { response: 'number', bytes: 'number' };
const getFieldType = (field: string): string | undefined => fieldTypes[field] ?? 'string';

const renderRow = (
  filters: WhereFilter[] = [],
  typeOverride?: (field: string) => string | undefined
) => {
  const dispatch = jest.fn();
  const getValues = jest.fn().mockResolvedValue(['200', '404', '500']);
  const utils = render(
    <>
      <AddFilterButton
        fieldNames={fieldNames}
        getFieldType={typeOverride ?? getFieldType}
        dispatch={dispatch}
      />
      <WhereRow
        filters={filters}
        fieldNames={fieldNames}
        getFieldType={typeOverride ?? getFieldType}
        getValues={getValues}
        dispatch={dispatch}
      />
    </>
  );
  return { ...utils, dispatch, getValues };
};

const stringType = () => 'string';

describe('WhereRow', () => {
  it('says there are no conditions yet when empty, and points to the add button', () => {
    renderRow([]);
    expect(screen.getByTestId('pplBuilderAddFilter')).toBeInTheDocument();
    expect(screen.getByTestId('pplBuilderWhere')).toHaveTextContent(
      'No conditions yet. Add a filter above.'
    );
  });

  it('points to the quick filters when the page offers them', () => {
    render(
      <WhereRow
        filters={[]}
        hasQuickFilters
        fieldNames={fieldNames}
        getFieldType={getFieldType}
        getValues={jest.fn()}
        dispatch={jest.fn()}
      />
    );
    expect(screen.getByTestId('pplBuilderWhere')).toHaveTextContent('Pick a quick filter');
  });

  it('shows no chip, and the hint, for a filter another control stands for', () => {
    render(
      <WhereRow
        filters={[{ id: 'f1', field: 'kind', operator: 'is', values: ['SERVER'] }]}
        isHidden={() => true}
        fieldNames={fieldNames}
        getFieldType={getFieldType}
        getValues={jest.fn()}
        dispatch={jest.fn()}
      />
    );
    expect(screen.queryByTestId('pplBuilderFilterChip-0')).not.toBeInTheDocument();
    expect(screen.getByTestId('pplBuilderWhere')).toHaveTextContent('No conditions yet');
  });

  it('opens the field picker from Add filter and adds a filter on field pick', () => {
    const { dispatch } = renderRow([]);
    fireEvent.click(screen.getByTestId('pplBuilderAddFilter'));
    fireEvent.click(screen.getByTestId('pplBuilderFilterFieldOption-response'));
    expect(dispatch).toHaveBeenCalledWith({
      type: 'ADD_FILTER',
      filter: { field: 'response', operator: 'is', values: [] },
    });
  });

  it('renders an inline-editable chip per filter with the field and a value trigger', () => {
    renderRow([
      { id: 'f1', field: 'service', operator: 'is', values: ['auth'] },
      { id: 'f2', field: 'service', operator: 'exists', values: [] },
    ]);
    expect(screen.getByTestId('pplBuilderFilterChip-0')).toBeInTheDocument();
    expect(screen.getByTestId('pplBuilderFilterChip-1')).toBeInTheDocument();
    // `is` on a string field has a value trigger; `exists` has none.
    expect(screen.getByTestId('pplBuilderFilterValue-0')).toHaveTextContent('auth');
    expect(screen.queryByTestId('pplBuilderFilterValue-1')).not.toBeInTheDocument();
  });

  it('edits the value from the suggestion popover via SET_FILTER (string field)', async () => {
    const { dispatch } = renderRow([{ id: 'f1', field: 'service', operator: 'is', values: ['a'] }]);
    fireEvent.click(screen.getByTestId('pplBuilderFilterValue-0'));
    await waitFor(() =>
      expect(screen.getByTestId('pplBuilderFilterValueOption-0-500')).toBeInTheDocument()
    );
    fireEvent.click(screen.getByTestId('pplBuilderFilterValueOption-0-500'));
    expect(dispatch).toHaveBeenCalledWith({
      type: 'SET_FILTER',
      index: 0,
      filter: { values: ['500'] },
    });
  });

  it('accepts a custom typed value not in the suggestions (string field)', async () => {
    const { dispatch } = renderRow([{ id: 'f1', field: 'service', operator: 'is', values: [] }]);
    fireEvent.click(screen.getByTestId('pplBuilderFilterValue-0'));
    const search = await screen.findByTestId('pplBuilderFilterValue-0-search');
    fireEvent.change(search, { target: { value: 'auth' } });
    fireEvent.click(screen.getByTestId('pplBuilderFilterValueCreate-0'));
    expect(dispatch).toHaveBeenCalledWith({
      type: 'SET_FILTER',
      index: 0,
      filter: { values: ['auth'] },
    });
  });

  it('renders a plain text input (no popover) for a single value on a numeric field', () => {
    const { dispatch } = renderRow([
      { id: 'f1', field: 'response', operator: 'is', values: ['200'] },
    ]);
    // A numeric field's value editor is a plain input, not the suggestion trigger.
    const input = screen.getByTestId('pplBuilderFilterValue-0') as HTMLInputElement;
    expect(input.tagName).toBe('INPUT');
    expect(input.value).toBe('200');
    fireEvent.change(input, { target: { value: '404' } });
    expect(dispatch).toHaveBeenCalledWith({
      type: 'SET_FILTER',
      index: 0,
      filter: { values: ['404'] },
    });
  });

  it('offers the between operators for a numeric field but not a string field', () => {
    const { rerender } = renderRow([
      { id: 'f1', field: 'response', operator: 'is', values: ['200'] },
    ]);
    fireEvent.click(screen.getByTestId('pplBuilderFilterOperator-0'));
    expect(screen.getByTestId('pplBuilderFilterOperatorOption-is_between-0')).toBeInTheDocument();

    rerender(
      <WhereRow
        filters={[{ id: 'f1', field: 'service', operator: 'is', values: ['a'] }]}
        fieldNames={fieldNames}
        getFieldType={stringType}
        getValues={jest.fn().mockResolvedValue([])}
        dispatch={jest.fn()}
      />
    );
    fireEvent.click(screen.getByTestId('pplBuilderFilterOperator-0'));
    expect(
      screen.queryByTestId('pplBuilderFilterOperatorOption-is_between-0')
    ).not.toBeInTheDocument();
    expect(screen.getByTestId('pplBuilderFilterOperatorOption-is_one_of-0')).toBeInTheDocument();
  });

  it('offers every operator, the between ones too, for an untyped field from getFields', () => {
    render(
      <WhereRow
        filters={[{ id: 'f1', field: 'duration', operator: 'is', values: ['900'] }]}
        fieldNames={['duration']}
        getFieldType={() => undefined}
        isUntypedSourceField={(field) => field === 'duration'}
        getValues={jest.fn().mockResolvedValue([])}
        dispatch={jest.fn()}
      />
    );
    fireEvent.click(screen.getByTestId('pplBuilderFilterOperator-0'));
    expect(screen.getByTestId('pplBuilderFilterOperatorOption-is_between-0')).toBeInTheDocument();
    expect(screen.getByTestId('pplBuilderFilterOperatorOption-is_one_of-0')).toBeInTheDocument();
  });

  it('keeps a dataset field without a type on the string operators, as before', () => {
    renderRow([{ id: 'f1', field: 'duration', operator: 'is', values: ['900'] }], () => undefined);
    fireEvent.click(screen.getByTestId('pplBuilderFilterOperator-0'));
    expect(
      screen.queryByTestId('pplBuilderFilterOperatorOption-is_between-0')
    ).not.toBeInTheDocument();
    expect(screen.getByTestId('pplBuilderFilterOperatorOption-is_one_of-0')).toBeInTheDocument();
  });

  it("starts a new filter with the language's first operator when it doesn't offer `is`", () => {
    const dispatch = jest.fn();
    render(
      <VisualBuilderContext.Provider
        value={{ ...pplVisualBuilder, filterOperators: ['is_one_of', 'exists'] }}
      >
        <AddFilterButton fieldNames={fieldNames} getFieldType={getFieldType} dispatch={dispatch} />
      </VisualBuilderContext.Provider>
    );
    fireEvent.click(screen.getByTestId('pplBuilderAddFilter'));
    fireEvent.click(screen.getByTestId('pplBuilderFilterFieldOption-service'));
    expect(dispatch).toHaveBeenCalledWith({
      type: 'ADD_FILTER',
      filter: { field: 'service', operator: 'is_one_of', values: [] },
    });
  });

  it('changes the operator from the popover and preserves the value within the same arity', () => {
    const { dispatch } = renderRow([
      { id: 'f1', field: 'response', operator: 'is', values: ['200'] },
    ]);
    fireEvent.click(screen.getByTestId('pplBuilderFilterOperator-0'));
    fireEvent.click(screen.getByTestId('pplBuilderFilterOperatorOption-is_not-0'));
    // is and is_not share arity `one`, so the value carries over.
    expect(dispatch).toHaveBeenCalledWith({
      type: 'SET_FILTER',
      index: 0,
      filter: { operator: 'is_not', values: ['200'] },
    });
  });

  it('clears the value when the operator changes arity (is → is between)', () => {
    const { dispatch } = renderRow([
      { id: 'f1', field: 'response', operator: 'is', values: ['200'] },
    ]);
    fireEvent.click(screen.getByTestId('pplBuilderFilterOperator-0'));
    fireEvent.click(screen.getByTestId('pplBuilderFilterOperatorOption-is_between-0'));
    expect(dispatch).toHaveBeenCalledWith({
      type: 'SET_FILTER',
      index: 0,
      filter: { operator: 'is_between', values: [] },
    });
  });

  it('renders two range inputs for a between filter and writes both bounds', () => {
    const { dispatch } = renderRow([
      { id: 'f1', field: 'bytes', operator: 'is_between', values: ['1', '9'] },
    ]);
    expect((screen.getByTestId('pplBuilderFilterRangeFrom-0') as HTMLInputElement).value).toBe('1');
    expect((screen.getByTestId('pplBuilderFilterRangeTo-0') as HTMLInputElement).value).toBe('9');
    fireEvent.change(screen.getByTestId('pplBuilderFilterRangeTo-0'), { target: { value: '99' } });
    expect(dispatch).toHaveBeenCalledWith({
      type: 'SET_FILTER',
      index: 0,
      filter: { values: ['1', '99'] },
    });
  });

  it('toggles values additively for the one-of operator (string field suggestions)', async () => {
    const { dispatch } = renderRow([
      { id: 'f1', field: 'service', operator: 'is_one_of', values: ['200'] },
    ]);
    fireEvent.click(screen.getByTestId('pplBuilderFilterValues-0'));
    await waitFor(() =>
      expect(screen.getByTestId('pplBuilderFilterValueOption-0-404')).toBeInTheDocument()
    );
    fireEvent.click(screen.getByTestId('pplBuilderFilterValueOption-0-404'));
    expect(dispatch).toHaveBeenCalledWith({
      type: 'SET_FILTER',
      index: 0,
      filter: { values: ['200', '404'] },
    });
  });

  it('does not carry stale search text across a value-operator arity change', async () => {
    const getValues = jest.fn().mockResolvedValue(['auth', 'authz']);
    const baseFilter = { id: 'f1', field: 'service', operator: 'is', values: [] } as WhereFilter;
    const props = {
      fieldNames,
      getFieldType: stringType,
      getValues,
      dispatch: jest.fn(),
    };
    const { rerender } = render(<WhereRow filters={[baseFilter]} {...props} />);

    fireEvent.click(screen.getByTestId('pplBuilderFilterValue-0'));
    fireEvent.change(await screen.findByTestId('pplBuilderFilterValue-0-search'), {
      target: { value: 'xy' },
    });

    // Switching arity `one` -> `many` must mount a fresh, empty search box.
    rerender(<WhereRow filters={[{ ...baseFilter, operator: 'is_one_of' }]} {...props} />);
    fireEvent.click(screen.getByTestId('pplBuilderFilterValues-0'));
    const search = (await screen.findByTestId(
      'pplBuilderFilterValues-0-search'
    )) as HTMLInputElement;
    expect(search.value).toBe('');
  });

  it('renders a selected custom value not in the suggestions so it can be removed (one-of)', async () => {
    // `aaa` was typed in by the user, so it is selected but not among getValues.
    const { dispatch } = renderRow(
      [{ id: 'f1', field: 'service', operator: 'is_one_of', values: ['aaa', '200'] }],
      stringType
    );
    fireEvent.click(screen.getByTestId('pplBuilderFilterValues-0'));
    const customOption = await screen.findByTestId('pplBuilderFilterValueOption-0-aaa');
    expect(customOption).toBeInTheDocument();
    fireEvent.click(customOption);
    expect(dispatch).toHaveBeenCalledWith({
      type: 'SET_FILTER',
      index: 0,
      filter: { values: ['200'] },
    });
  });

  it('shows an empty-string term as a muted "(empty)" marker in the chip and popover', async () => {
    const getValues = jest.fn().mockResolvedValue(['', 'auth']);
    render(
      <WhereRow
        filters={[{ id: 'f1', field: 'service', operator: 'is_one_of', values: ['', 'auth'] }]}
        fieldNames={fieldNames}
        getFieldType={stringType}
        getValues={getValues}
        dispatch={jest.fn()}
      />
    );
    const trigger = screen.getByTestId('pplBuilderFilterValues-0');
    expect(trigger).toHaveTextContent('(empty), auth');

    fireEvent.click(trigger);
    const emptyOption = await screen.findByTestId('pplBuilderFilterValueOption-0-');
    expect(emptyOption).toHaveTextContent('(empty)');
  });

  it('changes the field from the chip and resets the operator and value', () => {
    const { dispatch } = renderRow([
      { id: 'f1', field: 'response', operator: 'is_between', values: ['1', '9'] },
    ]);
    fireEvent.click(screen.getByTestId('pplBuilderFilterField-0'));
    fireEvent.click(screen.getByTestId('pplBuilderFilterFieldOption-service'));
    expect(dispatch).toHaveBeenCalledWith({
      type: 'SET_FILTER',
      index: 0,
      filter: { field: 'service', operator: 'is', values: [] },
    });
  });

  it('does not reset when the picked field is unchanged', () => {
    const { dispatch } = renderRow([
      { id: 'f1', field: 'service', operator: 'is', values: ['auth'] },
    ]);
    fireEvent.click(screen.getByTestId('pplBuilderFilterField-0'));
    fireEvent.click(screen.getByTestId('pplBuilderFilterFieldOption-service'));
    expect(dispatch).not.toHaveBeenCalled();
  });

  it('removes a filter via the chip ✕', () => {
    const { dispatch } = renderRow([
      { id: 'f1', field: 'response', operator: 'is', values: ['200'] },
    ]);
    fireEvent.click(screen.getByTestId('pplBuilderRemoveFilter-0'));
    expect(dispatch).toHaveBeenCalledWith({ type: 'REMOVE_FILTER', index: 0 });
  });

  it('adds a second condition via Add filter when filters exist', () => {
    const { dispatch } = renderRow([
      { id: 'f1', field: 'response', operator: 'is', values: ['200'] },
    ]);
    fireEvent.click(screen.getByTestId('pplBuilderAddFilter'));
    fireEvent.click(screen.getByTestId('pplBuilderFilterFieldOption-service'));
    expect(dispatch).toHaveBeenCalledWith({
      type: 'ADD_FILTER',
      filter: { field: 'service', operator: 'is', values: [] },
    });
  });

  it('re-fetches suggestions with the typed search term (debounced)', () => {
    jest.useFakeTimers();
    try {
      const getValues = jest.fn().mockResolvedValue(['auth', 'authz']);
      render(
        <WhereRow
          filters={[{ id: 'f1', field: 'service', operator: 'is', values: [] }]}
          fieldNames={fieldNames}
          getFieldType={stringType}
          getValues={getValues}
          dispatch={jest.fn()}
        />
      );
      // Opening the popover fetches the unfiltered list (no search term).
      fireEvent.click(screen.getByTestId('pplBuilderFilterValue-0'));
      expect(getValues).toHaveBeenLastCalledWith('service', undefined);

      const search = screen.getByTestId('pplBuilderFilterValue-0-search');
      fireEvent.change(search, { target: { value: 'aut' } });
      // Debounced: the filtered fetch fires only after the timer elapses.
      expect(getValues).toHaveBeenCalledTimes(1);
      act(() => {
        jest.advanceTimersByTime(400);
      });
      expect(getValues).toHaveBeenLastCalledWith('service', 'aut');
    } finally {
      jest.useRealTimers();
    }
  });

  describe('a matches (pattern) filter', () => {
    const withMatches = {
      ...pplVisualBuilder,
      filterOperators: ['is', 'is_not', 'matches'],
    } as any;
    const renderMatches = (filters: WhereFilter[]) => {
      const dispatch = jest.fn();
      const getValues = jest.fn().mockResolvedValue(['200']);
      const utils = render(
        <VisualBuilderContext.Provider value={withMatches}>
          <WhereRow
            filters={filters}
            fieldNames={fieldNames}
            getFieldType={stringType}
            getValues={getValues}
            dispatch={dispatch}
          />
        </VisualBuilderContext.Provider>
      );
      return { ...utils, dispatch, getValues };
    };

    it('takes its pattern in a text box even where values are suggested', () => {
      const { getValues } = renderMatches([
        { id: 'f1', field: 'service', operator: 'matches', values: ['(?i)auth'] },
      ]);
      const input = screen.getByTestId('pplBuilderFilterValue-0') as HTMLInputElement;
      expect(input.tagName).toBe('INPUT');
      expect(input.value).toBe('(?i)auth');
      expect(input.placeholder).toBe('pattern');
      expect(getValues).not.toHaveBeenCalled();
    });

    it('starts empty when switching between a value and a pattern', () => {
      const { dispatch } = renderMatches([
        { id: 'f1', field: 'service', operator: 'is', values: ['a.b'] },
      ]);
      fireEvent.click(screen.getByTestId('pplBuilderFilterOperator-0'));
      fireEvent.click(screen.getByTestId('pplBuilderFilterOperatorOption-matches-0'));
      expect(dispatch).toHaveBeenCalledWith({
        type: 'SET_FILTER',
        index: 0,
        filter: { operator: 'matches', values: [] },
      });
    });

    it('is not offered by PPL', () => {
      renderRow([{ id: 'f1', field: 'service', operator: 'is', values: ['x'] }]);
      fireEvent.click(screen.getByTestId('pplBuilderFilterOperator-0'));
      expect(
        screen.queryByTestId('pplBuilderFilterOperatorOption-matches-0')
      ).not.toBeInTheDocument();
    });
  });

  describe("for a source that can't suggest values", () => {
    const renderTyped = (filters: WhereFilter[]) => {
      const dispatch = jest.fn();
      const getValues = jest.fn().mockResolvedValue(['200']);
      const utils = render(
        <VisualBuilderContext.Provider value={{ ...pplVisualBuilder, valueSuggestions: false }}>
          <WhereRow
            filters={filters}
            fieldNames={fieldNames}
            getFieldType={stringType}
            getValues={getValues}
            dispatch={dispatch}
          />
        </VisualBuilderContext.Provider>
      );
      return { ...utils, dispatch, getValues };
    };

    it('takes a single value in a text box, without a suggestion dropdown', () => {
      const { dispatch, getValues } = renderTyped([
        { id: 'f1', field: 'service', operator: 'is', values: [] },
      ]);
      const input = screen.getByTestId('pplBuilderFilterValue-0');
      expect(input.tagName).toBe('INPUT');
      fireEvent.change(input, { target: { value: 'auth' } });
      expect(dispatch).toHaveBeenLastCalledWith({
        type: 'SET_FILTER',
        index: 0,
        filter: { values: ['auth'] },
      });
      expect(getValues).not.toHaveBeenCalled();
    });

    it('takes several values as comma-separated text and keeps the text as typed', () => {
      const { dispatch } = renderTyped([
        { id: 'f1', field: 'service', operator: 'is_one_of', values: [] },
      ]);
      const input = screen.getByTestId('pplBuilderFilterValues-0') as HTMLInputElement;
      expect(input.tagName).toBe('INPUT');
      fireEvent.change(input, { target: { value: 'auth, web,' } });
      expect(dispatch).toHaveBeenLastCalledWith({
        type: 'SET_FILTER',
        index: 0,
        filter: { values: ['auth', 'web'] },
      });
      // The trailing comma stays while typing, though no value follows it yet.
      expect(input.value).toBe('auth, web,');
    });

    it('shows the values a filter already has', () => {
      renderTyped([{ id: 'f1', field: 'service', operator: 'is_one_of', values: ['a', 'b'] }]);
      expect((screen.getByTestId('pplBuilderFilterValues-0') as HTMLInputElement).value).toBe(
        'a, b'
      );
    });
  });
});

describe('a filter satisfied by any of several conditions', () => {
  it('is one chip showing each condition, that can only be removed', () => {
    const dispatch = jest.fn();
    render(
      <WhereRow
        filters={[
          {
            id: 'f',
            field: 'severityText',
            operator: 'is_one_of',
            values: ['ERROR', 'Error', 'error', 'FATAL'],
            orWith: [{ field: 'severityNumber', operator: 'is_between', values: ['17', ''] }],
          },
        ]}
        fieldNames={['severityText', 'severityNumber']}
        getFieldType={() => 'string'}
        getValues={async () => []}
        dispatch={dispatch}
      />
    );
    const chip = screen.getByTestId('pplBuilderFilterOr-0');
    expect(chip).toHaveTextContent('severityText');
    expect(chip).toHaveTextContent('ERROR, Error +2');
    expect(chip).toHaveTextContent('or');
    expect(chip).toHaveTextContent('severityNumber');
    expect(chip).toHaveTextContent('≥ 17');
    expect(screen.queryByTestId('pplBuilderFilterField-0')).not.toBeInTheDocument();
    fireEvent.click(screen.getByTestId('pplBuilderRemoveFilter-0'));
    expect(dispatch).toHaveBeenCalledWith({ type: 'REMOVE_FILTER', index: 0 });
  });
});

describe('a duration filter that came from Code', () => {
  it('is not rewritten by tabbing through it', () => {
    const dispatch = jest.fn();
    render(
      <DurationFieldsContext.Provider value={new Set(['durationInNanos'])}>
        <WhereRow
          filters={[
            // 1.234567 ms: shown rounded, as 1.235ms, which would read back as 1235000.
            { id: 'f', field: 'durationInNanos', operator: 'is_between', values: ['1234567', ''] },
          ]}
          fieldNames={['durationInNanos']}
          getFieldType={() => 'number'}
          getValues={async () => []}
          dispatch={dispatch}
        />
      </DurationFieldsContext.Provider>
    );
    const from = screen.getByTestId('pplBuilderFilterRangeFrom-0');
    fireEvent.focus(from);
    fireEvent.blur(from);
    expect(dispatch).not.toHaveBeenCalled();
    fireEvent.change(from, { target: { value: '2ms' } });
    fireEvent.blur(from);
    expect(dispatch).toHaveBeenCalledWith({
      type: 'SET_FILTER',
      index: 0,
      filter: { values: ['2000000', ''] },
    });
  });
});

describe('a value picker whose values could not be loaded', () => {
  it('says so, with a retry, instead of "Type a value"', async () => {
    const getValues = jest.fn().mockRejectedValueOnce(new Error('boom')).mockResolvedValue(['200']);
    render(
      <WhereRow
        filters={[{ id: 'f', field: 'service', operator: 'is_one_of', values: [] }]}
        fieldNames={['service']}
        getFieldType={() => 'string'}
        getValues={getValues}
        dispatch={jest.fn()}
      />
    );
    fireEvent.click(screen.getByTestId('pplBuilderFilterValues-0'));
    expect(await screen.findByTestId('pplBuilderMenuError')).toHaveTextContent(
      "Couldn't load values."
    );
    fireEvent.click(screen.getByTestId('pplBuilderMenuRetry'));
    expect(await screen.findByTestId('pplBuilderFilterValueOption-0-200')).toBeInTheDocument();
    expect(screen.queryByTestId('pplBuilderMenuError')).not.toBeInTheDocument();
  });
});

describe('an "or" filter whose conditions are on two names for the same thing', () => {
  it('shows them as one entry, not the same text twice', () => {
    render(
      <WhereRow
        filters={[
          {
            id: 'f',
            field: 'status.code',
            operator: 'is',
            values: ['2'],
            orWith: [
              { field: 'http.new', operator: 'is_between', values: ['500', '600'] },
              { field: 'http.old', operator: 'is_between', values: ['500', '600'] },
            ],
          },
        ]}
        fieldNames={['status.code', 'http.new', 'http.old']}
        getFieldType={() => 'number'}
        getValues={async () => []}
        dispatch={jest.fn()}
      />,
      {
        wrapper: ({ children }) => (
          <FieldLabelContext.Provider
            value={(field: string) => (field.startsWith('http.') ? 'HTTP status code' : field)}
          >
            {children}
          </FieldLabelContext.Provider>
        ),
      }
    );
    const chip = screen.getByTestId('pplBuilderFilterOr-0');
    expect(chip.textContent?.match(/HTTP status code/g)).toHaveLength(1);
    expect(chip).toHaveTextContent('HTTP status code (any of 2 names)');
    expect(chip).toHaveTextContent('500 – 600');
  });
});
