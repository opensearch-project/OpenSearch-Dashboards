/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { render, screen } from '@testing-library/react';
import { ValueMappingPanel } from './value_mapping_panel';
import { ThresholdPanel } from '../threshold/threshold_panel';

describe('ValueMappingPanel', () => {
  it('renders its section with its own id', () => {
    render(<ValueMappingPanel onChange={jest.fn()} />);

    expect(screen.getByRole('button', { name: 'Value mappings' })).toHaveAttribute(
      'aria-controls',
      'valueMappingSection'
    );
  });

  it("doesn't share its section id with the threshold section rendered beside it", () => {
    // Some charts (e.g. state timeline) render both sections in the same style panel.
    const { container } = render(
      <>
        <ValueMappingPanel onChange={jest.fn()} />
        <ThresholdPanel onChange={jest.fn()} />
      </>
    );

    const controlled = Array.from(container.querySelectorAll('[aria-controls]')).map((el) =>
      el.getAttribute('aria-controls')
    );
    expect(controlled).toEqual(expect.arrayContaining(['valueMappingSection', 'thresholdSection']));
    expect(new Set(controlled).size).toBe(controlled.length);
  });
});
