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

import {
  VISUALIZE_FIELD_TRIGGER,
  VISUALIZE_GEO_FIELD_TRIGGER,
  visualizeFieldTrigger,
  visualizeGeoFieldTrigger,
} from '../../../../../../ui_actions/public';
import { getUiActions } from '../../../../opensearch_dashboards_services';
import { IndexPattern, IndexPatternField, OSD_FIELD_TYPES } from '../../../../../../data/public';

/**
 * Returns the field to visualize `field` with: the field itself, or, when it is not visualizable,
 * its visualizable multi-field (e.g. `message.keyword` for a `text` field `message`).
 */
export function getVisualizeField(field: IndexPatternField, indexPattern: IndexPattern) {
  if (field.visualizable) return field;
  return (
    indexPattern.fields
      .getAll()
      .find((f) => f.subType?.multi?.parent === field.name && f.visualizable) ?? field
  );
}

function getTriggerConstant(type: string) {
  return type === OSD_FIELD_TYPES.GEO_POINT || type === OSD_FIELD_TYPES.GEO_SHAPE
    ? VISUALIZE_GEO_FIELD_TRIGGER
    : VISUALIZE_FIELD_TRIGGER;
}

function getTrigger(type: string) {
  return type === OSD_FIELD_TYPES.GEO_POINT || type === OSD_FIELD_TYPES.GEO_SHAPE
    ? visualizeGeoFieldTrigger
    : visualizeFieldTrigger;
}

async function getCompatibleActions(
  fieldName: string,
  indexPatternId: string,
  contextualFields: string[],
  trigger: typeof VISUALIZE_FIELD_TRIGGER | typeof VISUALIZE_GEO_FIELD_TRIGGER
) {
  const compatibleActions = await getUiActions().getTriggerCompatibleActions(trigger, {
    indexPatternId,
    fieldName,
    contextualFields,
  });
  return compatibleActions;
}

export async function getVisualizeHref(
  field: IndexPatternField,
  indexPatternId: string | undefined,
  contextualFields: string[]
) {
  if (!indexPatternId) return undefined;
  const triggerOptions = {
    indexPatternId,
    fieldName: field.name,
    contextualFields,
    trigger: getTrigger(field.type),
  };
  const compatibleActions = await getCompatibleActions(
    field.name,
    indexPatternId,
    contextualFields,
    getTriggerConstant(field.type)
  );
  // enable the link only if only one action is registered
  return compatibleActions.length === 1
    ? compatibleActions[0].getHref?.(triggerOptions)
    : undefined;
}

export function triggerVisualizeActions(
  field: IndexPatternField,
  indexPatternId: string | undefined,
  contextualFields: string[]
) {
  if (!indexPatternId) return;
  const trigger = getTriggerConstant(field.type);
  const triggerOptions = {
    indexPatternId,
    fieldName: field.name,
    contextualFields,
  };
  getUiActions().getTrigger(trigger).exec(triggerOptions);
}

export async function isFieldVisualizable(
  field: IndexPatternField,
  indexPatternId: string | undefined,
  contextualFields: string[]
) {
  if (field.name === '_id' || !indexPatternId) {
    // for first condition you'd get a 'Fielddata access on the _id field is disallowed' error on OpenSearch side.
    return false;
  }
  const trigger = getTriggerConstant(field.type);
  const compatibleActions = await getCompatibleActions(
    field.name,
    indexPatternId,
    contextualFields,
    trigger
  );
  return compatibleActions.length > 0 && field.visualizable;
}
