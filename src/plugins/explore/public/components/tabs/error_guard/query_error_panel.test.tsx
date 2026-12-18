/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { render, screen } from '@testing-library/react';
import { QueryErrorPanel } from './query_error_panel';

const error = (message: { reason: string; details: string; type?: string }) => ({
  statusCode: 400,
  error: 'Bad Request',
  message,
  originalErrorMessage: 'Original error message',
});

describe('QueryErrorPanel', () => {
  it('shows a stable headline, the details and the type', () => {
    render(
      <QueryErrorPanel
        error={error({ reason: 'The reason', details: 'The details', type: 'the_type' })}
      />
    );
    expect(
      screen.getByRole('heading', { name: 'An error occurred while executing the query' })
    ).toBeInTheDocument();
    expect(screen.getByText('The details')).toBeInTheDocument();
    expect(screen.queryByText('The reason')).not.toBeInTheDocument();
    expect(screen.getByText('the_type')).toBeInTheDocument();
  });

  it('shows the reason under Details when there are no details, and no type section', () => {
    render(<QueryErrorPanel error={error({ reason: 'The reason', details: '' })} />);
    expect(screen.getByText('Details')).toBeInTheDocument();
    expect(screen.getByText('The reason')).toBeInTheDocument();
    expect(screen.queryByText('Type')).not.toBeInTheDocument();
  });
});
