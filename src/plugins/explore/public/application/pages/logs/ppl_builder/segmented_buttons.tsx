/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { EuiButtonGroup } from '@elastic/eui';

export interface SegmentedOption {
  id: string;
  label: string;
  /** `data-test-subj` of the visible button. */
  testId: string;
  disabled?: boolean;
}

interface SegmentedButtonsProps {
  /** Names the group for assistive technology. */
  legend: string;
  options: SegmentedOption[];
  /** The options that are on: one for a choice between them, any number when `multi`. */
  selected: readonly string[];
  onChange: (id: string) => void;
  /** Independent toggles, rather than a choice of one. */
  multi?: boolean;
  testId?: string;
}

// OUI mirrors an option's `id` onto its hidden input as `data-test-subj`, while ours lands on the
// visible button; the ids are prefixed so a test-id query resolves to one element.
const INPUT_PREFIX = 'seg-';

/**
 * A row of toggle buttons, as OUI's button group the way the Metrics page's Grid / Rows toggle uses
 * it: the compressed size and the default colour, whose selected button is neutral rather than a
 * primary fill, so the page's primary action stays the only one.
 */
export const SegmentedButtons: React.FC<SegmentedButtonsProps> = ({
  legend,
  options,
  selected,
  onChange,
  multi,
  testId,
}) => {
  // Unique per row (the Span kind row of two pages' rows both have an "All"), so the test id's is.
  const inputId = (option: SegmentedOption) => `${INPUT_PREFIX}${option.testId}`;
  const groupOptions = options.map((option) => ({
    id: inputId(option),
    label: option.label,
    isDisabled: option.disabled,
    'data-test-subj': option.testId,
  }));
  const optionOf = (id: string) => options.find((option) => inputId(option) === id)?.id ?? id;
  return multi ? (
    <EuiButtonGroup
      type="multi"
      legend={legend}
      buttonSize="compressed"
      options={groupOptions}
      idToSelectedMap={Object.fromEntries(
        options.map((option) => [inputId(option), selected.includes(option.id)])
      )}
      onChange={(id) => onChange(optionOf(id))}
      data-test-subj={testId}
    />
  ) : (
    <EuiButtonGroup
      legend={legend}
      buttonSize="compressed"
      options={groupOptions}
      idSelected={options.map(inputId).find((id) => optionOf(id) === selected[0]) ?? ''}
      onChange={(id) => onChange(optionOf(id))}
      data-test-subj={testId}
    />
  );
};
