/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import {
  QueryWarningsCallout,
  hasPartialResult,
  splitDetail,
  summaryOf,
} from './query_warnings_callout';

const shardFailure = {
  type: 'PARTIAL_RESULT',
  message: 'Results are partial: 1 of 4 shards failed.',
  detail:
    '_shards: total 4, successful 3, skipped 0, failed 1; failures: [[logs-a][2] QueryShardException: failed to create query]',
};

describe('QueryWarningsCallout', () => {
  it('renders nothing when there are no warnings', () => {
    const { container } = render(<QueryWarningsCallout warnings={[]} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('shows one line with the cause, and keeps the counts and raw error behind clicks', () => {
    render(<QueryWarningsCallout warnings={[shardFailure]} />);

    expect(screen.getByText('Partial results')).toBeInTheDocument();
    // The title already says "Partial results", so the backend's lead-in is dropped.
    expect(screen.getByText('1 of 4 shards failed.')).toBeInTheDocument();
    expect(screen.queryByTestId('queryWarningsDetails')).not.toBeInTheDocument();

    // Details -> shard counts, but the raw exception still needs one more click.
    fireEvent.click(screen.getByTestId('queryWarningsToggle'));
    expect(
      screen.getByText('Shards: 4 total, 3 successful, 0 skipped, 1 failed.')
    ).toBeInTheDocument();
    expect(screen.queryByTestId('queryWarningsErrors')).not.toBeInTheDocument();
    expect(screen.queryByText(/QueryShardException/)).not.toBeInTheDocument();

    fireEvent.click(screen.getByTestId('queryWarningsErrorToggle'));
    expect(screen.getByTestId('queryWarningsErrors')).toHaveTextContent(
      '[[logs-a][2] QueryShardException: failed to create query]'
    );

    // Hide details collapses everything again.
    fireEvent.click(screen.getByTestId('queryWarningsToggle'));
    expect(screen.queryByTestId('queryWarningsDetails')).not.toBeInTheDocument();
  });

  it('offers no error toggle when the detail has no failure reasons', () => {
    render(
      <QueryWarningsCallout
        warnings={[
          {
            type: 'PARTIAL_RESULT',
            message: 'Results are partial: 1 of 2 shards did not return data.',
            detail: '_shards: total 2, successful 1, skipped 0, failed 0',
          },
        ]}
      />
    );
    fireEvent.click(screen.getByTestId('queryWarningsToggle'));
    expect(
      screen.getByText('Shards: 2 total, 1 successful, 0 skipped, 0 failed.')
    ).toBeInTheDocument();
    expect(screen.queryByTestId('queryWarningsErrorToggle')).not.toBeInTheDocument();
  });

  it('does not render a Details link when the warning has no detail', () => {
    render(
      <QueryWarningsCallout warnings={[{ type: 'PARTIAL_RESULT', message: 'No detail here.' }]} />
    );
    expect(screen.getByText('No detail here.')).toBeInTheDocument();
    expect(screen.queryByTestId('queryWarningsToggle')).not.toBeInTheDocument();
  });

  it('titles an unrecognised warning type generically and keeps its message whole', () => {
    render(
      <QueryWarningsCallout
        warnings={[{ type: 'SOMETHING_ELSE', message: 'Results are partial: notice.' }]}
      />
    );
    expect(screen.getByText('Warning')).toBeInTheDocument();
    expect(screen.getByText('Results are partial: notice.')).toBeInTheDocument();
  });

  it('renders one line per distinct warning and collapses duplicates', () => {
    render(
      <QueryWarningsCallout
        warnings={[
          shardFailure,
          { ...shardFailure },
          { type: 'PARTIAL_RESULT', message: 'Results are partial: 1 of 2 clusters was skipped.' },
        ]}
      />
    );
    expect(screen.getAllByTestId('queryWarningsCallout')).toHaveLength(2);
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

describe('splitDetail', () => {
  it('notes a timeout alongside the counts', () => {
    expect(
      splitDetail('_shards: total 3, successful 2, skipped 0, failed 0; timed_out: true')
    ).toEqual({
      counts: 'Shards: 3 total, 2 successful, 0 skipped, 0 failed. The search timed out.',
      errors: undefined,
    });
  });

  it('shows a detail in an unknown shape as-is', () => {
    expect(splitDetail('clusters: total 2, skipped 1')).toEqual({
      counts: 'clusters: total 2, skipped 1',
      errors: undefined,
    });
  });

  it('returns nothing for a missing detail', () => {
    expect(splitDetail(undefined)).toEqual({});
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
