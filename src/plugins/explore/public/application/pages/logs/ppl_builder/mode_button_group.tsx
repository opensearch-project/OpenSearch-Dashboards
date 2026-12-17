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
  /**
   * Offers a third choice, Prompt (ask in natural language), where the AI is available. While it
   * is the editor's mode it is the one selected, and Code or Builder go back to the query.
   */
  prompt?: { selected: boolean; onSelect: () => void };
  /** The page has no visual builder, so the choice is Code or Prompt. */
  hideBuilder?: boolean;
}

const CODE_ID = 'code';
const BUILDER_ID = 'builder';
const PROMPT_ID = 'prompt';

export const ModeButtonGroup: React.FC<ModeButtonGroupProps> = ({
  mode,
  onChange,
  builderDisabled,
  tooltip,
  prompt,
  hideBuilder,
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
        ...(hideBuilder
          ? []
          : [
              {
                id: BUILDER_ID,
                label: i18n.translate('explore.pplBuilder.builderMode', {
                  defaultMessage: 'Builder',
                }),
                testId: 'pplBuilderModeToggle-builder',
                disabled: builderDisabled,
              },
            ]),
        ...(prompt
          ? [
              {
                id: PROMPT_ID,
                label: i18n.translate('explore.pplBuilder.promptMode', {
                  defaultMessage: 'Prompt',
                }),
                testId: 'pplBuilderModeToggle-prompt',
              },
            ]
          : []),
      ]}
      selected={[prompt?.selected ? PROMPT_ID : mode === 'builder' ? BUILDER_ID : CODE_ID]}
      onChange={(id) => {
        if (id === PROMPT_ID) prompt?.onSelect();
        else onChange(id === BUILDER_ID ? 'builder' : 'code');
      }}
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
