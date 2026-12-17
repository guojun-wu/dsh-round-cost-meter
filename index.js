/**
 * Host half of Token cost meter.
 *
 * Folds provider-reported token usage from the durable session log into
 * per-attempt records and exposes a client-visible `tokenCost` projection
 * grouped and rounded by Turn. The client half only renders this view.
 */

import { z } from 'zod';
import {
  buildCostView,
  createCostState,
  foldCostEvent,
  resolvePricingConfig,
} from './pricing.js';

export const name = 'token-cost-meter';
export const inject = ['sessionProjections'];

const countSchema = z.number().int().nonnegative();

const entrySchema = z.object({
  seq: countSchema,
  time: z.number(),
  turn: countSchema,
  step: countSchema,
  provider: z.string().nullable(),
  model: z.string().nullable(),
  inputTokens: countSchema,
  cacheReadTokens: countSchema,
  cacheWriteTokens: countSchema,
  outputTokens: countSchema,
}).strict();

const stateSchema = z.object({
  entries: z.array(entrySchema),
  last: z.object({
    turn: countSchema,
    step: countSchema,
    index: countSchema,
  }).strict().nullable(),
  route: z.object({
    provider: z.string(),
    model: z.string(),
  }).strict().nullable(),
}).strict();

const turnSchema = z.object({
  turn: countSchema,
  firstTime: z.number(),
  lastTime: z.number(),
  callCount: countSchema,
  pricedCalls: countSchema,
  unpricedCalls: countSchema,
  models: z.array(z.string()),
  inputTokens: countSchema,
  cacheReadTokens: countSchema,
  cacheWriteTokens: countSchema,
  outputTokens: countSchema,
  cacheMissTokens: countSchema,
  totalTokens: countSchema,
  cost: z.number().nonnegative().nullable(),
}).strict();

const viewSchema = z.object({
  currency: z.enum(['CNY', 'USD']),
  totalCost: z.number().nonnegative(),
  unpricedCalls: countSchema,
  totalTokens: countSchema,
  turns: z.array(turnSchema),
}).strict();

/**
 * Register the `tokenCost` session projection.
 * @param {import('@deepseek-ai/cordis').Context & {sessionProjections: any}} ctx
 * @param {unknown} config plugin row config: currency, prices, holidays.
 */
export async function apply(ctx, config = {}) {
  const pricing = resolvePricingConfig(config);
  const viewCache = new WeakMap();

  await ctx.sessionProjections.register({
    key: 'tokenCost',
    stateVersion: 2,
    stateSchema,
    init: () => createCostState(),
    apply: (state, event) => foldCostEvent(state, event),
    wire: {
      summary: false,
      viewSchema,
      view: (state) => {
        let view = viewCache.get(state);
        if (view === undefined) {
          view = buildCostView(state, pricing);
          viewCache.set(state, view);
        }
        return view;
      },
    },
  });
}
