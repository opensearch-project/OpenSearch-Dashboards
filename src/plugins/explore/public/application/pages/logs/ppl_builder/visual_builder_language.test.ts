/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { ExploreFlavor } from '../../../../../common';
import {
  SourceTypeRegistryService,
  setSourceTypeRegistry,
} from '../../../../services/source_type_registry';
import type { SourceTypeVisualBuilder } from '../../../../services/source_type_registry';
import { AGG_FUNCTIONS } from './operations';
import { OPERATOR_DEFS, operatorsForFieldType } from './where_operators';
import { emptyState } from './types';
import {
  aggregationsFor,
  filterOperatorsFor,
  pplVisualBuilder,
  resolveVisualBuilder,
} from './visual_builder_language';

const translation: SourceTypeVisualBuilder = {
  build: () => '',
  parse: () => ({ canBuild: false, state: emptyState() }),
  aggregationColumn: () => null,
  filterText: () => null,
};

describe('visual builder languages', () => {
  afterEach(() => setSourceTypeRegistry(new SourceTypeRegistryService()));

  describe('resolveVisualBuilder', () => {
    beforeEach(() => {
      const registry = new SourceTypeRegistryService();
      registry.register({
        id: 'fake',
        label: 'Fake',
        datasetTypes: ['FAKE'],
        flavors: [ExploreFlavor.Logs],
        resolveDefaultDataset: async () => undefined,
        languageSettings: {
          OwnQL: { visualBuilder: translation },
          CodeQL: {},
          PPL: { supportsVisualBuilder: true },
        },
      });
      setSourceTypeRegistry(registry);
    });

    it('uses PPL for the built-in languages', () => {
      expect(resolveVisualBuilder('PPL', { type: 'INDEX_PATTERN' })).toBe(pplVisualBuilder);
    });

    it("uses a source's own translation for its language", () => {
      expect(resolveVisualBuilder('OwnQL', { type: 'FAKE' })).toBe(translation);
    });

    it('uses PPL for a source language that opts into the builder without a translation', () => {
      expect(resolveVisualBuilder('PPL', { type: 'FAKE' })).toBe(pplVisualBuilder);
    });

    it('offers no builder for a code-only language', () => {
      expect(resolveVisualBuilder('CodeQL', { type: 'FAKE' })).toBeUndefined();
    });
  });

  it('lists all aggregations and operators unless the language narrows them', () => {
    expect(aggregationsFor(translation)).toEqual(AGG_FUNCTIONS);
    expect(filterOperatorsFor(translation)).toEqual(OPERATOR_DEFS.filter((def) => !def.optIn));
  });

  it('leaves opt-in operators out of the default field-type list', () => {
    expect(operatorsForFieldType('string').map((def) => def.value)).not.toContain('matches');
    expect(operatorsForFieldType(undefined).map((def) => def.value)).not.toContain('matches');
  });

  it('offers an opt-in operator (matches) only to a language that lists it', () => {
    expect(filterOperatorsFor(translation).map((def) => def.value)).not.toContain('matches');
    expect(filterOperatorsFor(pplVisualBuilder).map((def) => def.value)).not.toContain('matches');
    const listing = {
      ...translation,
      filterOperators: ['is', 'matches'],
    } as SourceTypeVisualBuilder;
    expect(filterOperatorsFor(listing).map((def) => def.value)).toEqual(['is', 'matches']);
  });

  it("keeps Explore's menu order for a narrowed list", () => {
    const narrowed = {
      ...translation,
      aggregations: ['max', 'count'],
      filterOperators: ['exists', 'is'],
    } as SourceTypeVisualBuilder;
    expect(aggregationsFor(narrowed).map((def) => def.id)).toEqual(['count', 'max']);
    expect(filterOperatorsFor(narrowed).map((def) => def.value)).toEqual(['is', 'exists']);
  });

  it('writes several PPL filters as one condition joined with AND, and none as null', () => {
    const filtersText = (
      filters: Parameters<NonNullable<typeof pplVisualBuilder.filtersText>>[0]
    ) => pplVisualBuilder.filtersText?.(filters);
    expect(
      filtersText([
        { id: 'a', field: 'service', operator: 'is', values: ['web'] },
        { id: 'b', field: 'status', operator: 'exists', values: [] },
        { id: 'c', field: 'unfinished', operator: 'is', values: [] },
      ])
    ).toBe("`service` = 'web' AND ISNOTNULL(`status`)");
    expect(filtersText([{ id: 'c', field: 'x', operator: 'is', values: [] }])).toBeNull();
  });

  it('describes a PPL filter as its where command, and an unfinished one as null', () => {
    expect(
      pplVisualBuilder.filterText({ id: 'f', field: 'service', operator: 'is', values: ['web'] })
    ).toBe("where `service` = 'web'");
    expect(
      pplVisualBuilder.filterText({ id: 'f', field: 'service', operator: 'is', values: [] })
    ).toBeNull();
  });
});
