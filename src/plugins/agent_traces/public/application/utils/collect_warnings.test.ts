/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { collectingRunner } from './collect_warnings';

const warning = {
  type: 'PARTIAL_RESULT',
  message: 'Results are partial: 1 of 4 shards did not return data.',
  detail: '_shards: total 4, successful 3, skipped 0, failed 0',
};

describe('collectingRunner', () => {
  it('collects the warnings of every query and returns the responses untouched', async () => {
    const responses = [
      { type: 'data_frame', body: { meta: { warnings: [warning] } } },
      { type: 'data_frame', body: {} },
      { type: 'data_frame', body: { meta: { warnings: [{ ...warning, message: 'Other' }] } } },
    ];
    const base = { executeQuery: jest.fn().mockImplementation(async () => responses.shift()) };
    const warnings: Array<{ message: string }> = [];
    const runner = collectingRunner(base, warnings as never);

    const first = await runner.executeQuery({} as never, 'q1');
    await runner.executeQuery({} as never, 'q2');
    await runner.executeQuery({} as never, 'q3');

    expect(first).toEqual({ type: 'data_frame', body: { meta: { warnings: [warning] } } });
    expect(warnings.map((w) => w.message)).toEqual([warning.message, 'Other']);
    expect(base.executeQuery).toHaveBeenCalledTimes(3);
  });

  it('keeps the other members of the wrapped runner', () => {
    const base = { executeQuery: jest.fn(), extra: () => 'kept' };
    expect(collectingRunner(base, []).extra()).toBe('kept');
  });

  it('does not swallow a failing query', async () => {
    const base = { executeQuery: jest.fn().mockRejectedValue(new Error('boom')) };
    const warnings: never[] = [];
    await expect(collectingRunner(base, warnings).executeQuery({} as never, 'q')).rejects.toThrow(
      'boom'
    );
    expect(warnings).toEqual([]);
  });
});
