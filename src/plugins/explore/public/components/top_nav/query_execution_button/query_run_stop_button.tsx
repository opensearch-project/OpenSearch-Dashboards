/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import './query_run_stop_button.scss';

import React, { useCallback } from 'react';
import { EuiButton, EuiButtonIcon, EuiToolTip, useEuiI18n } from '@elastic/eui';
import { i18n } from '@osd/i18n';
import { useCancelButtonTiming } from '../../../../../data/public';
import { QueryExecutionButtonStatus } from '../../../application/utils/state_management/slices/query_editor/query_editor_slice';

export interface QueryRunStopButtonProps {
  status: QueryExecutionButtonStatus;
  isRunning: boolean;
  onRun?: (event: React.MouseEvent<HTMLButtonElement>) => void;
  onStop?: () => void;
  /** The test id of the run button. While a query runs the button's id is this plus "Running". */
  runTestSubj?: string;
  /** The test id of the stop button beside the run button while a query runs. */
  stopTestSubj?: string;
  /** Whether Stop is on screen before any query has run, as on a page that loads with one under way. */
  showStopInitially?: boolean;
}

/**
 * Runs the query, and stops it while it is running.
 *
 * It takes the same room whatever it is doing, so nothing around it moves: one Run button, and
 * while a query runs that button shrinks to a spinner and a small Stop sits beside it. The run
 * button is disabled while it runs, so a second click cannot start another run. Stop is only
 * offered when an `onStop` handler exists.
 */
export const QueryRunStopButton: React.FC<QueryRunStopButtonProps> = ({
  status,
  isRunning,
  onRun,
  onStop,
  runTestSubj = 'exploreQueryExecutionButton',
  stopTestSubj = 'exploreQueryStopButton',
  showStopInitially = false,
}) => {
  const showStop = useCancelButtonTiming(isRunning && Boolean(onStop), showStopInitially);

  const [refreshLabel, clickToApplyTooltip, cannotUpdateTooltip] = useEuiI18n(
    [
      'euiSuperUpdateButton.refreshButtonLabel',
      'euiSuperUpdateButton.clickToApplyTooltip',
      'euiSuperUpdateButton.cannotUpdateTooltip',
    ],
    ['Refresh', 'Click to apply', 'Cannot update']
  );
  const runLabel = i18n.translate('explore.topNav.queryExecutionButton.run', {
    defaultMessage: 'Run',
  });
  const runningLabel = i18n.translate('explore.topNav.queryExecutionButton.running', {
    defaultMessage: 'Running',
  });

  const isDisabled = !showStop && status === 'DISABLED';
  const needsUpdate = !showStop && status === 'UPDATE';
  // Run when there is something to run; Refresh when it is up to date and would only run again.
  const label = needsUpdate ? runLabel : refreshLabel;

  const handleStop = useCallback(
    (event: React.MouseEvent<HTMLButtonElement>) => {
      // Stop stays visible briefly after a query settles, and the second click of a double-click
      // on Run lands here too; neither may cancel, since cancelling discards the results.
      if (isRunning && event.detail <= 1) onStop?.();
    },
    [isRunning, onStop]
  );

  const tooltip = showStop
    ? undefined
    : isDisabled
      ? cannotUpdateTooltip
      : needsUpdate
        ? clickToApplyTooltip
        : undefined;

  return (
    <span className="exploreRunControl">
      <EuiToolTip content={tooltip} position="bottom" anchorClassName="exploreRunControl__anchor">
        <EuiButton
          size="s"
          className={
            showStop
              ? 'exploreRunControl__run exploreRunControl__run--running'
              : 'exploreRunControl__run'
          }
          textProps={{ className: 'exploreRunControl__text' }}
          iconType={showStop ? undefined : needsUpdate ? 'play' : 'refresh'}
          isLoading={showStop}
          fill={!isDisabled}
          isDisabled={isDisabled || showStop}
          onClick={onRun}
          // While a query runs the run id is not on the page, as it never was while Stop showed:
          // a test (or script) that clicks Run then waits for the run to finish instead of landing
          // on a disabled button and doing nothing.
          data-test-subj={showStop ? `${runTestSubj}Running` : runTestSubj}
          aria-label={i18n.translate('explore.topNav.queryExecutionButton.ariaLabel', {
            defaultMessage: 'Submit query: {buttonText}',
            values: { buttonText: showStop ? runningLabel : label },
          })}
        >
          {showStop ? (
            // Beside Stop there is room for the spinner, not for its word as well: the word stays
            // for assistive technology.
            <span className="euiScreenReaderOnly">{runningLabel}</span>
          ) : (
            label
          )}
        </EuiButton>
      </EuiToolTip>
      {showStop && (
        <EuiButtonIcon
          className="exploreRunControl__stop"
          iconType="cross"
          color="danger"
          display="base"
          size="s"
          onClick={handleStop}
          data-test-subj={stopTestSubj}
          aria-label={i18n.translate('explore.topNav.queryExecutionButton.stopAriaLabel', {
            defaultMessage: 'Stop query',
          })}
        />
      )}
    </span>
  );
};
