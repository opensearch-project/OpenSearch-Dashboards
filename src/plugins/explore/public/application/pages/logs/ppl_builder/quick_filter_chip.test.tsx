/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { QuickFilterChip, QuickFilterChipProps } from './quick_filter_chip';

const props = (extra: Partial<QuickFilterChipProps> = {}): QuickFilterChipProps => ({
  id: 'errors',
  filterIds: ['f1'],
  label: 'Errors',
  description: 'Status is error',
  queryText: '`status.code` = 2',
  onRemove: jest.fn(),
  ...extra,
});

describe('QuickFilterChip', () => {
  it('shows the preset name, and removes it from the ×', () => {
    const onRemove = jest.fn();
    render(<QuickFilterChip {...props({ onRemove })} />);
    expect(screen.getByTestId('pplBuilderQuickChip-errors')).toHaveTextContent('Errors');
    fireEvent.click(screen.getByTestId('pplBuilderQuickChipRemove-errors'));
    expect(onRemove).toHaveBeenCalledTimes(1);
  });

  it('names what it removes for a screen reader', () => {
    render(<QuickFilterChip {...props()} />);
    expect(screen.getByLabelText('Remove Errors')).toBeInTheDocument();
  });

  it('has no flyout when there is no value to change', () => {
    render(<QuickFilterChip {...props()} />);
    expect(screen.getByTestId('pplBuilderQuickChipLabel-errors').tagName).toBe('SPAN');
  });

  it('opens a flyout for a value, checks the current one and reports a pick', () => {
    const onSelect = jest.fn();
    render(
      <QuickFilterChip
        {...props({
          id: 'slow',
          label: 'Slower than 1s',
          valueEdit: {
            title: 'Slower than',
            options: [
              { value: '500', label: '500ms' },
              { value: '1000', label: '1s' },
            ],
            selected: '1000',
            onSelect,
          },
        })}
      />
    );
    const label = screen.getByTestId('pplBuilderQuickChipLabel-slow');
    expect(label).toHaveAttribute('aria-haspopup', 'listbox');
    fireEvent.click(label);
    expect(
      screen.getByText('Slower than', { selector: '.plqFnPopover__title' })
    ).toBeInTheDocument();
    expect(screen.getByTestId('pplBuilderQuickChipOption-slow-1000')).toHaveAttribute(
      'aria-selected',
      'true'
    );
    fireEvent.click(screen.getByTestId('pplBuilderQuickChipOption-slow-500'));
    expect(onSelect).toHaveBeenCalledWith('500');
  });
});
