import assert from 'node:assert/strict';
import { test } from 'node:test';
import { apply } from '../index.js';
import { createCostState, foldCostEvent } from '../pricing.js';

test('host registers a strict tokenCost projection and validates its per-turn view', async () => {
  let definition;
  const ctx = {
    sessionProjections: {
      async register(value) {
        definition = value;
        return { dispose: async () => {} };
      },
    },
  };
  await apply(ctx, {});
  assert.equal(definition.key, 'tokenCost');
  assert.equal(definition.stateVersion, 2);
  assert.equal(definition.wire.summary, false);
  assert.deepEqual(definition.init(), createCostState());

  let state = definition.init();
  state = foldCostEvent(state, {
    type: 'request/header', seq: 1, time: 1797382450000,
    data: { header: { config: { provider: 'deepseek-official', model: 'deepseek-flash' } } },
  });
  state = foldCostEvent(state, {
    type: 'assistant/message', seq: 2, time: 1797382450000,
    data: {
      turn: 1, step: 1,
      usage: { inputTokens: 1_000_000, cacheReadTokens: 2_000_000, cacheWriteTokens: 0, outputTokens: 300_000 },
      message: { source: { kind: 'model', provider: 'deepseek-official', model: 'deepseek-flash' } },
      stream: [],
    },
  });

  assert.doesNotThrow(() => definition.stateSchema.parse(state));
  const view = definition.wire.view(state);
  assert.equal(view.turns.length, 1);
  assert.equal(view.turns[0].callCount, 1);
  // (1M * 1 + 2M * 0.02 + 0.3M * 4) / 1M = 2.24 CNY.
  assert.equal(view.turns[0].cost, 2.24);
  assert.equal(view.totalCost, 2.24);
  assert.equal(view.totalTokens, 3_300_000);
  assert.doesNotThrow(() => definition.wire.viewSchema.parse(view));
  assert.strictEqual(definition.wire.view(state), view, 'same state reuses its view');
});

test('host rejects corrupted checkpoint state and old wire shapes via zod', async () => {
  let definition;
  await apply({ sessionProjections: { async register(value) { definition = value; } } }, { currency: 'USD' });
  assert.equal(definition.stateSchema.safeParse({ entries: [] }).success, false);
  assert.equal(definition.stateSchema.safeParse({ ...createCostState(), extra: true }).success, false);
  assert.equal(definition.wire.viewSchema.safeParse({
    currency: 'USD', totalCost: 0, unpricedCalls: 0, totalTokens: 0, turns: [],
  }).success, true);
  assert.equal(definition.wire.viewSchema.safeParse({
    currency: 'USD', totalCost: 0, unpricedCalls: 0, totalTokens: 0, calls: [],
  }).success, false);
});

test('host prices a deepseek-account flash session via the model fallback', async () => {
  let definition;
  await apply({ sessionProjections: { async register(value) { definition = value; } } }, {});
  let state = definition.init();
  state = foldCostEvent(state, {
    type: 'request/header', seq: 1, time: 1797382450000,
    data: { header: { config: { provider: 'deepseek-account', model: 'deepseek-flash' } } },
  });
  state = foldCostEvent(state, {
    type: 'assistant/message', seq: 2, time: 1797382450000,
    data: {
      turn: 1, step: 1,
      usage: { inputTokens: 1_000_000, cacheReadTokens: 1_000_000, cacheWriteTokens: 0, outputTokens: 1_000_000 },
      message: { source: { kind: 'model', provider: 'deepseek-account', model: 'deepseek-flash' } },
      stream: [],
    },
  });
  const view = definition.wire.view(state);
  assert.equal(view.unpricedCalls, 0);
  assert.equal(view.turns[0].cost, 5.02);
  assert.doesNotThrow(() => definition.wire.viewSchema.parse(view));
});
