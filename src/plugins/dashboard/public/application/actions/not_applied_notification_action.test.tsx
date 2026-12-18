/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { IEmbeddable } from '../../../../embeddable/public';
import { uiToReactComponent } from '../../../../opensearch_dashboards_react/public';
import { DASHBOARD_CONTAINER_TYPE } from '../embeddable';
import {
  getNotAppliedInputs,
  getNotAppliedLabel,
  NotAppliedNotificationAction,
} from './not_applied_notification_action';

const FILTER = { meta: { disabled: false }, query: { match_phrase: { level: 'error' } } };

const panel = ({
  unsupportedFeatures,
  query = { query: '', language: 'kuery' },
  filters = [],
  parentType = DASHBOARD_CONTAINER_TYPE,
}: {
  unsupportedFeatures?: Record<string, { reason: string }>;
  query?: { query: string; language: string };
  filters?: unknown[];
  parentType?: string;
}) =>
  ({
    id: 'panel-1',
    parent: { type: parentType, getInput: () => ({ query, filters }) },
    getOutput: () => ({ unsupportedFeatures }),
  }) as unknown as IEmbeddable;

const ACME = {
  'dashboard.queryBar': { reason: 'acme-logs panels run their own query.' },
  'dashboard.filters': { reason: "acme-logs panels don't apply dashboard filters." },
};

describe('getNotAppliedInputs', () => {
  it('lists nothing for a panel that applies every input', () => {
    expect(
      getNotAppliedInputs(panel({ filters: [FILTER], query: { query: 'a', language: 'kuery' } }))
    ).toEqual([]);
  });

  it("lists only the inputs in use that the panel doesn't apply", () => {
    expect(getNotAppliedInputs(panel({ unsupportedFeatures: ACME }))).toEqual([]);
    expect(
      getNotAppliedInputs(panel({ unsupportedFeatures: ACME, filters: [FILTER] })).map(
        (input) => input.featureId
      )
    ).toEqual(['dashboard.filters']);
    expect(
      getNotAppliedInputs(
        panel({
          unsupportedFeatures: ACME,
          filters: [FILTER],
          query: { query: 'level:error', language: 'kuery' },
        })
      ).map((input) => input.featureId)
    ).toEqual(['dashboard.queryBar', 'dashboard.filters']);
  });

  it('ignores disabled filters and an empty query', () => {
    expect(
      getNotAppliedInputs(
        panel({
          unsupportedFeatures: ACME,
          filters: [{ ...FILTER, meta: { disabled: true } }],
          query: { query: '   ', language: 'kuery' },
        })
      )
    ).toEqual([]);
  });

  it('lists nothing outside a dashboard', () => {
    expect(
      getNotAppliedInputs(
        panel({ unsupportedFeatures: ACME, filters: [FILTER], parentType: 'something-else' })
      )
    ).toEqual([]);
  });
});

describe('getNotAppliedLabel', () => {
  const input = (label: string, inSentence: string) => ({
    featureId: label,
    label,
    inSentence,
    reason: 'r',
  });

  it('names one input, two inputs, or counts three or more', () => {
    expect(getNotAppliedLabel([input('Filters', 'filters')])).toBe('Filters not applied');
    expect(getNotAppliedLabel([input('Query', 'query'), input('Filters', 'filters')])).toBe(
      'Query and filters not applied'
    );
    expect(
      getNotAppliedLabel([
        input('Query', 'query'),
        input('Filters', 'filters'),
        input('Variables', 'variables'),
      ])
    ).toBe('3 dashboard settings not applied');
  });
});

describe('NotAppliedNotificationAction', () => {
  const action = new NotAppliedNotificationAction();

  it('is compatible only when the panel ignores an input in use', async () => {
    expect(await action.isCompatible({ embeddable: panel({}) })).toBe(false);
    expect(await action.isCompatible({ embeddable: panel({ unsupportedFeatures: ACME }) })).toBe(
      false
    );
    expect(
      await action.isCompatible({
        embeddable: panel({ unsupportedFeatures: ACME, filters: [FILTER] }),
      })
    ).toBe(true);
  });

  const renderMarker = (embeddable: IEmbeddable) => {
    const MenuItem = uiToReactComponent(action.MenuItem!);
    return render(<MenuItem context={{ embeddable }} />);
  };

  it("shows a focusable hollow badge with the type's reason as its tooltip", async () => {
    renderMarker(panel({ unsupportedFeatures: ACME, filters: [FILTER] }));

    const badge = screen.getByTestId('embeddablePanelNotification-ACTION_NOT_APPLIED_NOTIFICATION');
    expect(badge).toHaveTextContent('Filters not applied');
    expect(badge).toHaveAttribute('tabindex', '0');

    fireEvent.focus(badge);
    await waitFor(() =>
      expect(
        screen.getByText("acme-logs panels don't apply dashboard filters.")
      ).toBeInTheDocument()
    );
  });

  it('lists each input with its reason when the panel ignores several', async () => {
    renderMarker(
      panel({
        unsupportedFeatures: ACME,
        filters: [FILTER],
        query: { query: 'level:error', language: 'kuery' },
      })
    );

    const badge = screen.getByTestId('embeddablePanelNotification-ACTION_NOT_APPLIED_NOTIFICATION');
    expect(badge).toHaveTextContent('Query and filters not applied');
    fireEvent.mouseOver(badge);
    await waitFor(() =>
      expect(screen.getByText('Query: acme-logs panels run their own query.')).toBeInTheDocument()
    );
    expect(
      screen.getByText("Filters: acme-logs panels don't apply dashboard filters.")
    ).toBeInTheDocument();
  });
});
