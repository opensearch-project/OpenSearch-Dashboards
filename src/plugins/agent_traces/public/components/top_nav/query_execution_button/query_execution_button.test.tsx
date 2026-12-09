/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { render, screen } from '@testing-library/react';
import { Provider } from 'react-redux';
import { configureStore } from '@reduxjs/toolkit';
import { OpenSearchDashboardsContextProvider } from '../../../../../opensearch_dashboards_react/public';
import { QueryExecutionButton } from './query_execution_button';
import { QueryExecutionStatus } from '../../../application/utils/state_management/types';
import { rootReducer } from '../../../application/utils/state_management/store';
import { isTimeRangeInvalid } from '../utils/validate_time_range';
import { useCancelButtonTiming } from '../../../../../data/public/ui/hooks/use_cancel_button_timing';

// Mock the validation function
jest.mock('../utils/validate_time_range', () => ({
  isTimeRangeInvalid: jest.fn(() => false),
}));

// Mock the cancel button timing hook
jest.mock('../../../../../data/public/ui/hooks/use_cancel_button_timing', () => ({
  useCancelButtonTiming: jest.fn((shouldShow: boolean) => shouldShow),
}));

const mockIsTimeRangeInvalid = isTimeRangeInvalid as jest.MockedFunction<typeof isTimeRangeInvalid>;
const mockUseCancelButtonTiming = useCancelButtonTiming as jest.MockedFunction<
  typeof useCancelButtonTiming
>;

describe('QueryExecutionButton', () => {
  const mockTimefilter = {
    getTime: jest.fn(() => ({ from: 'now-15m', to: 'now' })),
    getTimeUpdate$: jest.fn(() => ({
      subscribe: jest.fn(() => ({
        unsubscribe: jest.fn(),
      })),
    })),
  };

  const mockServices = {
    data: {
      query: {
        timefilter: {
          timefilter: mockTimefilter,
        },
        queryString: {
          getQuery: jest.fn(() => ({ query: '', language: 'kuery' })),
        },
      },
    },
  } as any;

  // Create a mock store with the required state structure
  const createMockStore = (initialQueryEditorState = {}) => {
    return configureStore({
      reducer: rootReducer,
      preloadedState: {
        query: {
          query: '',
          language: 'kuery',
          dataset: undefined,
        },
        ui: {
          activeTabId: '',
          showHistogram: true,
        },
        results: {},
        tab: {
          logs: {},
          patterns: {
            patternsField: undefined,
            usingRegexPatterns: false,
          },
        },
        legacy: {
          columns: ['_source'],
          sort: [],
          isDirty: false,
          savedQuery: undefined,
          lineCount: undefined,
          interval: 'auto',
          savedSearch: undefined,
        },
        // @ts-expect-error TS2741 TODO(ts-error): fixme
        queryEditor: {
          queryStatusMap: {},
          overallQueryStatus: {
            status: QueryExecutionStatus.UNINITIALIZED,
            elapsedMs: undefined,
            startTime: undefined,
          },
          promptModeIsAvailable: false,
          promptToQueryIsLoading: false,
          summaryAgentIsAvailable: false,
          editorMode: 'query' as any,
          lastExecutedTranslatedQuery: '',
          lastExecutedPrompt: '',
          queryExecutionButtonStatus: 'REFRESH' as const,
          dateRange: undefined,
          isQueryEditorDirty: false,
          hasUserInitiatedQuery: false,
          ...initialQueryEditorState,
        },
      },
    });
  };

  const renderWithProvider = (component: React.ReactElement, storeOptions = {}) => {
    const store = createMockStore(storeOptions);
    return render(
      <OpenSearchDashboardsContextProvider services={mockServices}>
        <Provider store={store}>{component}</Provider>
      </OpenSearchDashboardsContextProvider>
    );
  };

  beforeEach(() => {
    jest.clearAllMocks();
    // Reset the mock validation function
    mockIsTimeRangeInvalid.mockReturnValue(false);
    // Reset the mock hook to default behavior (immediate return)
    mockUseCancelButtonTiming.mockImplementation((shouldShow: boolean) => shouldShow);
  });

  it('renders with correct props', () => {
    renderWithProvider(<QueryExecutionButton />);

    expect(screen.getByTestId('querySubmitButton')).toBeInTheDocument();
  });

  it('shows "Run" text when query has changed', () => {
    renderWithProvider(<QueryExecutionButton />, {
      isQueryEditorDirty: true,
    });

    // Status is calculated directly during render
    expect(screen.getByText('Run')).toBeInTheDocument();
  });

  it('shows "Refresh" text when query has not changed', () => {
    renderWithProvider(<QueryExecutionButton />);

    // Status is calculated directly during render
    expect(screen.getByText('Refresh')).toBeInTheDocument();
  });

  it('shows "Run" when date range has changed', () => {
    renderWithProvider(<QueryExecutionButton />, {
      dateRange: { from: 'now-30m', to: 'now' },
    });

    // Status is calculated directly during render
    expect(screen.getByText('Run')).toBeInTheDocument();
  });

  it('shows disabled button when date range is invalid', () => {
    // Mock invalid date range
    mockIsTimeRangeInvalid.mockReturnValue(true);

    renderWithProvider(<QueryExecutionButton />, {
      dateRange: { from: 'invalid', to: 'invalid' },
    });

    const button = screen.getByTestId('querySubmitButton');
    expect(button).toBeDisabled();
    // When disabled, button shows "Refresh" text (the default state)
    expect(screen.getByText('Refresh')).toBeInTheDocument();
  });

  it('shows disabled "Refresh" button when no changes and date range is invalid', () => {
    // Mock invalid date range
    mockIsTimeRangeInvalid.mockReturnValue(true);

    renderWithProvider(<QueryExecutionButton />, {
      dateRange: { from: 'invalid', to: 'invalid' },
    });

    const button = screen.getByTestId('querySubmitButton');
    expect(button).toBeDisabled();
    // Should show "Refresh" text even when disabled
    expect(screen.getByText('Refresh')).toBeInTheDocument();
  });

  it('handles click events', () => {
    const mockOnClick = jest.fn();

    renderWithProvider(<QueryExecutionButton onClick={mockOnClick} />);

    const button = screen.getByTestId('querySubmitButton');
    button.click();

    expect(mockOnClick).toHaveBeenCalled();
  });

  it('dispatches button status to Redux during render', () => {
    const store = createMockStore();
    const dispatchSpy = jest.spyOn(store, 'dispatch');

    render(
      <OpenSearchDashboardsContextProvider services={mockServices}>
        <Provider store={store}>
          <QueryExecutionButton />
        </Provider>
      </OpenSearchDashboardsContextProvider>
    );

    // Dispatch happens synchronously during render
    expect(dispatchSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'queryEditor/setQueryExecutionButtonStatus',
        payload: 'REFRESH',
      })
    );
  });

  it('updates button status when editorText changes', () => {
    const store = createMockStore({
      isQueryEditorDirty: true,
    });
    const dispatchSpy = jest.spyOn(store, 'dispatch');

    render(
      <OpenSearchDashboardsContextProvider services={mockServices}>
        <Provider store={store}>
          <QueryExecutionButton />
        </Provider>
      </OpenSearchDashboardsContextProvider>
    );

    // Dispatch happens synchronously during render with UPDATE status when isQueryEditorDirty is true
    expect(dispatchSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'queryEditor/setQueryExecutionButtonStatus',
        payload: 'UPDATE',
      })
    );
  });

  it('shows correct needsUpdate state for the run button', () => {
    renderWithProvider(<QueryExecutionButton />, {
      isQueryEditorDirty: true,
    });

    const button = screen.getByTestId('querySubmitButton');
    // Verify the button shows "Run" text when needsUpdate is true
    expect(screen.getByText('Run')).toBeInTheDocument();
    // Always primary: the state shows in the label, not the colour.
    expect(button).toHaveClass('euiButton--primary');
    expect(button).toHaveClass('euiButton--fill');
  });

  it('shows a filled primary button in Refresh state', () => {
    renderWithProvider(<QueryExecutionButton />);

    const button = screen.getByTestId('querySubmitButton');
    expect(screen.getByText('Refresh')).toBeInTheDocument();
    expect(button).toHaveClass('euiButton--primary');
    expect(button).toHaveClass('euiButton--fill');
  });

  it('shows an unfilled button when the date range is invalid', () => {
    // Filled + disabled renders a solid grey block that reads as enabled, so the disabled
    // state stays hollow.
    mockIsTimeRangeInvalid.mockReturnValue(true);

    renderWithProvider(<QueryExecutionButton />, {
      dateRange: { from: 'invalid', to: 'invalid' },
    });

    const button = screen.getByTestId('querySubmitButton');
    expect(button).toBeDisabled();
    expect(button).not.toHaveClass('euiButton--fill');
  });

  describe('Cancel Button Functionality', () => {
    it('does not render cancel button when not loading and no user initiated query', () => {
      renderWithProvider(<QueryExecutionButton />, {
        overallQueryStatus: {
          status: QueryExecutionStatus.READY,
          elapsedMs: 100,
          startTime: Date.now() - 100,
        },
        hasUserInitiatedQuery: false,
      });

      expect(screen.queryByTestId('agentTracesQueryCancelButton')).not.toBeInTheDocument();
    });

    it('does not render cancel button when loading but no user initiated query', () => {
      renderWithProvider(<QueryExecutionButton />, {
        overallQueryStatus: {
          status: QueryExecutionStatus.LOADING,
          elapsedMs: undefined,
          startTime: Date.now(),
        },
        hasUserInitiatedQuery: false,
      });

      expect(screen.queryByTestId('agentTracesQueryCancelButton')).not.toBeInTheDocument();
    });

    it('renders cancel button when loading and user initiated query', () => {
      renderWithProvider(<QueryExecutionButton />, {
        overallQueryStatus: {
          status: QueryExecutionStatus.LOADING,
          elapsedMs: undefined,
          startTime: Date.now(),
        },
        hasUserInitiatedQuery: true,
      });

      expect(screen.getByTestId('agentTracesQueryCancelButton')).toBeInTheDocument();
    });

    it('calls onCancel when cancel button is clicked', () => {
      const mockOnCancel = jest.fn();

      renderWithProvider(<QueryExecutionButton onCancel={mockOnCancel} />, {
        overallQueryStatus: {
          status: QueryExecutionStatus.LOADING,
          elapsedMs: undefined,
          startTime: Date.now(),
        },
        hasUserInitiatedQuery: true,
      });

      const cancelButton = screen.getByTestId('agentTracesQueryCancelButton');
      cancelButton.click();

      expect(mockOnCancel).toHaveBeenCalledTimes(1);
    });

    it('does not throw error when cancel button is clicked without onCancel handler', () => {
      renderWithProvider(<QueryExecutionButton />, {
        overallQueryStatus: {
          status: QueryExecutionStatus.LOADING,
          elapsedMs: undefined,
          startTime: Date.now(),
        },
        hasUserInitiatedQuery: true,
      });

      const cancelButton = screen.getByTestId('agentTracesQueryCancelButton');

      expect(() => {
        cancelButton.click();
      }).not.toThrow();
    });

    it('renders both execution and cancel buttons when query is loading and user initiated', () => {
      renderWithProvider(<QueryExecutionButton />, {
        overallQueryStatus: {
          status: QueryExecutionStatus.LOADING,
          elapsedMs: undefined,
          startTime: Date.now(),
        },
        hasUserInitiatedQuery: true,
      });

      // Both buttons should be present (the run button under its running id)
      expect(screen.getByTestId('querySubmitButtonRunning')).toBeInTheDocument();
      expect(screen.getByTestId('agentTracesQueryCancelButton')).toBeInTheDocument();

      // Both live in the one control, so the bar around it does not move.
      expect(screen.getByTestId('agentTracesQueryCancelButton').closest('.exploreRunControl')).toBe(
        screen.getByTestId('querySubmitButtonRunning').closest('.exploreRunControl')
      );
    });

    it('renders only execution button when query is not loading', () => {
      renderWithProvider(<QueryExecutionButton />, {
        overallQueryStatus: {
          status: QueryExecutionStatus.READY,
          elapsedMs: 100,
          startTime: Date.now() - 100,
        },
        hasUserInitiatedQuery: true,
      });

      expect(screen.getByTestId('querySubmitButton')).toBeInTheDocument();
      expect(screen.queryByTestId('agentTracesQueryCancelButton')).not.toBeInTheDocument();
    });

    it('cancel button has correct accessibility attributes', () => {
      renderWithProvider(<QueryExecutionButton />, {
        overallQueryStatus: {
          status: QueryExecutionStatus.LOADING,
          elapsedMs: undefined,
          startTime: Date.now(),
        },
        hasUserInitiatedQuery: true,
      });

      const cancelButton = screen.getByTestId('agentTracesQueryCancelButton');

      expect(cancelButton.tagName).toBe('BUTTON');
      expect(cancelButton).toHaveAttribute('type', 'button');
      expect(cancelButton).toHaveAttribute('aria-label', 'Stop query');
    });

    it('cancel button has correct styling classes', () => {
      renderWithProvider(<QueryExecutionButton />, {
        overallQueryStatus: {
          status: QueryExecutionStatus.LOADING,
          elapsedMs: undefined,
          startTime: Date.now(),
        },
        hasUserInitiatedQuery: true,
      });

      const cancelButton = screen.getByTestId('agentTracesQueryCancelButton');

      expect(cancelButton).toHaveClass('euiButtonIcon');
      expect(cancelButton).toHaveClass('exploreRunControl__stop');
    });

    it('does not run again while a query runs: the run button is a disabled spinner', () => {
      const mockOnClick = jest.fn();

      renderWithProvider(<QueryExecutionButton onClick={mockOnClick} />, {
        overallQueryStatus: {
          status: QueryExecutionStatus.LOADING,
          elapsedMs: undefined,
          startTime: Date.now(),
        },
        hasUserInitiatedQuery: true,
      });

      const executionButton = screen.getByTestId('querySubmitButtonRunning');
      expect(executionButton).toBeDisabled();
      executionButton.click();

      expect(mockOnClick).not.toHaveBeenCalled();
    });

    it('uses the cancel button timing hook correctly', () => {
      // Mock the hook to return false initially (not loading)
      mockUseCancelButtonTiming.mockReturnValue(false);

      renderWithProvider(<QueryExecutionButton />, {
        overallQueryStatus: {
          status: QueryExecutionStatus.READY,
          elapsedMs: 100,
          startTime: Date.now() - 100,
        },
        hasUserInitiatedQuery: true,
      });

      // Should not show cancel button when hook returns false
      expect(screen.queryByTestId('agentTracesQueryCancelButton')).not.toBeInTheDocument();

      // Now mock the hook to return true (loading state)
      mockUseCancelButtonTiming.mockReturnValue(true);

      renderWithProvider(<QueryExecutionButton />, {
        overallQueryStatus: {
          status: QueryExecutionStatus.LOADING,
          elapsedMs: undefined,
          startTime: Date.now(),
        },
        hasUserInitiatedQuery: true,
      });

      // Should show cancel button when hook returns true
      expect(screen.getByTestId('agentTracesQueryCancelButton')).toBeInTheDocument();

      // Verify the hook was called with the correct shouldShow value
      expect(mockUseCancelButtonTiming).toHaveBeenCalledWith(true, true);
    });
  });
});
