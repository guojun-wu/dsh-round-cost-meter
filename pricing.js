/**
 * Pure billing rules and the durable per-call fold for Token cost meter.
 *
 * Prices are list prices per one million tokens. They are deliberately kept
 * outside the projection state: state checkpoints are durable, while prices
 * are configuration. Replaying the same checkpoints under edited prices
 * reprices the history instead of preserving stale amounts.
 */

/** Official DeepSeek prices checked on 2026-12-16 (CNY and USD pages). */
export const PRICES_CHECKED_ON = '2026-12-16';

/** Public holidays published for 2026 in China; weekends are handled separately. */
export const DEFAULT_HOLIDAYS_2026 = Object.freeze([
  // New Year
  '2026-01-01', '2026-01-02', '2026-01-03',
  // Spring Festival
  '2026-02-15', '2026-02-16', '2026-02-17', '2026-02-18', '2026-02-19',
  '2026-02-20', '2026-02-21', '2026-02-22', '2026-02-23',
  // Qingming Festival
  '2026-04-04', '2026-04-05', '2026-04-06',
  // Labour Day
  '2026-05-01', '2026-05-02', '2026-05-03', '2026-05-04', '2026-05-05',
  // Dragon Boat Festival
  '2026-06-19', '2026-06-20', '2026-06-21',
  // Mid-Autumn Festival
  '2026-09-25', '2026-09-26', '2026-09-27',
  // National Day
  '2026-10-01', '2026-10-02', '2026-10-03', '2026-10-04',
  '2026-10-05', '2026-10-06', '2026-10-07',
]);

const FLASH_CNY = Object.freeze({
  offPeak: Object.freeze({ cacheHit: 0.02, cacheMiss: 1, output: 4 }),
  peak: Object.freeze({ cacheHit: 0.04, cacheMiss: 2, output: 8 }),
});

const PRO_CNY = Object.freeze({
  offPeak: Object.freeze({ cacheHit: 0.15, cacheMiss: 4.5, output: 13.5 }),
  peak: Object.freeze({ cacheHit: 0.3, cacheMiss: 9, output: 27 }),
});

const FLASH_USD = Object.freeze({
  offPeak: Object.freeze({ cacheHit: 0.003, cacheMiss: 0.15, output: 0.6 }),
  peak: Object.freeze({ cacheHit: 0.006, cacheMiss: 0.3, output: 1.2 }),
});

const PRO_USD = Object.freeze({
  offPeak: Object.freeze({ cacheHit: 0.022, cacheMiss: 0.66, output: 1.98 }),
  peak: Object.freeze({ cacheHit: 0.044, cacheMiss: 1.32, output: 3.96 }),
});

const FLASH_MODELS = Object.freeze([
  'deepseek-flash',
  'deepseek-v4-flash',
  'deepseek-v4-flash-vision-exp',
]);

function buildDefaultPrices(flash, pro) {
  const prices = {};
  // Defaults are keyed by model id so the same DeepSeek model is priced the
  // same way through `deepseek-official`, `deepseek-account` and other routes.
  // A user-supplied `provider/model` entry is checked first as a more precise
  // override.
  for (const model of FLASH_MODELS) {
    prices[model] = flash;
  }
  prices['deepseek-v4-pro'] = pro;
  return Object.freeze(prices);
}

/**
 * Default model prices. A configured `provider/model` entry takes priority
 * over these bare model keys, which price DeepSeek model ids regardless of
 * the mounted provider route (for example `deepseek-account` instead of
 * `deepseek-official`).
 */
export const DEFAULT_PRICES = Object.freeze({
  CNY: buildDefaultPrices(FLASH_CNY, PRO_CNY),
  USD: buildDefaultPrices(FLASH_USD, PRO_USD),
});

const BEIJING_OFFSET_MS = 8 * 60 * 60 * 1000;
const PEAK_WINDOWS = Object.freeze([[9 * 60, 12 * 60], [14 * 60, 18 * 60]]);

/**
 * Normalize a user supplied pricing config. Invalid entries are ignored so a
 * partial edit cannot prevent the projection from loading; the bundled prices
 * remain as the fallback for that route.
 * @param {unknown} input raw policy from the plugin row's config.
 * @returns {{currency: 'CNY'|'USD', prices: Map<string, {offPeak: Rate, peak: Rate}>, holidays: Set<string>}}
 */
export function resolvePricingConfig(input) {
  const raw = input !== null && typeof input === 'object' && !Array.isArray(input) ? input : {};
  const currency = raw.currency === 'USD' ? 'USD' : 'CNY';
  const prices = new Map();
  for (const [key, value] of Object.entries(DEFAULT_PRICES[currency])) {
    const rate = normalizePrice(value);
    if (rate) prices.set(key, rate);
  }
  if (raw.prices !== null && typeof raw.prices === 'object' && !Array.isArray(raw.prices)) {
    for (const [key, value] of Object.entries(raw.prices)) {
      const priceKey = normalizePriceKey(key);
      const rate = normalizePrice(value);
      if (priceKey && rate) {
        prices.set(priceKey, rate);
      } else {
        console.warn(`[token-cost-meter] Ignoring invalid config.prices entry "${key}".`);
      }
    }
  }
  const holidays = new Set(DEFAULT_HOLIDAYS_2026);
  if (Array.isArray(raw.holidays)) {
    for (const day of raw.holidays) {
      if (typeof day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(day)) holidays.add(day);
    }
  }
  return { currency, prices, holidays };
}

/**
 * Judge a timestamp in the pricing schedule's Beijing time.
 *
 * Peak windows are Monday-Friday 09:00-11:59 and 14:00-17:59, excluding listed
 * public holidays. The boundaries are half-open; weekends are always off-peak
 * even when they are make-up working days.
 * @param {number} timestampMs epoch milliseconds.
 * @param {Set<string>} [holidays] YYYY-MM-DD dates in Beijing time.
 * @returns {boolean} true for a peak-priced call instant.
 */
export function isPeakTime(timestampMs, holidays = new Set(DEFAULT_HOLIDAYS_2026)) {
  if (!Number.isFinite(timestampMs)) return false;
  const beijing = new Date(timestampMs + BEIJING_OFFSET_MS);
  const weekday = beijing.getUTCDay();
  if (weekday === 0 || weekday === 6) return false;
  const dateKey = `${beijing.getUTCFullYear()}-${pad2(beijing.getUTCMonth() + 1)}-${pad2(beijing.getUTCDate())}`;
  if (holidays.has(dateKey)) return false;
  const minutes = beijing.getUTCHours() * 60 + beijing.getUTCMinutes();
  return PEAK_WINDOWS.some(([start, end]) => minutes >= start && minutes < end);
}

/**
 * Create the empty fold state.
 * @returns {{entries: Array<object>, last: {turn: number, step: number, index: number}|null, route: {provider: string, model: string}|null}}
 */
export function createCostState() {
  return { entries: [], last: null, route: null };
}

/**
 * Fold one committed session event into the durable per-call state.
 *
 * The attempt bookkeeping mirrors the token-meter `tokenUsage` projection:
 * `assistant/attempt` publishes usage from its stream, `assistant/message`
 * settles the attempt, equal repeated usage in the same slot is ignored,
 * changed usage replaces that slot, and `llm/retry-started` opens a new slot
 * for the next billed attempt. Unrelated events return the same reference.
 * @param {ReturnType<typeof createCostState>} state previous state.
 * @param {any} event committed session event.
 * @returns {ReturnType<typeof createCostState>} next state or the same reference.
 */
export function foldCostEvent(state, event) {
  if (event === null || typeof event !== 'object') return state;

  if (event.type === 'request/header') {
    const route = routeFromHeader(event.data);
    if (!route || sameRoute(state.route, route)) return state;
    return { ...state, route };
  }

  if (event.type === 'llm/retry-started') {
    if (state.last !== null
      && state.last.turn === event.data?.turn
      && state.last.step === event.data?.step) {
      return { ...state, last: null };
    }
    return state;
  }

  if (event.type !== 'assistant/message' && event.type !== 'assistant/attempt') return state;
  const data = event.data;
  if (data === null || typeof data !== 'object'
    || !Number.isSafeInteger(data.turn) || data.turn < 0
    || !Number.isSafeInteger(data.step) || data.step < 0
    || !Number.isFinite(event.time) || !Number.isSafeInteger(event.seq)) return state;

  const sample = event.type === 'assistant/message' && data.usage !== undefined
    ? data.usage
    : lastStreamUsage(data.stream);
  const usage = normalizeUsage(sample);
  if (!usage) return state;

  const explicitRoute = event.type === 'assistant/message' ? routeFromMessage(data.message) : null;
  const base = explicitRoute && !sameRoute(state.route, explicitRoute)
    ? { ...state, route: explicitRoute }
    : state;
  const route = explicitRoute ?? state.route;
  const provider = route ? route.provider : null;
  const model = route ? route.model : null;
  const last = base.last !== null
    && base.last.turn === data.turn
    && base.last.step === data.step
    && base.entries[base.last.index] !== undefined
    ? base.last
    : null;

  if (last !== null) {
    const previous = base.entries[last.index];
    if (sameUsage(previous, usage)) {
      if (previous.provider === provider && previous.model === model) return base;
      const entries = base.entries.slice();
      entries[last.index] = {
        seq: event.seq,
        time: event.time,
        turn: data.turn,
        step: data.step,
        provider,
        model,
        ...usage,
      };
      return { ...base, entries, last };
    }
    const entries = base.entries.slice();
    entries[last.index] = {
      seq: event.seq,
      time: event.time,
      turn: data.turn,
      step: data.step,
      provider,
      model,
      ...usage,
    };
    return { ...base, entries, last };
  }

  const entry = {
    seq: event.seq,
    time: event.time,
    turn: data.turn,
    step: data.step,
    provider,
    model,
    ...usage,
  };
  return {
    ...base,
    entries: [...base.entries, entry],
    last: { turn: data.turn, step: data.step, index: base.entries.length },
  };
}

/**
 * Derive the client-facing, per-turn priced view.
 *
 * All model calls belonging to one session Turn are aggregated into one Turn
 * row. Each Turn's priced subtotal is rounded half-up to cents, and
 * `totalCost` is the sum of those rounded Turn costs, so the displayed total
 * always equals the sum of the displayed rounds. Unpriced calls are excluded
 * from the rounded subtotal and counted in `unpricedCalls`.
 * @param {ReturnType<typeof createCostState>} state fold state.
 * @param {unknown} config raw plugin config or a resolved pricing config.
 * @returns {object} TokenCostView.
 */
export function buildCostView(state, config) {
  const pricing = config !== null && typeof config === 'object'
    && config.prices instanceof Map && config.holidays instanceof Set
    ? config
    : resolvePricingConfig(config);
  const entries = Array.isArray(state?.entries) ? state.entries : [];
  /** @type {Map<number, any>} */
  const rounds = new Map();
  let totalTokens = 0;
  let unpricedCalls = 0;

  for (const entry of entries) {
    const cacheReadTokens = entry.cacheReadTokens ?? 0;
    const cacheWriteTokens = entry.cacheWriteTokens ?? 0;
    const outputTokens = entry.outputTokens;
    const inputTokens = entry.inputTokens;
    const cacheMissTokens = inputTokens + cacheWriteTokens;
    const callTokens = cacheMissTokens + cacheReadTokens + outputTokens;
    totalTokens += callTokens;

    let round = rounds.get(entry.turn);
    if (round === undefined) {
      round = {
        turn: entry.turn,
        firstTime: entry.time,
        lastTime: entry.time,
        callCount: 0,
        pricedCalls: 0,
        unpricedCalls: 0,
        models: [],
        inputTokens: 0,
        cacheReadTokens: 0,
        cacheWriteTokens: 0,
        outputTokens: 0,
        cacheMissTokens: 0,
        totalTokens: 0,
        rawCost: 0,
      };
      rounds.set(entry.turn, round);
    }

    round.firstTime = Math.min(round.firstTime, entry.time);
    round.lastTime = Math.max(round.lastTime, entry.time);
    round.callCount += 1;
    round.inputTokens += inputTokens;
    round.cacheReadTokens += cacheReadTokens;
    round.cacheWriteTokens += cacheWriteTokens;
    round.outputTokens += outputTokens;
    round.cacheMissTokens += cacheMissTokens;
    round.totalTokens += callTokens;
    if (typeof entry.model === 'string' && entry.model !== '' && !round.models.includes(entry.model)) {
      round.models.push(entry.model);
    }

    const priced = lookupRate(pricing, entry.provider, entry.model, entry.time);
    if (priced !== null) {
      round.rawCost += (cacheMissTokens * priced.rates.cacheMiss
        + cacheReadTokens * priced.rates.cacheHit
        + outputTokens * priced.rates.output) / 1_000_000;
      round.pricedCalls += 1;
    } else {
      round.unpricedCalls += 1;
      unpricedCalls += 1;
    }
  }

  let totalCents = 0;
  const turns = [...rounds.values()]
    .sort((left, right) => left.turn - right.turn)
    .map((round) => {
      let cost = null;
      if (round.pricedCalls > 0) {
        const cents = roundToCents(round.rawCost);
        totalCents += cents;
        cost = cents / 100;
      }
      return {
        turn: round.turn,
        firstTime: round.firstTime,
        lastTime: round.lastTime,
        callCount: round.callCount,
        pricedCalls: round.pricedCalls,
        unpricedCalls: round.unpricedCalls,
        models: round.models,
        inputTokens: round.inputTokens,
        cacheReadTokens: round.cacheReadTokens,
        cacheWriteTokens: round.cacheWriteTokens,
        outputTokens: round.outputTokens,
        cacheMissTokens: round.cacheMissTokens,
        totalTokens: round.totalTokens,
        cost,
      };
    });

  return {
    currency: pricing.currency,
    totalCost: totalCents / 100,
    totalTokens,
    unpricedCalls,
    turns,
  };
}

/** Half-up rounding of a positive currency amount to integer cents. */
function roundToCents(amount) {
  return Math.floor(amount * 100 + 0.5 + 1e-9);
}

function normalizePriceKey(key) {
  if (typeof key !== 'string') return null;
  const trimmed = key.trim();
  if (trimmed === '' || /\s/.test(trimmed) || trimmed.startsWith('/') || trimmed.endsWith('/')) return null;
  return trimmed;
}

function normalizePrice(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return null;
  const offPeak = normalizeRates(value.offPeak);
  const peak = normalizeRates(value.peak);
  if (offPeak === null || peak === null) return null;
  return { offPeak, peak };
}

function normalizeRates(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return null;
  const { cacheHit, cacheMiss, output } = value;
  if (!isRate(cacheHit) || !isRate(cacheMiss) || !isRate(output)) return null;
  return { cacheHit, cacheMiss, output };
}

function isRate(value) {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

function lookupRate(pricing, provider, model, time) {
  if (typeof model !== 'string' || model === '') return null;
  // An exact provider/model override wins. Then fall back to the bare model
  // id, so DeepSeek account sessions and other routes serving the same model
  // are still priced correctly.
  const exact = typeof provider === 'string' && provider !== ''
    ? pricing.prices.get(`${provider}/${model}`)
    : undefined;
  const price = exact ?? pricing.prices.get(model);
  if (price === undefined) return null;
  const tier = isPeakTime(time, pricing.holidays) ? 'peak' : 'off-peak';
  return { tier, rates: tier === 'peak' ? price.peak : price.offPeak };
}

function normalizeUsage(usage) {
  if (usage === null || typeof usage !== 'object' || Array.isArray(usage)) return null;
  const inputTokens = usage.inputTokens;
  const outputTokens = usage.outputTokens;
  const cacheReadTokens = usage.cacheReadTokens ?? 0;
  const cacheWriteTokens = usage.cacheWriteTokens ?? 0;
  if (!isCount(inputTokens) || !isCount(outputTokens)
    || !isCount(cacheReadTokens) || !isCount(cacheWriteTokens)) return null;
  return { inputTokens, cacheReadTokens, cacheWriteTokens, outputTokens };
}

function isCount(value) {
  return Number.isSafeInteger(value) && value >= 0;
}

function sameUsage(entry, usage) {
  return entry.inputTokens === usage.inputTokens
    && entry.cacheReadTokens === usage.cacheReadTokens
    && entry.cacheWriteTokens === usage.cacheWriteTokens
    && entry.outputTokens === usage.outputTokens;
}

function lastStreamUsage(stream) {
  if (!Array.isArray(stream)) return undefined;
  for (let i = stream.length - 1; i >= 0; i -= 1) {
    const record = stream[i];
    if (record !== null && typeof record === 'object'
      && record.type === 'chunk'
      && record.chunk?.type === 'usage'
      && record.chunk.usage !== undefined) return record.chunk.usage;
  }
  return undefined;
}

function routeFromHeader(data) {
  const config = data?.header?.config;
  return routeOf(config?.provider, config?.model);
}

function routeFromMessage(message) {
  const source = message?.source;
  return routeOf(source?.provider, source?.model);
}

function routeOf(provider, model) {
  if (typeof provider !== 'string' || typeof model !== 'string') return null;
  if (provider.trim() === '' || model.trim() === '') return null;
  return { provider, model };
}

function sameRoute(left, right) {
  return left !== null && right !== null
    && left.provider === right.provider
    && left.model === right.model;
}

function pad2(value) {
  return String(value).padStart(2, '0');
}
