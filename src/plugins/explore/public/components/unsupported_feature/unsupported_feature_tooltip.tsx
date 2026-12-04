/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import './unsupported_feature_tooltip.scss';

import React, { cloneElement, MouseEvent } from 'react';
import classNames from 'classnames';
import { EuiToolTip } from '@elastic/eui';

export interface UnsupportedFeatureTooltipProps {
  /** Why the dataset doesn't support the feature. */
  reason: string;
  /**
   * The feature's control, a single element that takes focus, such as a tab. Don't disable it
   * natively (`disabled`): it gets `aria-disabled`, and clicks on it do nothing.
   */
  children: React.ReactElement;
}

const ignoreClick = (event: MouseEvent) => event.preventDefault();

/**
 * A control for a feature the dataset doesn't support (see `DatasetService.getFeatureSupport`). The
 * control stays focusable and is marked `aria-disabled`, its clicks do nothing, and the reason is
 * its tooltip, shown on hover and on keyboard focus and described to screen readers. Use it where
 * the control must stay in the tab order, such as a tab in a tab list. A section that OUI can
 * disable, such as an accordion, can instead show the reason in an `EuiIconTip` beside it.
 */
export const UnsupportedFeatureTooltip = ({ reason, children }: UnsupportedFeatureTooltipProps) => (
  <EuiToolTip content={reason}>
    {cloneElement(children, {
      'aria-disabled': true,
      className: classNames(children.props.className, 'exploreUnsupportedFeature'),
      onClick: ignoreClick,
    })}
  </EuiToolTip>
);
