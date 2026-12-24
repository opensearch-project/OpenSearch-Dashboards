/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { i18n } from '@osd/i18n';
import { EuiFormRow, EuiSwitch } from '@elastic/eui';
import { StyleAccordion } from '../style_panel/style_accordion';
import { SunburstChartStyle } from './sunburst_vis_config';

interface SunburstExclusiveVisOptionsProps {
  styles: SunburstChartStyle['exclusive'];
  onChange: (styles: SunburstChartStyle['exclusive']) => void;
}

export const SunburstExclusiveVisOptions = ({
  styles,
  onChange,
}: SunburstExclusiveVisOptionsProps) => {
  return (
    <StyleAccordion
      data-test-subj="sunburstExclusivePanel"
      id="sunburstSection"
      accordionLabel={i18n.translate('explore.stylePanel.tabs.sunburst', {
        defaultMessage: 'Sunburst',
      })}
      initialIsOpen={true}
    >
      <EuiFormRow>
        <EuiSwitch
          compressed
          label={i18n.translate('explore.vis.sunburst.decalPatterns', {
            defaultMessage: 'Decal patterns',
          })}
          checked={styles.showDecal}
          onChange={(event) => onChange({ ...styles, showDecal: event.target.checked })}
          data-test-subj="sunburstDecalPatternsSwitch"
        />
      </EuiFormRow>
      <EuiFormRow>
        <EuiSwitch
          compressed
          label={i18n.translate('explore.vis.sunburst.showLabels', {
            defaultMessage: 'Show labels',
          })}
          checked={styles.showLabels}
          onChange={(event) => onChange({ ...styles, showLabels: event.target.checked })}
          data-test-subj="sunburstShowLabelsSwitch"
        />
      </EuiFormRow>
    </StyleAccordion>
  );
};
