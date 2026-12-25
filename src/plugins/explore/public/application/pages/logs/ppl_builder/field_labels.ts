/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { createContext, useContext } from 'react';

/** The label a field is shown with. The field's own name when nothing curated names it. */
export type FieldLabeler = (field: string) => string;

const rawName: FieldLabeler = (field) => field;

/** Lets a builder profile show OTel paths as plain names ("Model" for gen_ai.request.model). */
export const FieldLabelContext = createContext<FieldLabeler>(rawName);

export const useFieldLabel = (): FieldLabeler => useContext(FieldLabelContext);

export const createFieldLabeler = (labels?: Record<string, string>): FieldLabeler =>
  labels ? (field) => labels[field] ?? field : rawName;

/** The label a profile gives the measure that produces a result column, by the column's alias. */
export const MeasureLabelContext = createContext<Record<string, string>>({});

export const useMeasureLabels = () => useContext(MeasureLabelContext);

/** Fields holding a duration in nanoseconds, whose filters take `500ms` / `2s`. */
export const DurationFieldsContext = createContext<ReadonlySet<string>>(new Set());

export const useDurationFields = () => useContext(DurationFieldsContext);
