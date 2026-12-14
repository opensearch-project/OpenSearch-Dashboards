/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import {
  PartialResultBadge,
  PartialResultIcon,
  QueryWarningsCallout,
  distinctWarnings,
  hasMoreDetail,
  hasPartialResult,
  resetDismissedQueryWarnings,
  shardCountsOf,
  summaryOf,
} from './query_warnings_callout';

const shardFailure = {
  type: 'PARTIAL_RESULT',
  message: 'Results are partial: 1 of 4 shards failed.',
  detail:
    '_shards: total 4, successful 3, skipped 0, failed 1; failures: [[logs-a][2] QueryShardException: failed to create query]',
};

const unavailableShard = {
  type: 'PARTIAL_RESULT',
  message: 'Results are partial: 1 of 2 shards did not return data.',
  detail: '_shards: total 2, successful 1, skipped 0, failed 0',
};

const skippedCluster = {
  type: 'PARTIAL_RESULT',
  message: 'Results are partial: 1 of 2 clusters was skipped.',
  detail:
    '_shards: total 1, successful 1, skipped 0, failed 0; _clusters: total 2, successful 1, skipped 1',
};

describe('dismissal scopes', () => {
  beforeEach(() => {
    resetDismissedQueryWarnings();
    resetDismissedQueryWarnings('flyout');
  });

  it('keeps a line closed in one scope open in another', () => {
    const results = render(<QueryWarningsCallout warnings={[shardFailure]} />);
    fireEvent.click(screen.getByTestId('queryWarningsDismiss'));
    results.unmount();

    // A flyout running its own query shows the same warning in its own scope.
    render(<QueryWarningsCallout warnings={[shardFailure]} dismissScope="flyout" />);
    expect(screen.getByTestId('queryWarningsCallout')).toBeInTheDocument();
  });

  it('brings back a line only when its own scope is reset', () => {
    const first = render(<QueryWarningsCallout warnings={[shardFailure]} dismissScope="flyout" />);
    fireEvent.click(screen.getByTestId('queryWarningsDismiss'));
    first.unmount();

    resetDismissedQueryWarnings(); // the main page's run: not this scope
    const second = render(<QueryWarningsCallout warnings={[shardFailure]} dismissScope="flyout" />);
    expect(screen.queryByTestId('queryWarningsCallout')).not.toBeInTheDocument();
    second.unmount();

    resetDismissedQueryWarnings('flyout');
    render(<QueryWarningsCallout warnings={[shardFailure]} dismissScope="flyout" />);
    expect(screen.getByTestId('queryWarningsCallout')).toBeInTheDocument();
  });
});

describe('error details label', () => {
  beforeEach(() => resetDismissedQueryWarnings());

  it('calls the link "raw detail" when the detail is only the shard counts', () => {
    render(<QueryWarningsCallout warnings={[unavailableShard]} />);
    fireEvent.click(screen.getByTestId('queryWarningsToggle'));
    expect(screen.getByText('Show raw detail')).toBeInTheDocument();
    expect(screen.queryByText('Show error details')).not.toBeInTheDocument();
  });

  it('calls it "error details" when a shard failed with an exception', () => {
    render(<QueryWarningsCallout warnings={[shardFailure]} />);
    fireEvent.click(screen.getByTestId('queryWarningsToggle'));
    expect(screen.getByText('Show error details')).toBeInTheDocument();
  });
});

describe('hasMoreDetail', () => {
  it('is true only when the detail says more than the shard counts', () => {
    expect(hasMoreDetail(unavailableShard.detail)).toBe(false);
    expect(hasMoreDetail(shardFailure.detail)).toBe(true);
    expect(hasMoreDetail(skippedCluster.detail)).toBe(true);
    expect(hasMoreDetail('clusters total 2, skipped 1')).toBe(true);
    expect(hasMoreDetail(undefined)).toBe(false);
  });
});

describe('distinctWarnings', () => {
  it('keeps the first of the warnings that differ only in their shard counts', () => {
    const first = {
      type: 'PARTIAL_RESULT',
      message: 'Results are partial: 2 of 11 shards did not return data.',
      detail: '_shards: total 11, successful 9, skipped 8, failed 0',
    };
    const later = { ...first, detail: '_shards: total 11, successful 9, skipped 0, failed 0' };
    expect(distinctWarnings([first, later])).toEqual([first]);
    expect(distinctWarnings([later, first])).toEqual([later]);
  });
});

describe('QueryWarningsCallout', () => {
  beforeEach(() => resetDismissedQueryWarnings());

  it('renders nothing when there are no warnings', () => {
    const { container } = render(<QueryWarningsCallout warnings={[]} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('shows one line with the cause and keeps the details in a popover', () => {
    render(<QueryWarningsCallout warnings={[shardFailure]} />);

    expect(screen.getByText('Partial results')).toBeInTheDocument();
    // The title already says "Partial results", so the backend's lead-in is dropped.
    expect(screen.getByText('1 of 4 shards failed.')).toBeInTheDocument();
    expect(screen.queryByTestId('queryWarningsDetails')).not.toBeInTheDocument();

    fireEvent.click(screen.getByTestId('queryWarningsToggle'));
    expect(screen.getByTestId('queryWarningsDetails')).toBeInTheDocument();
    expect(
      screen.getByText('1 of 4 shards failed. Counts and aggregate values may be incomplete.')
    ).toBeInTheDocument();
    expect(screen.getByText('4 total, 3 successful, 1 failed')).toBeInTheDocument();

    // The raw exception sits behind "Show error details".
    expect(screen.queryByTestId('queryWarningsErrors')).not.toBeInTheDocument();
    fireEvent.click(screen.getByText('Show error details'));
    expect(screen.getByTestId('queryWarningsErrors')).toHaveTextContent(
      'QueryShardException: failed to create query'
    );
    fireEvent.click(screen.getByText('Hide error details'));
    expect(screen.queryByTestId('queryWarningsErrors')).not.toBeInTheDocument();
  });

  it('offers the raw detail, labelled as such, when it holds only the shard counts', () => {
    render(<QueryWarningsCallout warnings={[unavailableShard]} />);
    fireEvent.click(screen.getByTestId('queryWarningsToggle'));
    expect(screen.getByText('2 total, 1 successful, 0 failed, 1 missing')).toBeInTheDocument();
    expect(screen.queryByTestId('queryWarningsErrors')).not.toBeInTheDocument();
    fireEvent.click(screen.getByTestId('queryWarningsErrorsToggle'));
    expect(screen.getByTestId('queryWarningsErrors')).toHaveTextContent(
      '_shards: total 2, successful 1'
    );
  });

  it('can be dismissed', () => {
    render(<QueryWarningsCallout warnings={[shardFailure]} />);
    fireEvent.click(screen.getByTestId('queryWarningsDismiss'));
    expect(screen.queryByTestId('queryWarningsCallout')).not.toBeInTheDocument();
  });

  it('comes back for a new result after being dismissed', () => {
    const { rerender } = render(<QueryWarningsCallout warnings={[shardFailure]} />);
    fireEvent.click(screen.getByTestId('queryWarningsDismiss'));
    rerender(<QueryWarningsCallout warnings={[unavailableShard]} />);
    expect(screen.getByTestId('queryWarningsCallout')).toBeInTheDocument();
  });

  it('stays dismissed in another callout, as when switching tabs, until the next run', () => {
    const first = render(<QueryWarningsCallout warnings={[shardFailure]} />);
    fireEvent.click(screen.getByTestId('queryWarningsDismiss'));
    first.unmount();

    // The other tab mounts its own callout for the same warning.
    const second = render(<QueryWarningsCallout warnings={[{ ...shardFailure }]} />);
    expect(screen.queryByTestId('queryWarningsCallout')).not.toBeInTheDocument();
    second.unmount();

    // A new run brings it back, even with identical text.
    resetDismissedQueryWarnings();
    render(<QueryWarningsCallout warnings={[{ ...shardFailure }]} />);
    expect(screen.getByTestId('queryWarningsCallout')).toBeInTheDocument();
  });

  describe('when a streamed result re-delivers the same warning in a new array', () => {
    const sameWarning = () => ({ ...shardFailure });

    it('stays dismissed', () => {
      const { rerender } = render(<QueryWarningsCallout warnings={[sameWarning()]} />);
      fireEvent.click(screen.getByTestId('queryWarningsDismiss'));
      rerender(<QueryWarningsCallout warnings={[sameWarning()]} />);
      expect(screen.queryByTestId('queryWarningsCallout')).not.toBeInTheDocument();
    });

    it('keeps Details open', () => {
      jest.useFakeTimers();
      try {
        const { rerender } = render(<QueryWarningsCallout warnings={[sameWarning()]} />);
        fireEvent.click(screen.getByTestId('queryWarningsToggle'));
        act(() => jest.runAllTimers());
        rerender(<QueryWarningsCallout warnings={[sameWarning()]} />);
        act(() => jest.runAllTimers());
        expect(screen.getByTestId('queryWarningsDetails')).toBeInTheDocument();
      } finally {
        jest.useRealTimers();
      }
    });
  });

  it('titles an unrecognised warning type generically and keeps its message whole', () => {
    render(
      <QueryWarningsCallout
        warnings={[{ type: 'SOMETHING_ELSE', message: 'Results are partial: notice.' }]}
      />
    );
    expect(screen.getByText('Warning')).toBeInTheDocument();
    expect(screen.getByText(/Results are partial: notice\./)).toBeInTheDocument();
  });

  it('shows the title once per type, with each summary after it', () => {
    render(
      <QueryWarningsCallout
        warnings={[
          shardFailure,
          { type: 'PARTIAL_RESULT', message: 'Results are partial: 1 of 2 clusters was skipped.' },
        ]}
      />
    );
    expect(screen.getAllByText('Partial results')).toHaveLength(1);
    expect(screen.getByText('1 of 4 shards failed.')).toBeInTheDocument();
    expect(screen.getByText('1 of 2 clusters was skipped.')).toBeInTheDocument();
  });

  it('shows the skipped clusters behind complete-looking shard counts', () => {
    render(<QueryWarningsCallout warnings={[skippedCluster]} />);
    fireEvent.click(screen.getByTestId('queryWarningsToggle'));
    expect(screen.getByText('1 total, 1 successful, 0 failed')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('queryWarningsErrorsToggle'));
    expect(screen.getByTestId('queryWarningsErrors')).toHaveTextContent(
      '_clusters: total 2, successful 1, skipped 1'
    );
  });

  it('lists a shortfall once when only the skipped shard counts differ', () => {
    const a = {
      type: 'PARTIAL_RESULT',
      message: 'Results are partial: 2 of 11 shards did not return data.',
      detail: '_shards: total 11, successful 9, skipped 8, failed 0',
    };
    const b = { ...a, detail: '_shards: total 11, successful 9, skipped 0, failed 0' };
    render(<QueryWarningsCallout warnings={[a, b]} />);
    fireEvent.click(screen.getByTestId('queryWarningsToggle'));
    expect(screen.getAllByTestId('queryWarningsShards')).toHaveLength(1);
  });

  it('renders a single line and collapses duplicate warnings', () => {
    render(<QueryWarningsCallout warnings={[shardFailure, { ...shardFailure }]} />);
    expect(screen.getAllByTestId('queryWarningsCallout')).toHaveLength(1);
    expect(screen.getAllByText('1 of 4 shards failed.')).toHaveLength(1);
  });
});

describe('PartialResultBadge', () => {
  it('carries the class the caller passes in', () => {
    render(<PartialResultBadge warnings={[shardFailure]} className="callerClass" />);
    expect(screen.getByTestId('explorePartialResultBadge')).toHaveClass('callerClass');
  });

  it('renders nothing for a complete result', () => {
    const { container } = render(<PartialResultBadge warnings={[]} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('opens the details under the badge', () => {
    render(<PartialResultBadge warnings={[shardFailure]} />);
    expect(screen.getByText('Partial')).toBeInTheDocument();
    fireEvent.click(screen.getByText('Partial'));
    expect(screen.getByTestId('queryWarningsDetails')).toBeInTheDocument();
    expect(screen.getByText('4 total, 3 successful, 1 failed')).toBeInTheDocument();
  });
});

describe('PartialResultBadge next to the warning line', () => {
  it('opens its own details without touching the line', () => {
    render(
      <>
        <PartialResultBadge warnings={[shardFailure]} />
        <QueryWarningsCallout warnings={[shardFailure]} />
      </>
    );
    fireEvent.click(screen.getByText('Partial'));
    expect(screen.getByTestId('queryWarningsDetails')).toBeInTheDocument();
    expect(screen.getByTestId('queryWarningsToggle')).toHaveAttribute('aria-expanded', 'false');
  });

  it('still opens the details after the line is dismissed', () => {
    render(
      <>
        <PartialResultBadge warnings={[shardFailure]} />
        <QueryWarningsCallout warnings={[shardFailure]} />
      </>
    );
    fireEvent.click(screen.getByTestId('queryWarningsDismiss'));
    fireEvent.click(screen.getByText('Partial'));
    expect(screen.getByTestId('queryWarningsDetails')).toBeInTheDocument();
    expect(screen.queryByTestId('queryWarningsCallout')).not.toBeInTheDocument();
  });
});

describe('PartialResultIcon', () => {
  it('renders only for a partial result', () => {
    const { rerender } = render(<PartialResultIcon warnings={[]} />);
    expect(screen.queryByTestId('explorePartialResultIcon')).not.toBeInTheDocument();
    rerender(<PartialResultIcon warnings={[shardFailure]} />);
    expect(screen.getByTestId('explorePartialResultIcon')).toBeInTheDocument();
  });
});

describe('summaryOf', () => {
  it('strips the lead-in case-insensitively only for partial results', () => {
    expect(summaryOf({ type: 'PARTIAL_RESULT', message: 'results are partial: x.' })).toBe('x.');
    expect(summaryOf({ type: 'OTHER', message: 'Results are partial: x.' })).toBe(
      'Results are partial: x.'
    );
  });
});

describe('shardCountsOf', () => {
  it('lists skipped shards and a timeout only when present', () => {
    expect(
      shardCountsOf('_shards: total 3, successful 2, skipped 1, failed 0; timed_out: true')
    ).toBe('3 total, 2 successful, 1 skipped, 0 failed, 1 missing, timed out');
  });

  it('reports shards that were neither successful nor failed as missing', () => {
    expect(shardCountsOf('_shards: total 4, successful 3, skipped 0, failed 0')).toBe(
      '4 total, 3 successful, 0 failed, 1 missing'
    );
    // Skipped shards count as successful, so they are not missing.
    expect(shardCountsOf('_shards: total 4, successful 4, skipped 2, failed 0')).toBe(
      '4 total, 4 successful, 2 skipped, 0 failed'
    );
  });

  it('returns undefined for a detail in another shape', () => {
    expect(shardCountsOf('clusters total 2, skipped 1')).toBeUndefined();
    expect(shardCountsOf(undefined)).toBeUndefined();
  });
});

describe('hasPartialResult', () => {
  it('is true only when a PARTIAL_RESULT warning is present', () => {
    expect(hasPartialResult(undefined)).toBe(false);
    expect(hasPartialResult([])).toBe(false);
    expect(hasPartialResult([{ type: 'OTHER', message: 'm' }])).toBe(false);
    expect(hasPartialResult([shardFailure])).toBe(true);
  });
});
