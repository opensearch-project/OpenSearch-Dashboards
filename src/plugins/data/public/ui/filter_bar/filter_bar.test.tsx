/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { I18nProvider } from '@osd/i18n/react';
import { OpenSearchDashboardsContextProvider } from '../../../../opensearch_dashboards_react/public';
import { coreMock } from '../../../../../core/public/mocks';
import { FilterBar } from './filter_bar';

const renderFilterBar = (addFilterDisabledReason?: string) => {
  const uiSettings = coreMock.createStart().uiSettings;
  uiSettings.get = jest.fn().mockReturnValue(false);
  return render(
    <I18nProvider>
      <OpenSearchDashboardsContextProvider services={{ uiSettings }}>
        <FilterBar
          className="test"
          filters={[]}
          onFiltersUpdated={jest.fn()}
          indexPatterns={[]}
          addFilterDisabledReason={addFilterDisabledReason}
        />
      </OpenSearchDashboardsContextProvider>
    </I18nProvider>
  );
};

describe('FilterBar', () => {
  it('offers "Add filter" by default', () => {
    renderFilterBar();

    expect(screen.getByTestId('addFilter')).not.toBeDisabled();
  });

  it('disables "Add filter", with the reason as its tooltip, when filters can\'t be added', async () => {
    renderFilterBar('No panel applies filters.');

    // aria-disabled, not disabled: it stays focusable, so keyboard users can read the reason.
    const addFilter = screen.getByTestId('addFilter');
    expect(addFilter).toHaveAttribute('aria-disabled', 'true');
    expect(addFilter).not.toBeDisabled();
    fireEvent.click(addFilter);
    expect(screen.queryByText('Edit filter')).not.toBeInTheDocument();

    fireEvent.focus(addFilter);
    await waitFor(() => expect(screen.getByText('No panel applies filters.')).toBeInTheDocument());
  });
});
