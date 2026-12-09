/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { SegmentedButtons } from './segmented_buttons';

const options = [
  { id: 'a', label: 'A', testId: 'optA' },
  { id: 'b', label: 'B', testId: 'optB' },
  { id: 'c', label: 'C', testId: 'optC', disabled: true },
];

describe('SegmentedButtons', () => {
  it('is a named group, the chosen one checked', () => {
    render(
      <SegmentedButtons legend="Kind" options={options} selected={['b']} onChange={jest.fn()} />
    );
    expect(screen.getByRole('group', { name: 'Kind' })).toBeInTheDocument();
    expect(screen.getByTestId('seg-optA')).not.toBeChecked();
    expect(screen.getByTestId('seg-optB')).toBeChecked();
  });

  it('is OUI’s compressed button group in its default colour, with no primary fill', () => {
    render(
      <SegmentedButtons legend="Kind" options={options} selected={['a']} onChange={jest.fn()} />
    );
    const className = screen.getByTestId('optA').className;
    // OUI's compressed size is its `--small` class; the default colour is `text`, not `primary`.
    expect(className).toMatch(/--small/);
    expect(className).toMatch(/--text/);
    expect(className).not.toMatch(/primary/);
  });

  it('reports the id of the button picked, and nothing for one that is off', () => {
    const onChange = jest.fn();
    render(
      <SegmentedButtons legend="Kind" options={options} selected={['a']} onChange={onChange} />
    );
    fireEvent.click(screen.getByTestId('seg-optB'));
    expect(onChange).toHaveBeenCalledWith('b');
    expect(screen.getByTestId('optC')).toBeDisabled();
  });

  it('can have any number on, as independent toggles', () => {
    const onChange = jest.fn();
    render(
      <SegmentedButtons
        multi
        legend="Kind"
        options={options}
        selected={['a', 'b']}
        onChange={onChange}
      />
    );
    expect(screen.getByTestId('optA')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('optB')).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByTestId('optA'));
    expect(onChange).toHaveBeenCalledWith('a');
  });
});
