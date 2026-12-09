/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { i18n } from '@osd/i18n';
import { EuiToolTip } from '@elastic/eui';
import { SegmentedButtons } from './segmented_buttons';
import { LogsBuilderMode } from '../logs_query_panel_mode';

interface ModeButtonGroupProps {
  mode: LogsBuilderMode;
  onChange: (mode: LogsBuilderMode) => void;
  builderDisabled?: boolean;
  tooltip?: string;
}

const CODE_ID = 'code';
const BUILDER_ID = 'builder';

export const ModeButtonGroup: React.FC<ModeButtonGroupProps> = ({
  mode,
  onChange,
  builderDisabled,
  tooltip,
}) => {
  const group = (
    <SegmentedButtons
      legend={i18n.translate('explore.pplBuilder.modeToggleLegend', {
        defaultMessage: 'Query editor mode',
      })}
      options={[
        {
          id: CODE_ID,
          label: i18n.translate('explore.pplBuilder.codeMode', { defaultMessage: 'Code' }),
          testId: 'pplBuilderModeToggle-code',
        },
        {
          id: BUILDER_ID,
          label: i18n.translate('explore.pplBuilder.builderMode', { defaultMessage: 'Builder' }),
          testId: 'pplBuilderModeToggle-builder',
          disabled: builderDisabled,
        },
      ]}
      selected={[mode === 'builder' ? BUILDER_ID : CODE_ID]}
      onChange={(id) => onChange(id === BUILDER_ID ? 'builder' : 'code')}
      testId="pplBuilderModeToggle"
    />
  );

  if (builderDisabled && tooltip) {
    return (
      <EuiToolTip content={tooltip} position="top">
        {group}
      </EuiToolTip>
    );
  }

  return group;
};
