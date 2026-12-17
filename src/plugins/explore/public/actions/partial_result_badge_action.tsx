/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { i18n } from '@osd/i18n';
import { EuiIconType } from '@elastic/eui/src/components/icon/icon';
import { EmbeddableContext } from '../../../embeddable/public';
import { Action, ActionExecutionContext } from '../../../ui_actions/public';
import { reactToUiComponent } from '../../../opensearch_dashboards_react/public';
import {
  PartialResultIcon,
  hasPartialResult,
} from '../components/data_table/query_warnings_callout';
import { EXPLORE_EMBEDDABLE_TYPE } from '../embeddable/constants';
import { ExploreOutput } from '../embeddable/types';

export const PARTIAL_RESULT_BADGE_ACTION = 'EXPLORE_PARTIAL_RESULT_BADGE_ACTION';

declare module '../../../ui_actions/public' {
  export interface ActionContextMapping {
    [PARTIAL_RESULT_BADGE_ACTION]: EmbeddableContext;
  }
}

const warningsOf = ({ embeddable }: EmbeddableContext) =>
  (embeddable.getOutput() as Partial<ExploreOutput>).warnings;

/**
/**
 * Marks an Explore panel whose last query came back partial with the small warning icon next to
 * the panel title.
 */
export class PartialResultBadgeAction implements Action<EmbeddableContext> {
  public readonly type = PARTIAL_RESULT_BADGE_ACTION;
  public readonly id = PARTIAL_RESULT_BADGE_ACTION;

  public readonly MenuItem = reactToUiComponent<{
    context: ActionExecutionContext<EmbeddableContext>;
  }>(({ context }) => (
    <span
      style={{
        display: 'inline-flex',
        marginLeft: -8, // = -$euiSizeS: takes back .embPanel__titleInner's 8px padding
      }}
    >
      <PartialResultIcon warnings={warningsOf(context)} />
    </span>
  ));

  public getDisplayName() {
    return i18n.translate('explore.actions.partialResultBadge.displayName', {
      defaultMessage: 'Partial results',
    });
  }

  public getIconType(): EuiIconType {
    return 'alert';
  }

  public async isCompatible(context: EmbeddableContext) {
    return (
      context.embeddable.type === EXPLORE_EMBEDDABLE_TYPE && hasPartialResult(warningsOf(context))
    );
  }

  public async execute() {}
}
