/*
 * SPDX-License-Identifier: Apache-2.0
 *
 * The OpenSearch Contributors require contributions made to
 * this file be licensed under the Apache-2.0 license or a
 * compatible open source license.
 *
 * Any modifications Copyright OpenSearch Contributors. See
 * GitHub history for details.
 */

import { act } from 'react';
import { shallow } from 'enzyme';
import { TableListView, TableListViewProps } from './table_list_view';

// Fetches are debounced by 300ms; advance past it (and flush resolved promises).
const flushDebouncedFetch = () => jest.advanceTimersByTimeAsync(300);

const createDeferred = <T,>() => {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((promiseResolve) => {
    resolve = promiseResolve;
  });
  return { promise, resolve };
};

const createProps = (
  findItems: TableListViewProps['findItems'],
  refreshKey: string
): TableListViewProps => ({
  entityName: 'dashboard',
  entityNamePlural: 'dashboards',
  findItems,
  initialFilter: '',
  initialPageSize: 10,
  listingLimit: 100,
  noItemsFragment: <div />,
  tableColumns: [],
  tableListTitle: 'Dashboards',
  toastNotifications: {} as TableListViewProps['toastNotifications'],
  refreshKey,
});

describe('TableListView', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('ignores results fetched for an older refresh key', async () => {
    const first = createDeferred<{ total: number; hits: any[] }>();
    const second = createDeferred<{ total: number; hits: any[] }>();
    const findItems = jest
      .fn()
      .mockResolvedValueOnce({ total: 0, hits: [] })
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise);
    const component = shallow(<TableListView {...createProps(findItems, 'initial')} />);

    await act(async () => {
      await flushDebouncedFetch();
    });

    // Let each refresh key's debounced fetch fire so both requests are in flight.
    await act(async () => {
      component.setProps({ refreshKey: 'tag-a' });
      await flushDebouncedFetch();
    });
    await act(async () => {
      component.setProps({ refreshKey: 'tag-b' });
      await flushDebouncedFetch();
    });
    expect(findItems).toHaveBeenCalledTimes(3);

    await act(async () => {
      second.resolve({ total: 1, hits: [{ id: 'b', title: 'B' }] });
      await flushDebouncedFetch();
    });
    component.update();
    expect(component.state('items')).toEqual([{ id: 'b', title: 'B' }]);

    await act(async () => {
      first.resolve({ total: 1, hits: [{ id: 'a', title: 'A' }] });
      await flushDebouncedFetch();
    });
    component.update();
    expect(component.state('items')).toEqual([{ id: 'b', title: 'B' }]);
  });
});
