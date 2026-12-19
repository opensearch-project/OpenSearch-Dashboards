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

import { render, screen } from '@testing-library/react';
import { DocViewTableRow } from './table_row';
import { FieldValuePopover } from './field_value_popover';

describe('document field values', () => {
  const formattedValue = '<strong>Formatted value</strong><iframe title="Ignored frame"></iframe>';

  it('sanitizes formatter HTML when the popover receives it directly', () => {
    render(<FieldValuePopover field="message" value={formattedValue} valueRaw="Formatted value" />);

    const value = screen.getByTestId('tableDocViewRow-value');
    expect(value.querySelector('strong')).toHaveTextContent('Formatted value');
    expect(value.querySelector('iframe')).toBeNull();
  });

  it('preserves safe formatting when the document table renders a field', () => {
    render(
      <table>
        <tbody>
          <DocViewTableRow
            field="message"
            fieldType="string"
            displayNoMappingWarning={false}
            displayUnderscoreWarning={false}
            isCollapsible={false}
            isColumnActive={false}
            isCollapsed={false}
            onToggleCollapse={jest.fn()}
            value={formattedValue}
            valueRaw="Formatted value"
          />
        </tbody>
      </table>
    );

    const value = screen.getByTestId('tableDocViewRow-message-value');
    expect(value.querySelector('strong')).toHaveTextContent('Formatted value');
    expect(value.querySelector('iframe')).toBeNull();
  });
});
