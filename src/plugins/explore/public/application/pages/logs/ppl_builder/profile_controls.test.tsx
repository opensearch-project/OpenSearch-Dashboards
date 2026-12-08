/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import {
  PinnedFilter,
  QuickFilterMenu,
  ScopeSwitch,
  missingFieldsTooltip,
} from './profile_controls';
import { ProfileFilterPreset } from './profile';

const preset = (id: string, extra: Partial<ProfileFilterPreset> = {}): ProfileFilterPreset => ({
  id,
  label: `Label ${id}`,
  conditions: [],
  ...extra,
});
const resolved = (id: string, extra: object = {}) => ({
  preset: preset(id),
  filters: [{ field: 'f', operator: 'is' as const, values: ['1'] }],
  active: false,
  ...extra,
});

describe('ScopeSwitch', () => {
  const scopes = [
    { id: 'all', label: 'All', filters: [] },
    { id: 'server', label: 'Server', filters: [], missingFields: ['kind'] },
  ];

  it('shows the active scope in its dropdown and reports a choice by its id', () => {
    const onChange = jest.fn();
    render(
      <ScopeSwitch
        label="Span kind"
        scopes={[
          { id: 'all', label: 'All', filters: [] },
          { id: 'client', label: 'Client', filters: [] },
        ]}
        activeId="all"
        onChange={onChange}
      />
    );
    expect(screen.getByTestId('pplBuilderScope')).toHaveTextContent('Span kind');
    expect(screen.getByTestId('pplBuilderScopeButton')).toHaveTextContent('All');
    fireEvent.click(screen.getByTestId('pplBuilderScopeButton'));
    fireEvent.click(screen.getByTestId('pplBuilderScope-client'));
    expect(onChange).toHaveBeenCalledWith('client');
  });

  it('shows a scope the dataset cannot support as off', () => {
    render(<ScopeSwitch label="Span kind" scopes={scopes} activeId="all" onChange={jest.fn()} />);
    fireEvent.click(screen.getByTestId('pplBuilderScopeButton'));
    expect(screen.getByTestId('pplBuilderScope-server')).toHaveAttribute('aria-disabled', 'true');
  });

  it('is announced as a single choice, unlike the checked multi-select menus', () => {
    render(<ScopeSwitch label="Span kind" scopes={scopes} activeId="all" onChange={jest.fn()} />);
    fireEvent.click(screen.getByTestId('pplBuilderScopeButton'));
    expect(screen.getByRole('listbox')).not.toHaveAttribute('aria-multiselectable');
  });

  it('says nothing about what is off when everything is on', () => {
    render(
      <ScopeSwitch
        label="Span kind"
        scopes={scopes.slice(0, 1)}
        activeId="all"
        onChange={jest.fn()}
      />
    );
    expect(screen.queryByLabelText(/Not available/)).not.toBeInTheDocument();
  });

  it('has an info hint only when it is given one', () => {
    const { rerender } = render(
      <ScopeSwitch label="Span kind" scopes={scopes} activeId="all" onChange={jest.fn()} />
    );
    expect(screen.queryByLabelText('Matches spans')).not.toBeInTheDocument();
    rerender(
      <ScopeSwitch
        label="Span kind"
        hint="Matches spans"
        scopes={scopes}
        activeId="all"
        onChange={jest.fn()}
      />
    );
    expect(screen.getByLabelText('Matches spans')).toBeInTheDocument();
  });

  it('reports the root spans choice, and shows it off when its field is missing', () => {
    const onChange = jest.fn();
    const toggle = {
      label: 'Root spans',
      includedLabel: 'Included',
      onlyLabel: 'Only',
      active: false,
      onChange,
    };
    const { rerender } = render(
      <ScopeSwitch
        label="Span kind"
        scopes={scopes}
        activeId="all"
        onChange={jest.fn()}
        structuralToggle={toggle}
      />
    );
    expect(screen.getByTestId('pplBuilderStructuralButton')).toHaveTextContent('Included');
    fireEvent.click(screen.getByTestId('pplBuilderStructuralButton'));
    fireEvent.click(screen.getByTestId('pplBuilderStructuralToggle'));
    expect(onChange).toHaveBeenCalledWith(true);
    rerender(
      <ScopeSwitch
        label="Span kind"
        scopes={scopes}
        activeId="all"
        onChange={jest.fn()}
        structuralToggle={{ ...toggle, missingFields: ['parentSpanId'] }}
      />
    );
    const roots = screen.getByTestId('pplBuilderStructuralButton');
    expect(roots).toHaveAttribute('aria-disabled', 'true');
    expect(roots).toHaveAccessibleDescription(/parentSpanId/);
    expect(roots).toHaveAttribute('aria-haspopup', 'listbox');
  });
});

describe('QuickFilterMenu', () => {
  const open = () => fireEvent.click(screen.getByTestId('pplBuilderQuickFilters'));

  it('has no button when there is nothing to offer', () => {
    render(<QuickFilterMenu presets={[]} onToggle={jest.fn()} />);
    expect(screen.queryByTestId('pplBuilderQuickFilters')).not.toBeInTheDocument();
  });

  it('reports a pick, and stays open for the next', () => {
    const onToggle = jest.fn();
    render(<QuickFilterMenu presets={[resolved('a'), resolved('b')]} onToggle={onToggle} />);
    open();
    fireEvent.click(screen.getByTestId('pplBuilderQuickFilterOption-a'));
    expect(onToggle).toHaveBeenCalledTimes(1);
    expect(onToggle.mock.calls[0][0].preset.id).toBe('a');
    expect(screen.getByTestId('pplBuilderQuickFilterOption-b')).toBeInTheDocument();
  });

  it('checks the filters that are on', () => {
    render(
      <QuickFilterMenu
        presets={[resolved('a', { active: true }), resolved('b')]}
        onToggle={jest.fn()}
      />
    );
    open();
    const checked = (id: string) =>
      screen
        .getByTestId(`pplBuilderQuickFilterOption-${id}`)
        .querySelector('.plqFieldOption__check--hidden') === null;
    expect(checked('a')).toBe(true);
    expect(checked('b')).toBe(false);
  });

  it('shows a filter the dataset cannot express as off, and never picks it', () => {
    const onToggle = jest.fn();
    render(
      <QuickFilterMenu
        presets={[
          resolved('a', { filters: [], missingFields: ['attributes.rpc.grpc.status_code'] }),
        ]}
        onToggle={onToggle}
      />
    );
    open();
    const option = screen.getByTestId('pplBuilderQuickFilterOption-a');
    expect(option).toHaveAttribute('aria-disabled', 'true');
    fireEvent.click(option);
    expect(onToggle).not.toHaveBeenCalled();
  });

  it('explains in the button when the field check failed', () => {
    const { rerender } = render(<QuickFilterMenu presets={[resolved('a')]} onToggle={jest.fn()} />);
    expect(screen.queryByLabelText(/Couldn't check/)).not.toBeInTheDocument();
    rerender(<QuickFilterMenu presets={[resolved('a')]} onToggle={jest.fn()} checkFailed />);
    // A warning beside the button that keyboard and touch reach, and the button points to it.
    expect(screen.getByLabelText(/Couldn't check/)).toBeInTheDocument();
    expect(screen.getByTestId('pplBuilderQuickFilters')).toHaveAttribute(
      'aria-describedby',
      'plqFieldCheckFailed'
    );
  });

  it('narrows by what is typed', () => {
    render(<QuickFilterMenu presets={[resolved('a'), resolved('b')]} onToggle={jest.fn()} />);
    open();
    fireEvent.change(screen.getByPlaceholderText('Search quick filters…'), {
      target: { value: 'Label b' },
    });
    expect(screen.queryByTestId('pplBuilderQuickFilterOption-a')).not.toBeInTheDocument();
    expect(screen.getByTestId('pplBuilderQuickFilterOption-b')).toBeInTheDocument();
  });
});

describe('missingFieldsTooltip', () => {
  it('names the fields', () => {
    expect(missingFieldsTooltip(['a', 'b'])).toBe('Not available: this dataset has no a, b');
  });
});

describe('PinnedFilter', () => {
  const open = () => fireEvent.click(screen.getByTestId('pplBuilderPinnedButton-service'));

  it('lists the values found for its field and reports the ones picked', async () => {
    const getValues = jest.fn(async () => ['cart', 'frontend']);
    const onChange = jest.fn();
    render(
      <PinnedFilter
        id="service"
        label="Service"
        field="svc"
        values={['cart']}
        getValues={getValues}
        onChange={onChange}
      />
    );
    expect(screen.getByTestId('pplBuilderPinnedButton-service')).toHaveTextContent('cart');
    open();
    fireEvent.click(await screen.findByTestId('pplBuilderPinnedOption-service-frontend'));
    expect(getValues).toHaveBeenCalledWith('svc', undefined, expect.any(AbortSignal));
    expect(onChange).toHaveBeenCalledWith(['cart', 'frontend']);
  });

  it('shows Any with no value, and takes a picked value off again', async () => {
    const onChange = jest.fn();
    const { rerender } = render(
      <PinnedFilter
        id="service"
        label="Service"
        field="svc"
        values={[]}
        getValues={async () => []}
        onChange={onChange}
      />
    );
    expect(screen.getByTestId('pplBuilderPinnedButton-service')).toHaveTextContent('Any');
    rerender(
      <PinnedFilter
        id="service"
        label="Service"
        field="svc"
        values={['cart']}
        getValues={async () => ['cart']}
        onChange={onChange}
      />
    );
    open();
    fireEvent.click(await screen.findByTestId('pplBuilderPinnedOption-service-cart'));
    expect(onChange).toHaveBeenCalledWith([]);
  });

  it('lists a fixed set by its labels, without asking the data or taking typed values', async () => {
    const getValues = jest.fn(async () => []);
    render(
      <PinnedFilter
        id="service"
        label="Status"
        field="status.code"
        values={['2']}
        fixedOptions={[
          { value: '2', label: 'Error' },
          { value: '1', label: 'Ok' },
        ]}
        getValues={getValues}
        onChange={jest.fn()}
      />
    );
    expect(screen.getByTestId('pplBuilderPinnedButton-service')).toHaveTextContent('Error');
    open();
    expect(await screen.findByTestId('pplBuilderPinnedOption-service-1')).toHaveTextContent('Ok');
    expect(getValues).not.toHaveBeenCalled();
  });

  it('is off, naming the missing field, when the data lacks it', () => {
    render(
      <PinnedFilter
        id="service"
        label="Service"
        field="svc"
        values={[]}
        missingFields={['svc']}
        getValues={async () => []}
        onChange={jest.fn()}
      />
    );
    expect(screen.getByTestId('pplBuilderPinnedButton-service')).toHaveAttribute(
      'aria-disabled',
      'true'
    );
  });
});

describe('PinnedFilter loading and access', () => {
  const open = () => fireEvent.click(screen.getByTestId('pplBuilderPinnedButton-service'));
  const renderPinned = (getValues: any, extra = {}) =>
    render(
      <PinnedFilter
        id="service"
        label="Service"
        field="svc"
        values={[]}
        getValues={getValues}
        onChange={jest.fn()}
        {...extra}
      />
    );

  it('says a failed load failed, with a retry, and does not read it as an empty field', async () => {
    const getValues = jest
      .fn()
      .mockRejectedValueOnce(new Error('boom'))
      .mockResolvedValue(['cart']);
    renderPinned(getValues);
    open();
    expect(await screen.findByTestId('pplBuilderMenuError')).toHaveTextContent(
      "Couldn't load values."
    );
    expect(screen.queryByText('Type a value')).not.toBeInTheDocument();
    fireEvent.click(screen.getByTestId('pplBuilderMenuRetry'));
    expect(await screen.findByTestId('pplBuilderPinnedOption-service-cart')).toBeInTheDocument();
    expect(screen.queryByTestId('pplBuilderMenuError')).not.toBeInTheDocument();
    expect(getValues).toHaveBeenCalledTimes(2);
  });

  it('still takes a typed value when the load failed', async () => {
    const onChange = jest.fn();
    renderPinned(jest.fn().mockRejectedValue(new Error('boom')), { onChange });
    open();
    await screen.findByTestId('pplBuilderMenuError');
    fireEvent.change(screen.getByTestId('pplBuilderPinnedSearch-service'), {
      target: { value: 'custom' },
    });
    fireEvent.click(await screen.findByTestId('pplBuilderPinnedCreate-service'));
    expect(onChange).toHaveBeenCalledWith(['custom']);
  });

  it('cancels the request a newer search replaces, and the one open when it goes away', async () => {
    const signals: AbortSignal[] = [];
    const getValues = jest.fn((_field, _term, signal) => {
      signals.push(signal);
      return new Promise(() => {});
    });
    const { unmount } = renderPinned(getValues);
    open();
    fireEvent.change(await screen.findByTestId('pplBuilderPinnedSearch-service'), {
      target: { value: 'c' },
    });
    await waitFor(() => expect(signals.length).toBeGreaterThan(1));
    expect(signals[0].aborted).toBe(true);
    unmount();
    expect(signals[signals.length - 1].aborted).toBe(true);
  });

  it('says whether it is open, and stays focusable with its reason when off', () => {
    const { rerender } = renderPinned(jest.fn().mockResolvedValue([]));
    const button = screen.getByTestId('pplBuilderPinnedButton-service');
    expect(button).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(button);
    expect(button).toHaveAttribute('aria-expanded', 'true');
    rerender(
      <PinnedFilter
        id="service"
        label="Service"
        field="svc"
        values={[]}
        missingFields={['svc']}
        getValues={jest.fn()}
        onChange={jest.fn()}
      />
    );
    const off = screen.getByTestId('pplBuilderPinnedButton-service');
    expect(off).not.toBeDisabled();
    expect(off).toHaveAttribute('aria-disabled', 'true');
    expect(off).toHaveAccessibleDescription('Not available: this dataset has no svc');
  });

  it('lists its options as a listbox', async () => {
    renderPinned(jest.fn().mockResolvedValue(['cart']));
    open();
    expect(await screen.findByRole('listbox')).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'cart' })).toHaveAttribute('aria-selected', 'false');
  });
});

describe('a quick filter that is off', () => {
  it('gives its reason to assistive technology, not only to a hover tooltip', () => {
    render(
      <QuickFilterMenu
        presets={[
          {
            preset: { id: 'a', label: 'Option A', conditions: [] },
            filters: [],
            missingFields: ['kind'],
            active: false,
          },
        ]}
        onToggle={jest.fn()}
      />
    );
    fireEvent.click(screen.getByTestId('pplBuilderQuickFilters'));
    expect(screen.getByTestId('pplBuilderQuickFilterOption-a')).toHaveAccessibleDescription(
      'Not available: this dataset has no kind'
    );
  });
});

describe('PinnedFilter values', () => {
  it('does not offer an empty value, which would be a row with no label', async () => {
    render(
      <PinnedFilter
        id="severity"
        label="Severity"
        field="severityText"
        values={[]}
        getValues={jest.fn().mockResolvedValue(['INFO', '', 'ERROR'])}
        onChange={jest.fn()}
      />
    );
    fireEvent.click(screen.getByTestId('pplBuilderPinnedButton-severity'));
    expect(await screen.findByTestId('pplBuilderPinnedOption-severity-INFO')).toBeInTheDocument();
    expect(screen.getByTestId('pplBuilderPinnedOption-severity-ERROR')).toBeInTheDocument();
    expect(screen.queryByTestId('pplBuilderPinnedOption-severity-')).not.toBeInTheDocument();
    expect(screen.getAllByRole('option')).toHaveLength(2);
  });
});
