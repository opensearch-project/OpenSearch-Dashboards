/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { i18n } from '@osd/i18n';
import { EuiBadge, EuiToolTip } from '@elastic/eui';
import { EuiIconType } from '@elastic/eui/src/components/icon/icon';
import { BuiltInDatasetFeature, Filter, Query } from '../../../../data/public';
import { IEmbeddable, isErrorEmbeddable } from '../../../../embeddable/public';
import { ActionByType } from '../../../../ui_actions/public';
import { reactToUiComponent } from '../../../../opensearch_dashboards_react/public';
import { DASHBOARD_CONTAINER_TYPE } from '../embeddable';

export const ACTION_NOT_APPLIED_NOTIFICATION = 'ACTION_NOT_APPLIED_NOTIFICATION';

export interface NotAppliedNotificationActionContext {
  embeddable: IEmbeddable;
}

/** A dashboard input that the panel doesn't apply, with why. */
export interface NotAppliedInput {
  featureId: string;
  /** The input's name, capitalized, e.g. "Filters". */
  label: string;
  /** The input's name inside a sentence, e.g. "filters". */
  inSentence: string;
  reason: string;
}

interface DashboardInputDefinition {
  featureId: BuiltInDatasetFeature;
  label: () => string;
  inSentence: () => string;
  /** Whether the dashboard sets the input, so a panel that ignores it differs from one that doesn't. */
  inUse: (input: { query?: Query; filters?: Filter[] }) => boolean;
}

const isQuerySet = (query?: Query) =>
  typeof query?.query === 'string' ? query.query.trim() !== '' : !!query?.query;

/** The dashboard inputs a panel can report it doesn't apply, in the order the marker lists them. */
const DASHBOARD_INPUTS: DashboardInputDefinition[] = [
  {
    featureId: 'dashboard.queryBar',
    label: () => i18n.translate('dashboard.panel.notApplied.query', { defaultMessage: 'Query' }),
    inSentence: () =>
      i18n.translate('dashboard.panel.notApplied.queryInSentence', { defaultMessage: 'query' }),
    inUse: ({ query }) => isQuerySet(query),
  },
  {
    featureId: 'dashboard.filters',
    label: () =>
      i18n.translate('dashboard.panel.notApplied.filters', { defaultMessage: 'Filters' }),
    inSentence: () =>
      i18n.translate('dashboard.panel.notApplied.filtersInSentence', {
        defaultMessage: 'filters',
      }),
    inUse: ({ filters }) => (filters ?? []).some((filter) => !filter.meta?.disabled),
  },
];

/**
 * The dashboard inputs in use that the panel doesn't apply (`EmbeddableOutput
 * .unsupportedFeatures`). Empty outside a dashboard, and for a panel that applies every input.
 */
export const getNotAppliedInputs = (embeddable: IEmbeddable): NotAppliedInput[] => {
  const dashboard = embeddable.parent;
  if (!dashboard || dashboard.type !== DASHBOARD_CONTAINER_TYPE || isErrorEmbeddable(embeddable)) {
    return [];
  }
  const unsupported = embeddable.getOutput().unsupportedFeatures ?? {};
  const dashboardInput = dashboard.getInput() as { query?: Query; filters?: Filter[] };
  return DASHBOARD_INPUTS.filter(
    ({ featureId, inUse }) => unsupported[featureId] && inUse(dashboardInput)
  ).map(({ featureId, label, inSentence }) => ({
    featureId,
    label: label(),
    inSentence: inSentence(),
    reason: unsupported[featureId].reason,
  }));
};

/** "Filters not applied", "Query and filters not applied", "3 dashboard settings not applied". */
export const getNotAppliedLabel = (inputs: NotAppliedInput[]): string => {
  if (inputs.length === 1) {
    return i18n.translate('dashboard.panel.notApplied.labelOne', {
      defaultMessage: '{input} not applied',
      values: { input: inputs[0].label },
    });
  }
  if (inputs.length === 2) {
    return i18n.translate('dashboard.panel.notApplied.labelTwo', {
      defaultMessage: '{first} and {second} not applied',
      values: { first: inputs[0].label, second: inputs[1].inSentence },
    });
  }
  return i18n.translate('dashboard.panel.notApplied.labelMany', {
    defaultMessage: '{count} dashboard settings not applied',
    values: { count: inputs.length },
  });
};

const NotAppliedMarker = ({ inputs }: { inputs: NotAppliedInput[] }) => {
  const label = getNotAppliedLabel(inputs);
  const content =
    inputs.length === 1
      ? inputs[0].reason
      : inputs.map(({ featureId, label: inputLabel, reason }) => (
          <div key={featureId}>{`${inputLabel}: ${reason}`}</div>
        ));
  return (
    <EuiToolTip position="top" delay="regular" content={content}>
      <EuiBadge
        data-test-subj={`embeddablePanelNotification-${ACTION_NOT_APPLIED_NOTIFICATION}`}
        color="hollow"
        iconType="filter"
        tabIndex={0}
        style={{ marginTop: '2px', marginRight: '4px' }}
      >
        {label}
      </EuiBadge>
    </EuiToolTip>
  );
};

/**
 * A panel notification that shows which dashboard inputs in use the panel doesn't apply, with
 * why, instead of the panel silently ignoring them. It reads `EmbeddableOutput
 * .unsupportedFeatures`, so it works for every embeddable type.
 */
export class NotAppliedNotificationAction implements ActionByType<
  typeof ACTION_NOT_APPLIED_NOTIFICATION
> {
  public readonly id = ACTION_NOT_APPLIED_NOTIFICATION;
  public readonly type = ACTION_NOT_APPLIED_NOTIFICATION;
  public readonly order = 2;

  public readonly MenuItem = reactToUiComponent(
    ({ context }: { context: NotAppliedNotificationActionContext }) => (
      <NotAppliedMarker inputs={getNotAppliedInputs(context.embeddable)} />
    )
  );

  public getDisplayName({ embeddable }: NotAppliedNotificationActionContext) {
    return getNotAppliedLabel(getNotAppliedInputs(embeddable));
  }

  public getIconType(): EuiIconType {
    return 'filter';
  }

  public isCompatible = async ({ embeddable }: NotAppliedNotificationActionContext) =>
    getNotAppliedInputs(embeddable).length > 0;

  public execute = async () => {};
}
