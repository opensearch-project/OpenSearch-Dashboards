/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { render, screen } from '@testing-library/react';
import { StaleSelectionCallout } from './stale_selection_callout';

describe('StaleSelectionCallout', () => {
  it('says the results are from the previous selection', () => {
    render(<StaleSelectionCallout />);
    expect(screen.getByTestId('exploreStaleSelectionCallout')).toHaveTextContent(
      'Results are from the previous selection. Run the query to update them.'
    );
  });
});
