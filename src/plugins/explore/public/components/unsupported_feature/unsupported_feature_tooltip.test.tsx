/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { UnsupportedFeatureTooltip } from './unsupported_feature_tooltip';

const onClick = jest.fn();

const renderTooltip = () =>
  render(
    <UnsupportedFeatureTooltip reason="acme-logs can't do this.">
      <button className="acmeTab" onClick={onClick}>
        Transform
      </button>
    </UnsupportedFeatureTooltip>
  );

describe('UnsupportedFeatureTooltip', () => {
  beforeEach(() => onClick.mockClear());

  it('marks the control aria-disabled, keeps it focusable and ignores its clicks', () => {
    const { container } = renderTooltip();
    const control = screen.getByRole('button', { name: 'Transform' });

    expect(control).toHaveAttribute('aria-disabled', 'true');
    expect(control).not.toBeDisabled();
    expect(control).toHaveClass('acmeTab', 'exploreUnsupportedFeature');
    fireEvent.click(control);
    expect(onClick).not.toHaveBeenCalled();
    // No other element takes focus.
    expect(container.querySelectorAll('[tabindex]')).toHaveLength(0);
  });

  it('shows the reason on hover', async () => {
    renderTooltip();

    fireEvent.mouseOver(screen.getByRole('button', { name: 'Transform' }));
    await waitFor(() => expect(screen.getByText("acme-logs can't do this.")).toBeInTheDocument());
  });

  it('shows the reason on keyboard focus and describes the control with it', async () => {
    renderTooltip();
    const control = screen.getByRole('button', { name: 'Transform' });

    fireEvent.focus(control);
    await waitFor(() => expect(screen.getByText("acme-logs can't do this.")).toBeInTheDocument());
    // The control itself points at the tooltip (OUI keeps it hidden until positioned, so jsdom
    // can't compute the description).
    const describedBy = control.getAttribute('aria-describedby');
    expect(describedBy).toBeTruthy();
    expect(document.getElementById(describedBy as string)).toHaveTextContent(
      "acme-logs can't do this."
    );
  });
});
