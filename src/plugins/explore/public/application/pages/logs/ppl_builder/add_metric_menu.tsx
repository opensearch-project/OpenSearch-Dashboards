/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo } from 'react';
import { i18n } from '@osd/i18n';
import { EuiButtonEmpty, EuiButtonIcon, EuiToolTip } from '@elastic/eui';
import { AggFn, Aggregation } from './types';
import { ProfileMeasure } from './profile';
import { missingFieldsTooltip } from './profile_controls';
import { aggregationsFor, useVisualBuilder } from './visual_builder_language';
import { SearchPopoverMenu, SearchMenuOption } from './search_popover_menu';

interface AddMetricMenuProps {
  onAdd: (fn: AggFn) => void;
  /** A profile's curated metrics, offered in place of the language's aggregation list. */
  measures?: Array<ProfileMeasure & { missingFields?: string[] }>;
  onAddMeasure?: (agg: Partial<Aggregation>) => void;
  hasMetrics?: boolean;
  dataTestSubj?: string;
}

export const AddMetricMenu: React.FC<AddMetricMenuProps> = ({
  onAdd,
  measures,
  onAddMeasure,
  hasMetrics,
  dataTestSubj,
}) => {
  const addMetricLabel = i18n.translate('explore.pplBuilder.addMetric', {
    defaultMessage: 'Add aggregation',
  });

  const language = useVisualBuilder();
  const options = useMemo<SearchMenuOption[]>(() => {
    const general = aggregationsFor(language).map((agg) => ({
      key: measures ? `custom-${agg.id}` : agg.id,
      label: agg.label,
      description: agg.description,
      filterText: agg.label,
      group: measures
        ? i18n.translate('explore.pplBuilder.customAggregation', {
            defaultMessage: 'Custom aggregation',
          })
        : undefined,
      onSelect: () => onAdd(agg.id),
      dataTestSubj: `pplBuilderAddAggregationOption-${measures ? 'custom-' : ''}${agg.id}`,
    }));
    if (!measures || !onAddMeasure) return general;
    const curated = measures.map((measure) => {
      const unavailable = !!measure.missingFields?.length;
      return {
        key: measure.id,
        label: measure.label,
        description: measure.description,
        filterText: measure.label,
        group: i18n.translate('explore.pplBuilder.metricsGroup', { defaultMessage: 'Metrics' }),
        disabled: unavailable,
        tooltip: unavailable ? missingFieldsTooltip(measure.missingFields ?? []) : undefined,
        onSelect: () => onAddMeasure(measure.agg),
        dataTestSubj: `pplBuilderAddAggregationOption-${measure.id}`,
      };
    });
    return [...curated, ...general];
  }, [onAdd, language, measures, onAddMeasure]);

  return (
    <SearchPopoverMenu
      options={options}
      title={i18n.translate('explore.pplBuilder.measureTitle', { defaultMessage: 'Measure' })}
      searchPlaceholder={i18n.translate('explore.pplBuilder.searchAggregations', {
        defaultMessage: 'Search aggregations…',
      })}
      emptyMessage={i18n.translate('explore.pplBuilder.noMatchingAggregation', {
        defaultMessage: 'No matching aggregation',
      })}
      searchDataTestSubj={dataTestSubj ? `${dataTestSubj}-search` : undefined}
      trigger={(toggle) => ({
        anchor: hasMetrics ? (
          <EuiToolTip content={addMetricLabel} position="top">
            <EuiButtonIcon
              className="plqIconBtn plqIconBtn--ghost"
              iconType="plus"
              color="text"
              size="s"
              aria-label={addMetricLabel}
              onClick={toggle}
              data-test-subj={dataTestSubj}
            />
          </EuiToolTip>
        ) : (
          <EuiButtonEmpty
            size="xs"
            iconType="plus"
            className="plqGhostAdd"
            onClick={toggle}
            data-test-subj={dataTestSubj}
          >
            {addMetricLabel}
          </EuiButtonEmpty>
        ),
      })}
    />
  );
};
