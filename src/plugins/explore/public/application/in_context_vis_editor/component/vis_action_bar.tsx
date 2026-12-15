/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { i18n } from '@osd/i18n';
import { EuiFlexGroup, EuiFlexItem, EuiSwitch, EuiToolTip } from '@elastic/eui';
import { useObservable } from 'react-use';
import { SaveVisButton } from './save_vis_button';
import { useVisualizationBuilder } from '../hooks/use_visualization_builder';
import { useQueryBuilderState } from '../hooks/use_query_builder_state';
import {
  PartialResultIcon,
  hasPartialResult,
} from '../../../components/data_table/query_warnings_callout';
// import { QueryWarning } from '../../utils/state_management/slices';

export const VisActionBar = () => {
  const { visualizationBuilderForEditor: visualizationBuilder } = useVisualizationBuilder();
  const visConfig = useObservable(visualizationBuilder.visConfig$);
  const showRawTable = useObservable(visualizationBuilder.showRawTable$);
  const { queryBuilder } = useQueryBuilderState();
  const resultState = useObservable(queryBuilder.resultState$, undefined);
  const warnings = resultState?.warnings;

  const hasSelectionMapping = Object.keys(visConfig?.axesMapping ?? {}).length !== 0;
  const isNonTableChart = !!visConfig?.type && visConfig.type !== 'table' && hasSelectionMapping;

  return (
    <EuiFlexGroup
      direction="row"
      gutterSize="none"
      justifyContent="spaceBetween"
      alignItems="center"
    >
      <EuiFlexItem>
        <EuiFlexGroup gutterSize="s" alignItems="center" responsive={false}>
          <EuiFlexItem grow={false}>
            <EuiToolTip
              content={i18n.translate('explore.discover.showRawDataTooltip', {
                defaultMessage: 'View raw data table for this visualization',
              })}
            >
              <EuiSwitch
                label={i18n.translate('explore.discover.showRawData', {
                  defaultMessage: 'Show raw data',
                })}
                disabled={!isNonTableChart}
                checked={!!showRawTable}
                onChange={(e) => visualizationBuilder.setShowRawTable(e.target.checked)}
                data-test-subj="exploreShowRawDataSwitch"
              />
            </EuiToolTip>
          </EuiFlexItem>
          {hasPartialResult(warnings) && (
            <EuiFlexItem grow={false}>
              <PartialResultIcon warnings={warnings} />
            </EuiFlexItem>
          )}
        </EuiFlexGroup>
      </EuiFlexItem>

      <EuiFlexItem>
        <SaveVisButton />
      </EuiFlexItem>
    </EuiFlexGroup>
  );
};
