/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  getCategoryMeta,
  getOperationNamesForCategory,
  getSpanCategory,
} from '../../services/span_categorization';
import { AGENT_TRACES_PROFILE } from './agent_traces_profile';

// The pure helpers Explore exports for building a profile are exercised in Explore's own tests;
// here they stand in as they are.
jest.mock('../../../../explore/public', () => {
  const real = jest.requireActual('../../../../explore/public/application/pages/logs/ppl_builder');
  return {
    errorRateMeasure: real.errorRateMeasure,
    latencyMeasure: real.latencyMeasure,
    spanKindScopes: real.spanKindScopes,
    HTTP_STATUS: real.HTTP_STATUS,
    ROOT_SPANS_TOGGLE: real.ROOT_SPANS_TOGGLE,
    spanKindValues: real.spanKindValues,
  };
});

describe('AGENT_TRACES_PROFILE', () => {
  it('has a scope for every kind of span the Kind column tells apart, made of the same operations', () => {
    const scopeIds = AGENT_TRACES_PROFILE.scopes.map((scope) => scope.id);
    expect(scopeIds).toEqual(['all', 'agent', 'llm', 'tool', 'embeddings', 'retrieval']);
    (['AGENT', 'LLM', 'TOOL', 'EMBEDDINGS', 'RETRIEVAL'] as const).forEach((category) => {
      const scope = AGENT_TRACES_PROFILE.scopes.find((s) => s.id === category.toLowerCase());
      expect(scope?.filters[0].values).toEqual(getOperationNamesForCategory(category));
      // Every operation in the scope is one the Kind column puts in that category.
      scope?.filters[0].values.forEach((operation) => {
        expect(getSpanCategory({ kind: operation })).toBe(category);
      });
      expect(scope?.label.toLowerCase()).toBe(getCategoryMeta(category).label.toLowerCase());
    });
  });

  it('keeps every scope across a Builder -> Code -> Builder round trip, even one with a single operation', () => {
    const builder = jest.requireActual(
      '../../../../explore/public/application/pages/logs/ppl_builder'
    );
    const profile = jest.requireActual(
      '../../../../explore/public/application/pages/logs/ppl_builder/profile'
    );
    [AGENT_TRACES_PROFILE.scopes, AGENT_TRACES_PROFILE.secondaryScopes!.scopes].forEach((scopes) =>
      scopes.forEach((scope) => {
        const filters = profile.applyScope(scopes, [], scope.id);
        const reparsed = builder.parsePPL(builder.buildPPL({ ...builder.emptyState(), filters }));
        expect(reparsed.canBuild).toBe(true);
        expect(profile.activeScopeId(scopes, reparsed.state.filters)).toBe(scope.id);
        // Picking another scope takes this one out instead of stacking a second condition.
        const other = scopes.find(
          (candidate) => candidate.id !== scope.id && candidate.filters.length
        );
        if (other && scope.filters.length) {
          const next = profile.applyScope(scopes, reparsed.state.filters, other.id);
          expect(profile.activeScopeId(scopes, next)).toBe(other.id);
          expect(next).toHaveLength(other.filters.length);
        }
      })
    );
  });

  it('offers the span kind as a second row under the operation', () => {
    expect(AGENT_TRACES_PROFILE.scopeLabel).toBe('AI operation');
    expect(AGENT_TRACES_PROFILE.secondaryScopes?.label).toBe('Span kind');
    expect(AGENT_TRACES_PROFILE.secondaryScopes?.scopes.map((scope) => scope.id)).toEqual([
      'all',
      'server',
      'client',
      'producer',
      'consumer',
      'internal',
    ]);
  });

  it('keeps embeddings apart from retrieval, as the Kind column does', () => {
    const embeddings = AGENT_TRACES_PROFILE.scopes.find((scope) => scope.id === 'embeddings');
    const retrieval = AGENT_TRACES_PROFILE.scopes.find((scope) => scope.id === 'retrieval');
    expect(embeddings?.filters[0].values).toEqual(['embeddings']);
    expect(retrieval?.filters[0].values).not.toContain('embeddings');
  });

  it('asks only for provider errors on the spans that call a provider, not the agent itself', () => {
    const provider = AGENT_TRACES_PROFILE.filterPresets.find((p) => p.id === 'providerErrors4xx');
    // It narrows through the Span kind row's Client choice, not a kind condition of its own that
    // would stack on whatever that row already has.
    expect(provider?.scopeId).toBe('client');
    expect(AGENT_TRACES_PROFILE.secondaryScopes?.scopes.map((scope) => scope.id)).toContain(
      'client'
    );
    expect(provider?.conditions).toHaveLength(1);
    expect(provider?.conditions[0]).toMatchObject({ anyName: true, values: ['400', '500'] });
  });

  it('does not offer a group by that has a value per conversation', () => {
    expect(AGENT_TRACES_PROFILE.groupBySuggestions).not.toContain(
      'attributes.gen_ai.conversation.id'
    );
  });

  it('groups by the model that answered as well as the one asked for', () => {
    expect(AGENT_TRACES_PROFILE.groupBySuggestions).toEqual(
      expect.arrayContaining([
        'attributes.gen_ai.request.model',
        'attributes.gen_ai.response.model',
      ])
    );
    expect(AGENT_TRACES_PROFILE.fieldLabels['attributes.gen_ai.response.model']).toBe(
      'Response model'
    );
  });

  it('offers high token usage as an editable threshold', () => {
    const high = AGENT_TRACES_PROFILE.filterPresets.find((p) => p.id === 'highTokenUsage');
    expect(high?.conditions[0]).toMatchObject({
      field: 'attributes.gen_ai.usage.input_tokens',
      operator: 'is_between',
      values: ['10000', ''],
    });
  });

  it('measures total tokens as input plus output, tolerating a span with only one', () => {
    const total = AGENT_TRACES_PROFILE.measures.find((m) => m.id === 'totalTokens');
    expect(total?.agg.alias).toBe('total_tokens');
    expect(total?.agg.derive?.expression).toContain(
      'coalesce(`attributes.gen_ai.usage.input_tokens`, 0)'
    );
    expect(total?.agg.derive?.expression).toContain(
      'coalesce(`attributes.gen_ai.usage.output_tokens`, 0)'
    );
  });

  it('reports latency in milliseconds and an error rate, as Explore Traces does', () => {
    const ids = AGENT_TRACES_PROFILE.measures.map((m) => m.id);
    expect(ids).toEqual(expect.arrayContaining(['errorRate', 'avgLatency', 'p95Latency']));
    expect(AGENT_TRACES_PROFILE.measures.find((m) => m.id === 'p95Latency')?.agg.alias).toBe(
      'p95_latency_ms'
    );
  });

  it('takes durations in a unit people use', () => {
    expect(AGENT_TRACES_PROFILE.durationFields).toEqual(['durationInNanos']);
  });

  describe('the quick filters for the agent failures people look for first', () => {
    const preset = (id: string) => AGENT_TRACES_PROFILE.filterPresets.find((p) => p.id === id);
    const scopeIds = [
      ...AGENT_TRACES_PROFILE.scopes,
      ...(AGENT_TRACES_PROFILE.secondaryScopes?.scopes ?? []),
    ].map((scope) => scope.id);

    it.each([
      ['failedToolCalls', 'tool'],
      ['failedModelCalls', 'llm'],
      ['rateLimited', 'client'],
    ])('%s narrows through the %s row of the builder, which exists', (id, scope) => {
      expect(preset(id)?.scopeId).toBe(scope);
      expect(scopeIds).toContain(scope);
    });

    it('fails on an error status, and rate limiting is HTTP 429 under either name', () => {
      expect(preset('failedToolCalls')?.conditions).toEqual([
        { field: 'status.code', operator: 'is', values: ['2'] },
      ]);
      expect(preset('rateLimited')?.conditions[0]).toMatchObject({
        operator: 'is',
        values: ['429'],
        anyName: true,
      });
    });

    it('catches a truncated answer by its finish reason', () => {
      expect(preset('cutOffByLength')?.conditions).toEqual([
        {
          field: 'attributes.gen_ai.response.finish_reasons',
          operator: 'is',
          values: ['length'],
        },
      ]);
    });
  });

  it('pins the agent and the model, as dropdowns of the values the data has', () => {
    expect(AGENT_TRACES_PROFILE.pinnedFilters?.map((pinned) => [pinned.id, pinned.field])).toEqual([
      ['agent', 'attributes.gen_ai.agent.name'],
      ['model', 'attributes.gen_ai.request.model'],
    ]);
    // No fixed choices: the dropdown lists what the data holds.
    expect(AGENT_TRACES_PROFILE.pinnedFilters?.every((pinned) => !pinned.options)).toBe(true);
  });
});
