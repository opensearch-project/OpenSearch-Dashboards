/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { QueryRunStopButton, QueryRunStopButtonProps } from './query_run_stop_button';

const SHOW_DELAY_MS = 50;
const MIN_DISPLAY_MS = 200;

const renderButton = (props: Partial<QueryRunStopButtonProps> = {}) => {
  const allProps: QueryRunStopButtonProps = {
    status: 'REFRESH',
    isRunning: false,
    onRun: jest.fn(),
    onStop: jest.fn(),
    ...props,
  };
  const utils = render(<QueryRunStopButton {...allProps} />);
  const rerender = (next: Partial<QueryRunStopButtonProps>) =>
    utils.rerender(<QueryRunStopButton {...allProps} {...next} />);
  return { ...utils, props: allProps, rerender };
};

const advance = (ms: number) =>
  act(() => {
    jest.advanceTimersByTime(ms);
  });

describe('QueryRunStopButton', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  describe('run state', () => {
    it('reads Refresh when there are no changes', () => {
      renderButton();
      const button = screen.getByTestId('exploreQueryExecutionButton');
      expect(button).toHaveTextContent('Refresh');
      expect(button).toHaveAttribute('aria-label', 'Submit query: Refresh');
      expect(button).toHaveClass('euiButton--primary', 'euiButton--fill', 'exploreRunControl__run');
      expect(button).toBeEnabled();
    });

    it('reads Run when there are unapplied changes', () => {
      renderButton({ status: 'UPDATE' });
      const button = screen.getByTestId('exploreQueryExecutionButton');
      expect(button).toHaveTextContent('Run');
      expect(button).toHaveAttribute('aria-label', 'Submit query: Run');
      expect(button).toHaveClass('euiButton--primary', 'euiButton--fill');
    });

    it('is disabled and hollow when the status is DISABLED', () => {
      renderButton({ status: 'DISABLED' });
      const button = screen.getByTestId('exploreQueryExecutionButton');
      expect(button).toBeDisabled();
      expect(button).not.toHaveClass('euiButton--fill');
    });

    it('runs the query on click', () => {
      const { props } = renderButton();
      fireEvent.click(screen.getByTestId('exploreQueryExecutionButton'));
      expect(props.onRun).toHaveBeenCalledTimes(1);
      expect(props.onStop).not.toHaveBeenCalled();
    });

    it('does not throw when clicked without a run handler', () => {
      renderButton({ onRun: undefined });
      expect(() =>
        fireEvent.click(screen.getByTestId('exploreQueryExecutionButton'))
      ).not.toThrow();
    });

    it('offers no Stop until a query has been running past the show delay', () => {
      renderButton({ isRunning: true });
      expect(screen.queryByTestId('exploreQueryStopButton')).not.toBeInTheDocument();
      expect(screen.getAllByRole('button')).toHaveLength(1);
    });

    it('does not read as running on first render', () => {
      renderButton({ isRunning: false });
      expect(screen.getByTestId('exploreQueryExecutionButton')).toHaveTextContent('Refresh');
      expect(screen.queryByTestId('exploreQueryStopButton')).not.toBeInTheDocument();
    });

    it('uses the test ids it is given, so each page keeps its own', () => {
      renderButton({
        runTestSubj: 'querySubmitButton',
        stopTestSubj: 'agentTracesQueryCancelButton',
        isRunning: true,
      });
      advance(SHOW_DELAY_MS);
      expect(screen.getByTestId('querySubmitButtonRunning')).toBeInTheDocument();
      expect(screen.getByTestId('agentTracesQueryCancelButton')).toBeInTheDocument();
    });
  });

  describe('running state', () => {
    it('keeps the run button, now a disabled spinner, and puts a small Stop beside it', () => {
      renderButton({ isRunning: true });
      advance(SHOW_DELAY_MS);

      // The run id leaves the page while it runs, as it did while Stop showed.
      expect(screen.queryByTestId('exploreQueryExecutionButton')).not.toBeInTheDocument();
      const run = screen.getByTestId('exploreQueryExecutionButtonRunning');
      expect(run).toHaveTextContent('Running');
      expect(run).toBeDisabled();
      expect(run.querySelector('.euiLoadingSpinner')).not.toBeNull();

      const stop = screen.getByTestId('exploreQueryStopButton');
      expect(stop).toHaveAttribute('aria-label', 'Stop query');
      expect(stop).toBeEnabled();
    });

    it('is as wide while running as it was before, in one container', () => {
      const { container, rerender } = renderButton();
      const before = container.querySelectorAll('.exploreRunControl');
      rerender({ isRunning: true });
      advance(SHOW_DELAY_MS);
      expect(container.querySelectorAll('.exploreRunControl')).toHaveLength(before.length);
      // Both live in the one control, whose width does not change.
      expect(screen.getByTestId('exploreQueryStopButton').closest('.exploreRunControl')).toBe(
        screen.getByTestId('exploreQueryExecutionButtonRunning').closest('.exploreRunControl')
      );
    });

    it('does not flash a spinner for a query that finishes within the show delay', () => {
      const { rerender } = renderButton({ isRunning: true });
      advance(SHOW_DELAY_MS - 10);
      rerender({ isRunning: false });
      advance(MIN_DISPLAY_MS);
      expect(screen.queryByTestId('exploreQueryStopButton')).not.toBeInTheDocument();
      expect(screen.getByTestId('exploreQueryExecutionButton')).toHaveTextContent('Refresh');
    });

    it('stops the query on click', () => {
      const { props } = renderButton({ isRunning: true });
      advance(SHOW_DELAY_MS);
      fireEvent.click(screen.getByTestId('exploreQueryStopButton'), { detail: 1 });
      expect(props.onStop).toHaveBeenCalledTimes(1);
      expect(props.onRun).not.toHaveBeenCalled();
    });

    it('stops the query when activated from the keyboard', () => {
      const { props } = renderButton({ isRunning: true });
      advance(SHOW_DELAY_MS);
      fireEvent.click(screen.getByTestId('exploreQueryStopButton'), { detail: 0 });
      expect(props.onStop).toHaveBeenCalledTimes(1);
    });

    it('ignores the second click of a double-click', () => {
      const { props } = renderButton({ isRunning: true });
      advance(SHOW_DELAY_MS);
      fireEvent.click(screen.getByTestId('exploreQueryStopButton'), { detail: 2 });
      expect(props.onStop).not.toHaveBeenCalled();
    });

    it('stays for the minimum display time after the query settles, without cancelling', () => {
      const { props, rerender } = renderButton({ isRunning: true });
      advance(SHOW_DELAY_MS);
      rerender({ isRunning: false });

      fireEvent.click(screen.getByTestId('exploreQueryStopButton'), { detail: 1 });
      expect(props.onStop).not.toHaveBeenCalled();

      advance(MIN_DISPLAY_MS);
      expect(screen.queryByTestId('exploreQueryStopButton')).not.toBeInTheDocument();
      expect(screen.getByTestId('exploreQueryExecutionButton')).toHaveTextContent('Refresh');
    });

    it('is not blocked by an invalid time range', () => {
      const { props } = renderButton({ isRunning: true, status: 'DISABLED' });
      advance(SHOW_DELAY_MS);
      const stop = screen.getByTestId('exploreQueryStopButton');
      expect(stop).toBeEnabled();
      fireEvent.click(stop, { detail: 1 });
      expect(props.onStop).toHaveBeenCalledTimes(1);
    });

    it('is not offered without a stop handler', () => {
      const { props } = renderButton({ isRunning: true, onStop: undefined });
      advance(SHOW_DELAY_MS);
      expect(screen.queryByTestId('exploreQueryStopButton')).not.toBeInTheDocument();
      fireEvent.click(screen.getByTestId('exploreQueryExecutionButton'));
      expect(props.onRun).toHaveBeenCalledTimes(1);
    });

    it('is offered from the start on a page that loads with a query under way', () => {
      renderButton({ isRunning: true, showStopInitially: true });
      expect(screen.getByTestId('exploreQueryStopButton')).toBeInTheDocument();
    });
  });

  it('keeps the same run button element across run and running, so keyboard focus survives', () => {
    const { rerender } = renderButton();
    const run = screen.getByTestId('exploreQueryExecutionButton');
    rerender({ isRunning: true });
    advance(SHOW_DELAY_MS);
    expect(screen.getByTestId('exploreQueryExecutionButtonRunning')).toBe(run);
    rerender({ isRunning: false });
    advance(MIN_DISPLAY_MS);
    expect(screen.getByTestId('exploreQueryExecutionButton')).toBe(run);
  });
});
