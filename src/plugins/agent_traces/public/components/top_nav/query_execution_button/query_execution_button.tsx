/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect } from 'react';
import { useDispatch } from 'react-redux';
import { useOpenSearchDashboards } from '../../../../../opensearch_dashboards_react/public';
import { useSelector } from '../../../application/legacy/discover/application/utils/state_management';
import { AgentTracesServices } from '../../../types';
import {
  setQueryExecutionButtonStatus,
  QueryExecutionButtonStatus,
} from '../../../application/utils/state_management/slices/query_editor/query_editor_slice';
import {
  selectDateRange,
  selectIsQueryEditorDirty,
  selectShouldShowCancelButton,
} from '../../../application/utils/state_management/selectors';
import { isTimeRangeInvalid } from '../utils/validate_time_range';
import { QueryRunStopButton } from '../../../../../explore/public';

const noop = () => {};

export interface QueryExecutionButtonProps {
  onClick?: (event: React.MouseEvent<HTMLButtonElement>) => void;
  showCancelButton?: boolean;
  onCancel?: () => void;
  isQueryRunning?: boolean;
}

/**
 * Query execution button that calculates and manages its own status in Redux.
 * Shows different text based on button status:
 * - "Update" when status is 'UPDATE' (there are changes)
 * - "Refresh" when status is 'REFRESH' (no changes, just re-run)
 * - Disabled when status is 'DISABLED' (validation errors)
 */
export const QueryExecutionButton: React.FC<QueryExecutionButtonProps> = ({
  onClick,
  onCancel,
}) => {
  const { services } = useOpenSearchDashboards<AgentTracesServices>();
  const dispatch = useDispatch();
  const dateRange = useSelector(selectDateRange);
  const timefilter = services?.data?.query?.timefilter?.timefilter;
  const isQueryEditorDirty = useSelector(selectIsQueryEditorDirty);

  // Get Redux state for cancel button logic
  const reduxShouldShowCancelButton = useSelector(selectShouldShowCancelButton);

  const determineButtonStatus = useCallback((): QueryExecutionButtonStatus => {
    if (dateRange && isTimeRangeInvalid(dateRange)) {
      return 'DISABLED';
    }

    const currentTimeRange = timefilter ? timefilter.getTime() : { from: 'now-15m', to: 'now' };
    const isDateRangeUpdated =
      dateRange &&
      (dateRange.from !== currentTimeRange.from || dateRange.to !== currentTimeRange.to);

    const hasChanges = isQueryEditorDirty || Boolean(isDateRangeUpdated);

    return hasChanges ? 'UPDATE' : 'REFRESH';
  }, [dateRange, isQueryEditorDirty, timefilter]);

  const status = determineButtonStatus();

  useEffect(() => {
    dispatch(setQueryExecutionButtonStatus(status));
  }, [dispatch, status]);

  return (
    <QueryRunStopButton
      status={status}
      isRunning={reduxShouldShowCancelButton}
      onRun={onClick}
      onStop={onCancel ?? noop}
      runTestSubj="querySubmitButton"
      stopTestSubj="agentTracesQueryCancelButton"
      // The page can load with a query already running, and its Stop is offered from the start.
      showStopInitially
    />
  );
};
