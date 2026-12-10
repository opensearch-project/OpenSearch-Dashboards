/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { render, screen, fireEvent } from '@testing-library/react';
import { ModeButtonGroup } from './mode_button_group';

jest.mock('@osd/i18n', () => ({
  i18n: { translate: jest.fn((_key, opts) => opts.defaultMessage) },
}));

describe('ModeButtonGroup', () => {
  it('renders both mode options', () => {
    render(<ModeButtonGroup mode="code" onChange={jest.fn()} />);
    expect(screen.getByTestId('pplBuilderModeToggle')).toBeInTheDocument();
    expect(screen.getByTestId('pplBuilderModeToggle-code')).toBeInTheDocument();
    expect(screen.getByTestId('pplBuilderModeToggle-builder')).toBeInTheDocument();
  });

  it('fires onChange with "builder" when the Builder option is clicked', () => {
    const onChange = jest.fn();
    render(<ModeButtonGroup mode="code" onChange={onChange} />);
    fireEvent.click(screen.getByTestId('pplBuilderModeToggle-builder'));
    expect(onChange).toHaveBeenCalledWith('builder');
  });

  it('fires onChange with "code" when the Code option is clicked', () => {
    const onChange = jest.fn();
    render(<ModeButtonGroup mode="builder" onChange={onChange} />);
    fireEvent.click(screen.getByTestId('pplBuilderModeToggle-code'));
    expect(onChange).toHaveBeenCalledWith('code');
  });

  it('disables the Builder option when builderDisabled is set', () => {
    render(<ModeButtonGroup mode="code" onChange={jest.fn()} builderDisabled />);
    expect(screen.getByTestId('pplBuilderModeToggle-builder')).toBeDisabled();
    expect(screen.getByTestId('pplBuilderModeToggle-code')).not.toBeDisabled();
  });

  it("shows the selected mode in OUI's default colour, not a primary fill, so Refresh stays the one primary action", () => {
    render(<ModeButtonGroup mode="code" onChange={jest.fn()} />);
    expect(screen.getByTestId('seg-pplBuilderModeToggle-code')).toBeChecked();
    expect(screen.getByTestId('seg-pplBuilderModeToggle-builder')).not.toBeChecked();
    const selected = screen.getByTestId('pplBuilderModeToggle-code');
    expect(selected.className).toMatch(/--text/);
    expect(selected.className).not.toMatch(/primary/);
  });

  describe('Prompt', () => {
    it('is a choice of Code and Prompt alone when the page has no builder', () => {
      render(
        <ModeButtonGroup
          mode="code"
          onChange={jest.fn()}
          prompt={{ selected: false, onSelect: jest.fn() }}
          hideBuilder
        />
      );
      expect(screen.getByTestId('pplBuilderModeToggle-code')).toBeInTheDocument();
      expect(screen.getByTestId('pplBuilderModeToggle-prompt')).toBeInTheDocument();
      expect(screen.queryByTestId('pplBuilderModeToggle-builder')).not.toBeInTheDocument();
    });

    it('has no Prompt option unless it is offered', () => {
      render(<ModeButtonGroup mode="code" onChange={jest.fn()} />);
      expect(screen.queryByTestId('pplBuilderModeToggle-prompt')).not.toBeInTheDocument();
    });

    it('offers Prompt as a third option, and reports it without changing the mode', () => {
      const onChange = jest.fn();
      const onSelect = jest.fn();
      render(
        <ModeButtonGroup mode="code" onChange={onChange} prompt={{ selected: false, onSelect }} />
      );
      // The option's own radio, as a browser fires it for a click on its label.
      fireEvent.click(screen.getByTestId('seg-pplBuilderModeToggle-prompt'));
      expect(onSelect).toHaveBeenCalled();
      expect(onChange).not.toHaveBeenCalled();
    });

    it('shows Prompt as the one that is on while the editor is in it, and Code or Builder leave it', () => {
      const onChange = jest.fn();
      render(
        <ModeButtonGroup
          mode="builder"
          onChange={onChange}
          prompt={{ selected: true, onSelect: jest.fn() }}
        />
      );
      expect(screen.getByTestId('pplBuilderModeToggle-prompt')).toHaveClass(
        'euiButtonGroupButton-isSelected'
      );
      expect(screen.getByTestId('pplBuilderModeToggle-builder')).not.toHaveClass(
        'euiButtonGroupButton-isSelected'
      );
      fireEvent.click(screen.getByTestId('pplBuilderModeToggle-code'));
      expect(onChange).toHaveBeenCalledWith('code');
    });
  });
});
