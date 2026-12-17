import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  DEFAULT_HOLIDAYS_2026,
  PRICES_CHECKED_ON,
  buildCostView,
  createCostState,
  foldCostEvent,
  isPeakTime,
  resolvePricingConfig,
} from '../pricing.js';

const OFF_PEAK = Date.parse('2026-12-16T08:54:00+08:00'); // Wednesday
const PEAK = Date.parse('2026-12-16T09:00:00+08:00');

function at(localIso) {
  return Date.parse(`${localIso}+08:00`);
}

function headerEvent(seq, time, provider = 'deepseek-official', model = 'deepseek-flash') {
  return {
    type: 'request/header',
    seq,
    time,
    data: { header: { config: { provider, model } } },
  };
}

function makeUsage(inputTokens, outputTokens, cacheReadTokens = 0, cacheWriteTokens = 0) {
  return { inputTokens, outputTokens, cacheReadTokens, cacheWriteTokens };
}

function entry(turn, step, usage, {
  time = OFF_PEAK,
  provider = 'deepseek-official',
  model = 'deepseek-flash',
  seq,
} = {}) {
  return {
    seq: seq ?? turn * 100 + step,
    time,
    turn,
    step,
    provider,
    model,
    ...usage,
  };
}

function messageEvent(seq, time, {
  turn = 1, step = 1, sample = makeUsage(1000, 200),
  provider = 'deepseek-official', model = 'deepseek-flash',
  embedUsage = true, messageSource = true, stream = [],
} = {}) {
  return {
    type: 'assistant/message',
    seq,
    time,
    data: {
      turn,
      step,
      message: {
        role: 'assistant',
        source: messageSource ? { kind: 'model', provider, model } : undefined,
      },
      ...embedUsage ? { usage: sample } : {},
      stream,
    },
  };
}

function attemptEvent(seq, time, { turn = 1, step = 1, sample = makeUsage(1000, 200) } = {}) {
  return {
    type: 'assistant/attempt',
    seq,
    time,
    data: {
      turn,
      step,
      stream: sample === undefined ? [] : [{ type: 'chunk', time, chunk: { type: 'usage', usage: sample } }],
    },
  };
}

function retryStartedEvent(seq, time, turn = 1, step = 1) {
  return { type: 'llm/retry-started', seq, time, data: { turn, step, retry: 1, retryId: 'r1' } };
}

test('official pricing source date is recorded', () => {
  assert.equal(PRICES_CHECKED_ON, '2026-12-16');
  assert.equal(DEFAULT_HOLIDAYS_2026.length, 33);
});

test('peak windows use Beijing time with half-open boundaries', () => {
  assert.equal(isPeakTime(at('2026-12-16T08:59:59')), false);
  assert.equal(isPeakTime(at('2026-12-16T09:00:00')), true);
  assert.equal(isPeakTime(at('2026-12-16T11:59:59')), true);
  assert.equal(isPeakTime(at('2026-12-16T12:00:00')), false);
  assert.equal(isPeakTime(at('2026-12-16T13:59:59')), false);
  assert.equal(isPeakTime(at('2026-12-16T14:00:00')), true);
  assert.equal(isPeakTime(at('2026-12-16T17:59:59')), true);
  assert.equal(isPeakTime(at('2026-12-16T18:00:00')), false);
});

test('weekends, official holidays, and make-up weekend workdays are off-peak', () => {
  assert.equal(isPeakTime(at('2026-12-19T10:00:00')), false); // Saturday
  assert.equal(isPeakTime(at('2026-12-20T15:00:00')), false); // Sunday
  assert.equal(isPeakTime(at('2026-10-01T10:00:00')), false); // National Day, Thursday
  assert.equal(isPeakTime(at('2026-02-18T15:00:00')), false); // Spring Festival, Wednesday
  assert.equal(isPeakTime(at('2026-10-10T10:00:00')), false); // make-up working Saturday
  assert.equal(isPeakTime(at('2026-12-16T10:00:00')), true);
});

test('configured extra holidays switch a weekday window to off-peak', () => {
  const pricing = resolvePricingConfig({ holidays: ['2026-12-16'] });
  assert.equal(isPeakTime(at('2026-12-16T10:00:00'), pricing.holidays), false);
  assert.equal(isPeakTime(at('2026-12-17T10:00:00'), pricing.holidays), true);
});

test('real-world Flash steps aggregate into one turn rounded to cents', () => {
  const state = {
    entries: [
      entry(1, 1, makeUsage(15294, 142), { seq: 1 }),
      entry(1, 2, makeUsage(1190, 341, 15360), { time: OFF_PEAK + 1234, seq: 2 }),
    ],
  };
  const view = buildCostView(state);
  assert.deepEqual(view, {
    currency: 'CNY',
    totalCost: 0.02,
    totalTokens: 32327,
    unpricedCalls: 0,
    turns: [{
      turn: 1,
      firstTime: OFF_PEAK,
      lastTime: OFF_PEAK + 1234,
      callCount: 2,
      pricedCalls: 2,
      unpricedCalls: 0,
      models: ['deepseek-flash'],
      inputTokens: 16484,
      cacheReadTokens: 15360,
      cacheWriteTokens: 0,
      outputTokens: 483,
      cacheMissTokens: 16484,
      totalTokens: 32327,
      // Raw subtotal: 0.0187232 CNY -> 0.02.
      cost: 0.02,
    }],
  });
});

test('peak pricing doubles Flash and V4 Pro list prices in CNY', () => {
  const flash = buildCostView({
    entries: [entry(1, 1, makeUsage(15294, 142), { time: PEAK })],
  });
  // Raw 0.031724 -> 0.03.
  assert.equal(flash.totalCost, 0.03);
  assert.equal(flash.turns[0].cost, 0.03);

  const proOffPeak = buildCostView({
    entries: [entry(1, 1, makeUsage(1_000_000, 1_000_000, 1_000_000), {
      time: OFF_PEAK, model: 'deepseek-v4-pro',
    })],
  });
  assert.equal(proOffPeak.totalCost, 18.15);
  assert.equal(proOffPeak.turns[0].cost, 18.15);

  const proPeak = buildCostView({
    entries: [entry(1, 1, makeUsage(1_000_000, 1_000_000, 1_000_000), {
      time: PEAK, model: 'deepseek-v4-pro',
    })],
  });
  assert.equal(proPeak.totalCost, 36.3);
  assert.equal(proPeak.turns[0].cost, 36.3);
});

test('cache writes are charged at the miss rate and counted once in totals', () => {
  const view = buildCostView({
    entries: [entry(1, 1, makeUsage(100_000, 10_000, 20_000, 50_000))],
  });
  const turn = view.turns[0];
  assert.equal(turn.inputTokens, 100_000);
  assert.equal(turn.cacheWriteTokens, 50_000);
  assert.equal(turn.cacheReadTokens, 20_000);
  assert.equal(turn.cacheMissTokens, 150_000);
  assert.equal(turn.totalTokens, 180_000);
  // (150,000 * 1 + 20,000 * 0.02 + 10,000 * 4) / 1M = 0.1904 -> 0.19.
  assert.equal(turn.cost, 0.19);
  assert.equal(view.totalTokens, 180_000);
});

test('DeepSeek account and other provider routes use model-level fallback prices', () => {
  const state = {
    entries: [
      entry(1, 1, makeUsage(1_000_000, 1_000_000, 1_000_000), {
        provider: 'deepseek-account', model: 'deepseek-flash',
      }),
      entry(2, 1, makeUsage(1_000_000, 1_000_000, 1_000_000), {
        provider: 'deepseek-account', model: 'deepseek-v4-pro',
      }),
      entry(3, 1, makeUsage(1_000_000, 1_000_000, 1_000_000), {
        provider: 'custom-gateway', model: 'deepseek-flash',
      }),
      entry(4, 1, makeUsage(1_000_000, 1_000_000, 1_000_000), {
        provider: 'custom-gateway', model: 'mystery-model',
      }),
    ],
  };
  const view = buildCostView(state);
  assert.equal(view.unpricedCalls, 1);
  assert.equal(view.turns[0].cost, 5.02);
  assert.equal(view.turns[1].cost, 18.15);
  assert.equal(view.turns[2].cost, 5.02);
  assert.equal(view.turns[3].cost, null);
});

test('an exact provider/model price overrides the model-level fallback', () => {
  const state = {
    entries: [
      entry(1, 1, makeUsage(1_000_000, 1_000_000, 1_000_000), {
        provider: 'custom-gateway', model: 'deepseek-flash',
      }),
      entry(2, 1, makeUsage(1_000_000, 1_000_000, 1_000_000), {
        provider: 'deepseek-account', model: 'deepseek-flash',
      }),
    ],
  };
  const view = buildCostView(state, {
    prices: {
      // Bare model rule: applies to providers without an exact route price.
      'deepseek-flash': {
        offPeak: { cacheHit: 0, cacheMiss: 1, output: 1 },
        peak: { cacheHit: 0, cacheMiss: 1, output: 1 },
      },
      // Exact route rule wins for this provider.
      'custom-gateway/deepseek-flash': {
        offPeak: { cacheHit: 0.1, cacheMiss: 2, output: 8 },
        peak: { cacheHit: 0.1, cacheMiss: 2, output: 8 },
      },
    },
  });
  assert.equal(view.unpricedCalls, 0);
  assert.equal(view.turns[0].cost, 10.1);
  assert.equal(view.turns[1].cost, 2);
  assert.equal(view.totalCost, 12.1);
});

test('USD defaults are used when the configured currency is USD', () => {
  const offPeak = buildCostView({
    entries: [entry(1, 1, makeUsage(1_000_000, 1_000_000, 1_000_000))],
  }, { currency: 'USD' });
  assert.equal(offPeak.currency, 'USD');
  assert.equal(offPeak.turns[0].cost, 0.75); // raw 0.753

  const peak = buildCostView({
    entries: [entry(1, 1, makeUsage(1_000_000, 1_000_000, 1_000_000), { time: PEAK })],
  }, { currency: 'USD' });
  assert.equal(peak.turns[0].cost, 1.51); // raw 1.506

  const holiday = buildCostView({
    entries: [entry(1, 1, makeUsage(1_000_000, 1_000_000, 1_000_000), { time: PEAK })],
  }, { currency: 'USD', holidays: ['2026-12-16'] });
  assert.equal(holiday.turns[0].cost, 0.75);
});

test('each turn is rounded half-up to cents', () => {
  const view = buildCostView({
    entries: [
      entry(1, 1, makeUsage(5000, 0)), // raw 0.005 -> 0.01
      entry(2, 1, makeUsage(4999, 0)), // raw 0.004999 -> 0.00
    ],
  });
  assert.equal(view.turns[0].cost, 0.01);
  assert.equal(view.turns[1].cost, 0);
  assert.equal(view.totalCost, 0.01);
});

test('the total is always the sum of the rounded turn costs', () => {
  const eachTurn = makeUsage(1000, 1250); // raw 0.006 -> 0.01 each
  const view = buildCostView({
    entries: [entry(1, 1, eachTurn), entry(2, 1, eachTurn)],
  });
  assert.deepEqual(view.turns.map((turn) => turn.cost), [0.01, 0.01]);
  // Rounding the unrounded 0.012 total would give 0.01; summing rounds gives 0.02.
  assert.equal(view.totalCost, 0.02);
});

test('legacy Flash aliases are priced while unknown routes are marked unpriced', () => {
  const view = buildCostView({
    entries: [
      entry(1, 1, makeUsage(100_000, 10_000), { model: 'deepseek-v4-flash' }),
      entry(1, 2, makeUsage(200_000, 20_000), { model: 'deepseek-v4-flash-vision-exp' }),
      entry(1, 3, makeUsage(300_000, 30_000), { provider: 'other-provider', model: 'mystery' }),
      entry(2, 1, makeUsage(100, 10), { provider: 'other-provider', model: 'mystery' }),
    ],
  });
  assert.equal(view.unpricedCalls, 2);
  assert.equal(view.totalCost, 0.42);
  assert.equal(view.totalTokens, 660_110);
  assert.equal(view.turns.length, 2);

  const first = view.turns[0];
  assert.equal(first.callCount, 3);
  assert.equal(first.pricedCalls, 2);
  assert.equal(first.unpricedCalls, 1);
  assert.deepEqual(first.models, ['deepseek-v4-flash', 'deepseek-v4-flash-vision-exp', 'mystery']);
  assert.equal(first.totalTokens, 660_000);
  assert.equal(first.cost, 0.42);

  const second = view.turns[1];
  assert.equal(second.callCount, 1);
  assert.equal(second.pricedCalls, 0);
  assert.equal(second.unpricedCalls, 1);
  assert.equal(second.cost, null);
  assert.equal(second.totalTokens, 110);
});

test('price overrides add custom routes and replace a complete route price', () => {
  const state = {
    entries: [
      entry(1, 1, makeUsage(1_000_000, 1_000_000), {
        time: PEAK, provider: 'custom-provider', model: 'custom-model',
      }),
      entry(2, 1, makeUsage(1_000_000, 1_000_000), {
        time: PEAK, model: 'deepseek-v4-pro',
      }),
    ],
  };
  const originalWarn = console.warn;
  console.warn = () => {};
  try {
    const view = buildCostView(state, {
      currency: 'USD',
      prices: {
        'custom-provider/custom-model': {
          offPeak: { cacheHit: 1, cacheMiss: 2, output: 3 },
          peak: { cacheHit: 4, cacheMiss: 5, output: 6 },
        },
        'deepseek-official/deepseek-v4-pro': {
          offPeak: { cacheHit: 0.15, cacheMiss: 4.5, output: 13.5 },
          peak: { cacheHit: 0.3, cacheMiss: 9, output: 27 },
        },
        'broken/no-offpeak': { peak: { cacheHit: 1, cacheMiss: 2, output: 3 } },
      },
    });
    assert.equal(view.currency, 'USD');
    assert.deepEqual(view.turns.map((turn) => turn.cost), [11, 36]);
    assert.equal(view.totalCost, 47);
    assert.equal(view.unpricedCalls, 0);
  } finally {
    console.warn = originalWarn;
  }
});

test('the fold ignores unrelated events and returns the same reference', () => {
  const state = createCostState();
  assert.strictEqual(foldCostEvent(state, { type: 'step/start', seq: 1, time: PEAK, data: { turn: 1, step: 1 } }), state);
  assert.strictEqual(foldCostEvent(state, { type: 'assistant/message', seq: 1, time: PEAK, data: { turn: 1, step: 1, usage: makeUsage(-1, 2), message: { source: { provider: 'x', model: 'y' } } } }), state);
  assert.strictEqual(foldCostEvent(state, null), state);
  assert.deepEqual(state, { entries: [], last: null, route: null });
});

test('the fold follows retry slots: failed attempt, retry start, and final message', () => {
  let state = createCostState();
  state = foldCostEvent(state, headerEvent(1, OFF_PEAK));
  assert.deepEqual(state.route, { provider: 'deepseek-official', model: 'deepseek-flash' });
  assert.strictEqual(foldCostEvent(state, headerEvent(2, OFF_PEAK)), state);

  // First billed attempt fails before a final assistant message.
  state = foldCostEvent(state, attemptEvent(3, OFF_PEAK, { sample: makeUsage(1_000_000, 1_000_000) }));
  assert.equal(state.entries.length, 1);
  assert.equal(state.entries[0].inputTokens, 1_000_000);
  assert.strictEqual(foldCostEvent(state, attemptEvent(4, OFF_PEAK, { sample: makeUsage(1_000_000, 1_000_000) })), state);

  state = foldCostEvent(state, retryStartedEvent(5, OFF_PEAK));
  assert.equal(state.last, null);
  assert.equal(state.entries.length, 1);
  state = foldCostEvent(state, attemptEvent(6, PEAK, { sample: makeUsage(500_000, 100_000) }));
  assert.equal(state.entries.length, 2);
  // The successful attempt settles as assistant/message with the same usage.
  state = foldCostEvent(state, messageEvent(7, PEAK, { sample: makeUsage(500_000, 100_000) }));
  assert.equal(state.entries.length, 2);
  assert.deepEqual(state.entries[0], {
    seq: 3, time: OFF_PEAK, turn: 1, step: 1,
    provider: 'deepseek-official', model: 'deepseek-flash', ...makeUsage(1_000_000, 1_000_000),
  });
  assert.deepEqual(state.entries[1], {
    seq: 6, time: PEAK, turn: 1, step: 1,
    provider: 'deepseek-official', model: 'deepseek-flash', ...makeUsage(500_000, 100_000),
  });

  const view = buildCostView(state);
  assert.equal(view.turns.length, 1);
  assert.equal(view.turns[0].callCount, 2);
  assert.equal(view.turns[0].pricedCalls, 2);
  assert.equal(view.turns[0].totalTokens, 2_600_000);
  // 5 CNY (off-peak 1M in/out) + 1.8 CNY (peak 0.5M in, 0.1M out) = 6.80.
  assert.equal(view.turns[0].cost, 6.8);
  assert.equal(view.totalCost, 6.8);
});

test('repeated equal usage is deduplicated and changed usage replaces its slot', () => {
  let state = foldCostEvent(createCostState(), messageEvent(1, OFF_PEAK, { sample: makeUsage(1000, 100) }));
  assert.equal(state.entries.length, 1);
  const duplicate = foldCostEvent(state, messageEvent(2, OFF_PEAK + 500, { sample: makeUsage(1000, 100) }));
  assert.strictEqual(duplicate, state);

  state = foldCostEvent(state, messageEvent(3, OFF_PEAK + 800, { sample: makeUsage(2000, 300) }));
  assert.equal(state.entries.length, 1);
  assert.equal(state.entries[0].seq, 3);
  assert.deepEqual(makeUsage(state.entries[0].inputTokens, state.entries[0].outputTokens), makeUsage(2000, 300));

  // A later step in the same turn is added to the same round.
  state = foldCostEvent(state, messageEvent(4, OFF_PEAK + 1000, { step: 2, sample: makeUsage(50, 5) }));
  assert.equal(state.entries.length, 2);
  let view = buildCostView(state);
  assert.equal(view.turns.length, 1);
  assert.equal(view.turns[0].callCount, 2);

  // A new turn becomes a separate round.
  state = foldCostEvent(state, messageEvent(6, OFF_PEAK + 2000, { turn: 2, step: 1, sample: makeUsage(1_000_000, 0) }));
  view = buildCostView(state);
  assert.deepEqual(view.turns.map((turn) => turn.turn), [1, 2]);
  assert.equal(view.turns[1].callCount, 1);
  assert.equal(view.turns[1].cost, 1);
});

test('message attribution falls back safely and can be filled in on a duplicate', () => {
  // No request header: a final message still carries its own route.
  let state = foldCostEvent(createCostState(), messageEvent(1, OFF_PEAK, {
    sample: makeUsage(1_000_000, 0), provider: 'custom-provider', model: 'custom-model',
  }));
  assert.equal(state.route.provider, 'custom-provider');
  let view = buildCostView(state);
  assert.equal(view.unpricedCalls, 1);
  assert.equal(view.turns[0].cost, null);
  view = buildCostView(state, {
    prices: {
      'custom-provider/custom-model': {
        offPeak: { cacheHit: 1, cacheMiss: 2, output: 3 },
        peak: { cacheHit: 1, cacheMiss: 2, output: 3 },
      },
    },
  });
  assert.equal(view.unpricedCalls, 0);
  assert.equal(view.turns[0].cost, 2);

  // An attempt with no header/message attribution is unpriced until a final
  // message reports the same usage and supplies the route; it stays one call.
  state = foldCostEvent(createCostState(), attemptEvent(1, OFF_PEAK, { sample: makeUsage(1_000_000, 0) }));
  assert.equal(state.entries.length, 1);
  assert.equal(state.entries[0].provider, null);
  state = foldCostEvent(state, messageEvent(2, OFF_PEAK, {
    sample: makeUsage(1_000_000, 0), provider: 'deepseek-official', model: 'deepseek-flash',
  }));
  assert.equal(state.entries.length, 1);
  assert.equal(state.entries[0].provider, 'deepseek-official');
  assert.equal(state.entries[0].model, 'deepseek-flash');
  view = buildCostView(state);
  assert.equal(view.unpricedCalls, 0);
  assert.equal(view.turns[0].cost, 1);
});

test('stream usage is read when assistant/message has no top-level usage', () => {
  const sample = makeUsage(100_000, 10_000);
  const event = messageEvent(1, OFF_PEAK, {
    embedUsage: false,
    stream: [
      { type: 'chunk', time: OFF_PEAK, chunk: { type: 'text-delta', index: 0, text: 'hi' } },
      { type: 'chunk', time: OFF_PEAK, chunk: { type: 'usage', usage: sample } },
    ],
  });
  const state = foldCostEvent(createCostState(), event);
  assert.equal(state.entries.length, 1);
  const view = buildCostView(state);
  assert.equal(view.turns.length, 1);
  assert.equal(view.turns[0].pricedCalls, 1);
  assert.equal(view.turns[0].cost, 0.14);
});

test('empty state produces a complete zero view', () => {
  const view = buildCostView(createCostState());
  assert.deepEqual(view, {
    currency: 'CNY',
    totalCost: 0,
    unpricedCalls: 0,
    totalTokens: 0,
    turns: [],
  });
});
