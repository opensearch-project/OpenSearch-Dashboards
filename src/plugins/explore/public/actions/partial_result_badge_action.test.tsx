/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { PartialResultBadgeAction } from './partial_result_badge_action';
import { EXPLORE_EMBEDDABLE_TYPE } from '../embeddable/constants';

const partialWarning = {
  type: 'PARTIAL_RESULT',
  message: 'Results are partial: 2 of 11 shards did not return data.',
};

const contextOf = (type: string, output: Record<string, unknown>) =>
  ({ embeddable: { type, getOutput: () => output } }) as any;

describe('PartialResultBadgeAction', () => {
  const action = new PartialResultBadgeAction();

  it('applies to an Explore panel whose result is partial', async () => {
    expect(
      await action.isCompatible(contextOf(EXPLORE_EMBEDDABLE_TYPE, { warnings: [partialWarning] }))
    ).toBe(true);
  });

  it('does not apply to an Explore panel without a partial-result warning', async () => {
    expect(await action.isCompatible(contextOf(EXPLORE_EMBEDDABLE_TYPE, {}))).toBe(false);
    expect(
      await action.isCompatible(
        contextOf(EXPLORE_EMBEDDABLE_TYPE, { warnings: [{ type: 'OTHER', message: 'x' }] })
      )
    ).toBe(false);
  });

  it('does not apply to other panel types', async () => {
    expect(
      await action.isCompatible(contextOf('visualization', { warnings: [partialWarning] }))
    ).toBe(false);
  });

  it('renders the bare partial-result icon as its badge', () => {
    const el = document.createElement('div');
    const item = action.MenuItem();
    const { act } = jest.requireActual('react');
    act(() => {
      item.render(el, {
        context: contextOf(EXPLORE_EMBEDDABLE_TYPE, { warnings: [partialWarning] }),
      });
    });
    expect(el.querySelector('[data-test-subj="explorePartialResultIcon"]')).not.toBeNull();
    act(() => item.unmount?.());
  });
});
