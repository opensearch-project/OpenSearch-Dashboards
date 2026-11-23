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

import { mount } from 'enzyme';

import { act } from 'react';
import { BehaviorSubject } from 'rxjs';
import { ChromeBreadcrumb } from '../../chrome_service';
import { HeaderBreadcrumbs } from './header_breadcrumbs';

describe('HeaderBreadcrumbs', () => {
  it('renders correct component for all three conditional cases', () => {
    const breadcrumbs$ = new BehaviorSubject([{ text: 'First' }]);
    // Case 1: hideTrailingSeparator
    let wrapper = mount(
      <HeaderBreadcrumbs
        appTitle$={new BehaviorSubject('')}
        breadcrumbs$={breadcrumbs$}
        breadcrumbsEnricher$={new BehaviorSubject(undefined)}
        hideTrailingSeparator={true}
      />
    );
    expect(wrapper.find('EuiSimplifiedBreadcrumbs')).toHaveLength(1);
    expect(wrapper.find('EuiHeaderBreadcrumbs')).toHaveLength(0);

    // Case 2: useUpdatedHeader
    wrapper = mount(
      <HeaderBreadcrumbs
        appTitle$={new BehaviorSubject('')}
        breadcrumbs$={breadcrumbs$}
        breadcrumbsEnricher$={new BehaviorSubject(undefined)}
        useUpdatedHeader={true}
      />
    );
    expect(wrapper.find('EuiSimplifiedBreadcrumbs')).toHaveLength(1);
    expect(wrapper.find('EuiHeaderBreadcrumbs')).toHaveLength(0);

    // Case 3: default
    wrapper = mount(
      <HeaderBreadcrumbs
        appTitle$={new BehaviorSubject('')}
        breadcrumbs$={breadcrumbs$}
        breadcrumbsEnricher$={new BehaviorSubject(undefined)}
      />
    );
    expect(wrapper.find('EuiHeaderBreadcrumbs')).toHaveLength(1);
    expect(wrapper.find('EuiSimplifiedBreadcrumbs')).toHaveLength(0);
  });

  it('renders updates to the breadcrumbs$ observable', () => {
    const breadcrumbs$ = new BehaviorSubject([{ text: 'First' }]);
    const wrapper = mount(
      <HeaderBreadcrumbs
        appTitle$={new BehaviorSubject('')}
        breadcrumbs$={breadcrumbs$}
        breadcrumbsEnricher$={new BehaviorSubject(undefined)}
      />
    );
    expect(wrapper.find('.euiBreadcrumb')).toMatchSnapshot();

    act(() => breadcrumbs$.next([{ text: 'First' }, { text: 'Second' }]));
    wrapper.update();
    expect(wrapper.find('.euiBreadcrumb')).toMatchSnapshot();

    act(() => breadcrumbs$.next([]));
    wrapper.update();
    expect(wrapper.find('.euiBreadcrumb')).toMatchSnapshot();
  });

  it('renders updates to the breadcrumbs$ observable with updated header', () => {
    const breadcrumbs$ = new BehaviorSubject([{ text: 'First' }]);
    const wrapper = mount(
      <HeaderBreadcrumbs
        appTitle$={new BehaviorSubject('')}
        breadcrumbs$={breadcrumbs$}
        breadcrumbsEnricher$={new BehaviorSubject(undefined)}
        useUpdatedHeader={true}
      />
    );
    expect(wrapper.find('.euiBreadcrumb')).toMatchSnapshot();
    expect(wrapper.find('[data-test-subj="breadcrumb first"]').exists()).toBeFalsy();

    act(() => breadcrumbs$.next([{ text: 'First' }, { text: 'Second' }]));
    wrapper.update();
    expect(wrapper.find('.euiBreadcrumb')).toMatchSnapshot();
    expect(wrapper.find('[data-test-subj="breadcrumb first"]').exists()).toBeTruthy();

    act(() => breadcrumbs$.next([]));
    wrapper.update();
    expect(wrapper.find('.euiBreadcrumb')).toMatchSnapshot();
  });

  it('prepend current nav group into existing breadcrumbs when nav group is enabled', () => {
    const breadcrumbs$ = new BehaviorSubject([{ text: 'First' }]);
    const breadcrumbsEnricher$ = new BehaviorSubject((crumbs: ChromeBreadcrumb[]) => [
      { text: 'Home' },
      { text: 'Analytics' },
      ...crumbs,
    ]);
    const wrapper = mount(
      <HeaderBreadcrumbs
        appTitle$={new BehaviorSubject('')}
        breadcrumbs$={breadcrumbs$}
        breadcrumbsEnricher$={breadcrumbsEnricher$}
      />
    );
    const breadcrumbs = wrapper.find('.euiBreadcrumbWrapper');
    expect(breadcrumbs).toHaveLength(3);
    expect(breadcrumbs.at(0).text()).toBe('Home');
    expect(breadcrumbs.at(1).text()).toBe('Analytics');
    expect(breadcrumbs.at(2).text()).toBe('First');

    act(() => breadcrumbs$.next([{ text: 'First' }, { text: 'Second' }]));
    wrapper.update();
    expect(wrapper.find('.euiBreadcrumbWrapper')).toHaveLength(4);

    act(() => breadcrumbs$.next([]));
    wrapper.update();
    expect(wrapper.find('.euiBreadcrumbWrapper')).toHaveLength(2);
  });
});

describe('EuiSimplifiedBreadcrumbs', () => {
  it('renders updates to the breadcrumbs$ observable', () => {
    const breadcrumbs$ = new BehaviorSubject([{ text: 'First' }]);
    const wrapper = mount(
      <HeaderBreadcrumbs
        appTitle$={new BehaviorSubject('')}
        breadcrumbs$={breadcrumbs$}
        breadcrumbsEnricher$={new BehaviorSubject(undefined)}
        renderFullLength={true}
        hideTrailingSeparator={true}
      />
    );
    expect(wrapper.find('.euiBreadcrumbSeparator .euiBreadcrumbSeparator')).toHaveLength(0);

    act(() => breadcrumbs$.next([{ text: 'First' }, { text: 'Second' }]));
    wrapper.update();
    expect(wrapper.find('.euiSimplifiedBreadcrumbs .euiBreadcrumbSeparator')).toHaveLength(1);

    act(() => breadcrumbs$.next([]));
    wrapper.update();
    expect(wrapper.find('.euiSimplifiedBreadcrumbs')).toMatchSnapshot();
  });
});

describe('application header: an app that sets no breadcrumbs', () => {
  const CRUMBS = '[data-test-subj~="breadcrumb"]';
  const workspaceEnricher = (crumbs: ChromeBreadcrumb[]) =>
    crumbs.length ? [{ text: 'Data connections demo' }, ...crumbs] : crumbs;

  const mountAppHeader = (screenTitle?: string) =>
    mount(
      <HeaderBreadcrumbs
        appTitle$={new BehaviorSubject('Overview')}
        breadcrumbs$={new BehaviorSubject<ChromeBreadcrumb[]>([])}
        breadcrumbsEnricher$={new BehaviorSubject(workspaceEnricher)}
        useUpdatedHeader
        renderFullLength
        screenTitle={screenTitle}
      />
    );

  it('uses the screen title, not the default "Overview" app title: "Workspace / Logs"', () => {
    const wrapper = mountAppHeader('Logs');
    expect(wrapper.text()).not.toContain('Overview');
    const crumbs = wrapper.find(CRUMBS).hostNodes();
    expect(crumbs.map((crumb) => crumb.text())).toEqual(['Data connections demo', 'Logs']);
    // The title rendered next to the trail names the page, so its crumb is for screen readers
    // only, and the separator before it leads into the title.
    expect(
      wrapper.find('[data-test-subj~="last"]').hostNodes().hasClass('euiScreenReaderOnly')
    ).toBe(true);
    expect(wrapper.find('.euiBreadcrumbSeparator').hostNodes()).toHaveLength(1);
  });

  it('replaces the screen-title fallback with crumbs the app sets later', () => {
    const breadcrumbs$ = new BehaviorSubject<ChromeBreadcrumb[]>([]);
    const wrapper = mount(
      <HeaderBreadcrumbs
        appTitle$={new BehaviorSubject('Overview')}
        breadcrumbs$={breadcrumbs$}
        breadcrumbsEnricher$={new BehaviorSubject(workspaceEnricher)}
        useUpdatedHeader
        renderFullLength
        screenTitle="Logs"
      />
    );
    act(() => breadcrumbs$.next([{ text: 'Discover' }, { text: 'Saved search' }]));
    wrapper.update();
    expect(
      wrapper
        .find(CRUMBS)
        .hostNodes()
        .map((crumb) => crumb.text())
    ).toEqual(['Data connections demo', 'Discover', 'Saved search']);
  });

  it('keeps the app title when there is no screen title', () => {
    const wrapper = mountAppHeader(undefined);
    expect(
      wrapper
        .find(CRUMBS)
        .hostNodes()
        .map((crumb) => crumb.text())
    ).toEqual(['Data connections demo', 'Overview']);
  });
});
