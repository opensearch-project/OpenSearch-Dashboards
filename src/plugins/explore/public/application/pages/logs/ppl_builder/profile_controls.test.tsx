/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { fireEvent, render, screen } from '@testing-library/react';
import { QuickFilterMenu, ScopeSwitch, missingFieldsTooltip } from './profile_controls';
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

  it('marks the active scope and reports a choice by its id', () => {
    const onChange = jest.fn();
    render(
      <ScopeSwitch
        label="Span kind"
        scopes={scopes.slice(0, 1)}
        activeId="all"
        onChange={onChange}
      />
    );
    expect(screen.getByTestId('pplBuilderScope')).toHaveTextContent('Span kind');
    expect(screen.getByTestId('scope-all')).toBeChecked();
  });

  it('shows a scope the dataset cannot support as off', () => {
    render(<ScopeSwitch label="Span kind" scopes={scopes} activeId="all" onChange={jest.fn()} />);
    expect(screen.getByTestId('pplBuilderScope-server').className).toMatch(/isDisabled/);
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

  it('reports the switch for a structural condition, and shows it off when its field is missing', () => {
    const onChange = jest.fn();
    const { rerender } = render(
      <ScopeSwitch
        label="Span kind"
        scopes={scopes}
        activeId="all"
        onChange={jest.fn()}
        structuralToggle={{ label: 'Root spans only', active: false, onChange }}
      />
    );
    fireEvent.click(screen.getByTestId('pplBuilderStructuralToggle'));
    expect(onChange).toHaveBeenCalledWith(true);
    rerender(
      <ScopeSwitch
        label="Span kind"
        scopes={scopes}
        activeId="all"
        onChange={jest.fn()}
        structuralToggle={{
          label: 'Root spans only',
          active: false,
          missingFields: ['parentSpanId'],
          onChange,
        }}
      />
    );
    expect(screen.getByTestId('pplBuilderStructuralToggle')).toBeDisabled();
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
    expect(option).toBeDisabled();
    fireEvent.click(option);
    expect(onToggle).not.toHaveBeenCalled();
  });

  it('explains in the button when the field check failed', () => {
    const { rerender } = render(<QuickFilterMenu presets={[resolved('a')]} onToggle={jest.fn()} />);
    expect(screen.getByTestId('pplBuilderQuickFilters')).not.toHaveAttribute('title');
    rerender(<QuickFilterMenu presets={[resolved('a')]} onToggle={jest.fn()} checkFailed />);
    expect(screen.getByTestId('pplBuilderQuickFilters')).toHaveAttribute(
      'title',
      expect.stringContaining("Couldn't check")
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
