/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { i18n } from '@osd/i18n';
import { EuiFormRow, EuiSelect, EuiSwitch } from '@elastic/eui';
import { StyleAccordion } from '../style_panel/style_accordion';
import { TreeChartStyle, TreeLayout } from './tree_vis_config';

interface TreeExclusiveVisOptionsProps {
  styles: TreeChartStyle['exclusive'];
  onChange: (styles: TreeChartStyle['exclusive']) => void;
}

export const TreeExclusiveVisOptions = ({ styles, onChange }: TreeExclusiveVisOptionsProps) => {
  return (
    <StyleAccordion
      data-test-subj="treeExclusivePanel"
      id="treeSection"
      accordionLabel={i18n.translate('explore.stylePanel.tabs.tree', {
        defaultMessage: 'Tree',
      })}
      initialIsOpen={true}
    >
      <EuiFormRow
        label={i18n.translate('explore.vis.tree.layout', {
          defaultMessage: 'Layout',
        })}
      >
        <EuiSelect
          options={[
            { value: 'orthogonal', text: 'Orthogonal' },
            { value: 'radial', text: 'Radial' },
          ]}
          value={styles.layout}
          onChange={(event) => onChange({ ...styles, layout: event.target.value as TreeLayout })}
          aria-label={i18n.translate('explore.vis.tree.layout', {
            defaultMessage: 'Layout',
          })}
          compressed
          data-test-subj="treeLayoutSelect"
        />
      </EuiFormRow>
      <EuiFormRow>
        <EuiSwitch
          compressed
          label={i18n.translate('explore.vis.tree.showLabels', {
            defaultMessage: 'Show labels',
          })}
          checked={styles.showLabels}
          onChange={(event) => onChange({ ...styles, showLabels: event.target.checked })}
          data-test-subj="treeShowLabelsSwitch"
        />
      </EuiFormRow>
    </StyleAccordion>
  );
};
