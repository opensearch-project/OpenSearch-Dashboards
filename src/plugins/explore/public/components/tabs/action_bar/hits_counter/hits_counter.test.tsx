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

/*
 * Licensed to Elasticsearch B.V. under one or more contributor
 * license agreements. See the NOTICE file distributed with
 * this work for additional information regarding copyright
 * ownership. Elasticsearch B.V. licenses this file to you under
 * the Apache License, Version 2.0 (the "License"); you may
 * not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *    http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing,
 * software distributed under the License is distributed on an
 * "AS IS" BASIS, WITHOUT WARRANTIES OR CONDITIONS OF ANY
 * KIND, either express or implied.  See the License for the
 * specific language governing permissions and limitations
 * under the License.
 */

import { mountWithIntl } from 'test_utils/enzyme_helpers';
import { ReactWrapper } from 'enzyme';
import { HitsCounter, HitsCounterProps } from './hits_counter';
import { findTestSubject } from 'test_utils/helpers';
import { OpenSearchSearchHit } from '../../../../application/legacy/discover/application/doc_views/doc_views_types';

const mockRow1: OpenSearchSearchHit = {
  fields: {},
  sort: [],
  _source: {},
  _id: '1',
  _index: 'idx1',
  _type: '',
  _score: 1,
};
const mockRow2: OpenSearchSearchHit = {
  fields: {},
  sort: [],
  _source: {},
  _id: '2',
  _index: 'idx1',
  _score: 1,
  _type: '',
};
const mockRows = [mockRow1, mockRow2];

describe('hits counter', () => {
  let props: HitsCounterProps;
  let component: ReactWrapper<HitsCounterProps>;

  beforeAll(() => {
    props = {
      onResetQuery: jest.fn(),
      showResetButton: true,
      hits: 10,
      rows: mockRows,
      elapsedMs: 200,
    };
  });

  it('HitsCounter renders a button by providing the showResetButton property', () => {
    component = mountWithIntl(<HitsCounter {...props} />);
    expect(findTestSubject(component, 'resetSavedSearch').length).toBe(1);
  });

  it('HitsCounter not renders a button when the showResetButton property is false', () => {
    component = mountWithIntl(<HitsCounter {...props} showResetButton={false} />);
    expect(findTestSubject(component, 'resetSavedSearch').length).toBe(0);
  });

  it('expect to render the number of rows', () => {
    component = mountWithIntl(<HitsCounter {...props} />);
    const rows = findTestSubject(component, 'discoverQueryRowsCount');
    expect(rows.text()).toBe(props.rows?.length.toString());
  });

  it('expect to render the number of hits', () => {
    component = mountWithIntl(<HitsCounter {...props} />);
    const hits = findTestSubject(component, 'discoverQueryHits');
    expect(hits.text()).toBe(props.hits?.toString());
  });

  it('renders the non-time-series badge when isNonTimeSeries is true', () => {
    component = mountWithIntl(<HitsCounter {...props} isNonTimeSeries={true} />);
    const badge = findTestSubject(component, 'exploreNonTimeSeriesBadge').hostNodes();
    expect(badge.length).toBeGreaterThan(0);
    expect(badge.first().hasClass('dscResultCount__nonTimeSeries')).toBe(true);
    expect(badge.text()).toBe('Querying non-time-series data');
  });

  it('does not render the non-time-series badge by default', () => {
    component = mountWithIntl(<HitsCounter {...props} />);
    expect(findTestSubject(component, 'exploreNonTimeSeriesBadge').length).toBe(0);
  });

  it('renders a Partial badge when the result is partial', () => {
    component = mountWithIntl(
      <HitsCounter
        {...props}
        warnings={[
          { type: 'PARTIAL_RESULT', message: 'Results are partial: 1 of 4 shards failed.' },
        ]}
      />
    );
    const badge = findTestSubject(component, 'explorePartialResultBadge').hostNodes();
    expect(badge.length).toBeGreaterThan(0);
    expect(badge.text()).toBe('Partial');
  });

  it('renders the bare partial icon instead of the badge when partialAsIcon is set', () => {
    component = mountWithIntl(
      <HitsCounter
        {...props}
        partialAsIcon
        warnings={[
          { type: 'PARTIAL_RESULT', message: 'Results are partial: 1 of 4 shards failed.' },
        ]}
      />
    );
    expect(findTestSubject(component, 'explorePartialResultIcon').hostNodes().length).toBe(1);
    expect(findTestSubject(component, 'explorePartialResultBadge').length).toBe(0);
  });

  it('does not render the Partial badge by default', () => {
    component = mountWithIntl(<HitsCounter {...props} />);
    expect(findTestSubject(component, 'explorePartialResultBadge').length).toBe(0);
  });

  it('renders a sub-second duration in milliseconds', () => {
    component = mountWithIntl(<HitsCounter {...props} />);
    const elapsedMs = findTestSubject(component, 'discoverQueryElapsedMs');
    expect(elapsedMs.text()).toBe('200 ms');
    expect(findTestSubject(component, 'dscResultCount').text()).toContain('10 hits · 200 ms');
  });

  it('renders a duration of a second or more in seconds', () => {
    component = mountWithIntl(<HitsCounter {...props} elapsedMs={42282} />);
    expect(findTestSubject(component, 'discoverQueryElapsedMs').text()).toBe('42.282 s');
    expect(findTestSubject(component, 'dscResultCount').text()).not.toContain('ms');
  });

  it('renders the duration in the no-hits format', () => {
    component = mountWithIntl(<HitsCounter {...props} hits={undefined} elapsedMs={1500} />);
    expect(findTestSubject(component, 'dscResultCount').text()).toContain('2 hits · 1.500 s');
  });

  it('omits the duration segment entirely when there is no duration', () => {
    component = mountWithIntl(<HitsCounter {...props} elapsedMs={undefined} />);
    expect(findTestSubject(component, 'discoverQueryElapsedMs').length).toBe(0);
    const text = findTestSubject(component, 'dscResultCount').text();
    expect(text).toContain('2 / 10 hits');
    expect(text).not.toContain('·');
    expect(text).not.toContain('ms');
  });

  it('omits the duration segment in the aggregation and no-hits formats too', () => {
    component = mountWithIntl(
      <HitsCounter
        {...props}
        showResetButton={false}
        hits={2540}
        bucketCount={849}
        elapsedMs={undefined}
      />
    );
    expect(findTestSubject(component, 'dscResultCount').text()).toMatch(/2,540 hits$/);

    component = mountWithIntl(
      <HitsCounter {...props} showResetButton={false} hits={undefined} elapsedMs={undefined} />
    );
    expect(findTestSubject(component, 'dscResultCount').text()).toMatch(/2 hits$/);
  });

  describe('streaming annotation', () => {
    it('reports progress while a streaming query is polling', () => {
      component = mountWithIntl(
        <HitsCounter {...props} streaming={{ isPolling: true, fractionDone: 0.42 } as any} />
      );
      expect(findTestSubject(component, 'discoverQueryStreamingAnnotation').text()).toBe(' (42%)');
    });

    it('reports where a stopped query got to', () => {
      component = mountWithIntl(
        <HitsCounter
          {...props}
          streaming={{ isPolling: false, aborted: true, fractionDone: 0.72 } as any}
        />
      );
      expect(findTestSubject(component, 'discoverQueryStreamingAnnotation').text()).toBe(
        ' (Stopped at 72%)'
      );
    });

    it('adds nothing for a non-streaming query', () => {
      component = mountWithIntl(<HitsCounter {...props} />);
      expect(findTestSubject(component, 'discoverQueryStreamingAnnotation').length).toBe(0);
    });
  });

  it('expect to render 1,899 hits if 1899 hits given', () => {
    const hitCount = 1899;
    component = mountWithIntl(<HitsCounter {...props} hits={hitCount} />);
    const hits = findTestSubject(component, 'discoverQueryHits');
    expect(hits.text()).toBe('1,899');
  });

  it('expect to render 1,899 rows if 1,899 hits given', () => {
    const rows = Array(1899).fill(mockRow1);
    component = mountWithIntl(<HitsCounter {...props} rows={rows} />);
    const rowsEl = findTestSubject(component, 'discoverQueryRowsCount');
    expect(rowsEl.text()).toBe('1,899');
  });

  it('expect to render 0 for rows if rows is empty', () => {
    component = mountWithIntl(<HitsCounter {...props} rows={[]} />);
    const rowsEl = findTestSubject(component, 'discoverQueryRowsCount');
    expect(rowsEl.text()).toBe('0');
  });

  it('does not render hits if it is undefined', () => {
    component = mountWithIntl(<HitsCounter {...props} hits={undefined} />);
    expect(component.exists('[data-test-subj="discoverQueryHits"]')).toBeFalsy();
  });

  it('renders the count and elapsed time on one line as "N / M hits · T ms"', () => {
    component = mountWithIntl(<HitsCounter {...props} showResetButton={false} />);
    expect(findTestSubject(component, 'dscResultCount').text()).toBe('2 / 10 hits · 200 ms');
  });

  it('should reset query', () => {
    component = mountWithIntl(<HitsCounter {...props} />);
    findTestSubject(component, 'resetSavedSearch').simulate('click');
    expect(props.onResetQuery).toHaveBeenCalled();
  });

  describe('hidden column disclosure', () => {
    it('says nothing when no columns are hidden', () => {
      component = mountWithIntl(<HitsCounter {...props} hiddenColumnCount={0} />);
      expect(findTestSubject(component, 'exploreHiddenColumnsCount').length).toBe(0);
    });

    it('says nothing when the count is not supplied at all', () => {
      component = mountWithIntl(<HitsCounter {...props} />);
      expect(findTestSubject(component, 'exploreHiddenColumnsCount').length).toBe(0);
    });

    it('discloses the hidden columns alongside the counts', () => {
      component = mountWithIntl(
        <HitsCounter {...props} showResetButton={false} hiddenColumnCount={2} />
      );
      // The space before the separator is a CSS margin, so it is absent from the text content.
      expect(findTestSubject(component, 'dscResultCount').text()).toBe(
        '2 / 10 hits · 200 ms· 2 columns hidden'
      );
    });

    it('uses the singular when only one column is hidden', () => {
      component = mountWithIntl(<HitsCounter {...props} hiddenColumnCount={1} />);
      expect(findTestSubject(component, 'exploreHiddenColumnsCount').text()).toBe(
        '1 column hidden'
      );
    });

    it('asks to show the hidden columns when clicked', () => {
      const onShowHiddenColumns = jest.fn();
      component = mountWithIntl(
        <HitsCounter {...props} hiddenColumnCount={2} onShowHiddenColumns={onShowHiddenColumns} />
      );
      findTestSubject(component, 'exploreHiddenColumnsCount').simulate('click');
      expect(onShowHiddenColumns).toHaveBeenCalled();
    });
  });
});

describe('hits counter - aggregation format', () => {
  let props: HitsCounterProps;
  let component: ReactWrapper<HitsCounterProps>;

  beforeAll(() => {
    props = {
      onResetQuery: jest.fn(),
      showResetButton: false,
      hits: 2540,
      bucketCount: 849,
      rows: Array(500).fill({
        fields: {},
        sort: [],
        _source: {},
        _id: '1',
        _index: 'idx1',
        _type: '',
        _score: 1,
      }),
      elapsedMs: 66,
    };
  });

  it('should render aggregation format with bucketCount and hits', () => {
    component = mountWithIntl(<HitsCounter {...props} />);
    const bucketCountEl = findTestSubject(component, 'discoverQueryBucketCount');
    expect(bucketCountEl.text()).toBe('849');
    const hitsEl = findTestSubject(component, 'discoverQueryHits');
    expect(hitsEl.text()).toBe('2,540');
  });

  it('should render rowsCount in aggregation format', () => {
    component = mountWithIntl(<HitsCounter {...props} />);
    const rowsEl = findTestSubject(component, 'discoverQueryRowsCount');
    expect(rowsEl.text()).toBe('500');
  });

  it('should render elapsedMs in aggregation format', () => {
    component = mountWithIntl(<HitsCounter {...props} />);
    const elapsedEl = findTestSubject(component, 'discoverQueryElapsedMs');
    expect(elapsedEl.text()).toBe('66 ms');
  });

  it('should render a long duration in seconds in aggregation format', () => {
    component = mountWithIntl(<HitsCounter {...props} elapsedMs={3456} />);
    expect(findTestSubject(component, 'dscResultCount').text()).toContain(
      '500 / 849 buckets · 2,540 hits · 3.456 s'
    );
  });

  it('should render formatted large numbers in aggregation format', () => {
    component = mountWithIntl(<HitsCounter {...props} hits={2000000} bucketCount={5050} />);
    const bucketCountEl = findTestSubject(component, 'discoverQueryBucketCount');
    expect(bucketCountEl.text()).toBe('5,050');
    const hitsEl = findTestSubject(component, 'discoverQueryHits');
    expect(hitsEl.text()).toBe('2,000,000');
  });

  it('should not render bucketCount element when bucketCount is undefined', () => {
    component = mountWithIntl(<HitsCounter {...props} bucketCount={undefined} />);
    expect(component.exists('[data-test-subj="discoverQueryBucketCount"]')).toBeFalsy();
  });

  it('should fall back to standard format when hits is defined but bucketCount is not', () => {
    component = mountWithIntl(<HitsCounter {...props} hits={2852} bucketCount={undefined} />);
    expect(component.exists('[data-test-subj="discoverQueryBucketCount"]')).toBeFalsy();
    const hitsEl = findTestSubject(component, 'discoverQueryHits');
    expect(hitsEl.text()).toBe('2,852');
  });

  it('should fall back to no-hits format when both hits and bucketCount are undefined', () => {
    component = mountWithIntl(<HitsCounter {...props} hits={undefined} bucketCount={undefined} />);
    expect(component.exists('[data-test-subj="discoverQueryHits"]')).toBeFalsy();
    expect(component.exists('[data-test-subj="discoverQueryBucketCount"]')).toBeFalsy();
    const rowsEl = findTestSubject(component, 'discoverQueryRowsCount');
    expect(rowsEl.text()).toBe('500');
  });
});
