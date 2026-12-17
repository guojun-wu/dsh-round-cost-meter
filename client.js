window.__ModuleLoader__.load({
  id: 'dsh-round-cost-meter',
  factory(require) {
    const React = require('react');
    const { createPortal } = require('react-dom');
    const h = React.createElement;
    const { useEffect, useId, useRef, useState } = React;
    const NS = 'tokenCostMeter';

    const ZH = {
      'slot.label': 'Token 计费器',
      'pill.label': '{total}',
      'pill.aria': 'Token 计费器：当前会话总花费 {total}，共 {rounds} 轮。点击查看每轮明细。',
      'pill.ariaPartial': 'Token 计费器：当前会话已定价调用费用合计 {total}，共 {rounds} 轮；其中 {unpriced} 次调用未定价，未计入合计。点击查看明细。',
      'dialog.title': 'Token 计费器',
      'dialog.subtitle': '当前会话 · 每轮花费',
      'dialog.close': '关闭',
      'dialog.estimate': '估算 · {currency}',
      'summary.total': '本次会话总花费',
      'summary.rounds': '{count} 轮',
      'summary.tokens': '{count} Token',
      'summary.partial': '另有 {count} 次调用未定价，未计入合计',
      'list.title': '每轮花费',
      'list.order': '最新在前 · 北京时间',
      'round.index': '第 {turn} 轮',
      'round.modelUnknown': '未知模型',
      'round.unpriced': '未定价',
      'round.costTitle': '第 {turn} 轮共 {count} 次模型调用；费用四舍五入到分',
      'round.partial': '本轮含 {count} 次未定价调用，未计入本轮费用',
      'empty.title': '暂无花费记录',
      'empty.hint': '发送消息后，每一轮对话的花费会显示在这里。',
      'tokens.cacheMiss': '未命中输入',
      'tokens.cacheHit': '缓存命中',
      'tokens.cacheWrite': '缓存写入',
      'tokens.output': '输出',
      'footer.note': '按 {currency} 目录价估算；每轮四舍五入到分，总计为各轮之和。时间与时段按北京时间（UTC+8），实际以官方账单为准。',
    };

    const EN = {
      'slot.label': 'Token cost meter',
      'pill.label': '{total}',
      'pill.aria': 'Token cost meter: current session total {total} across {rounds} rounds. Open for per-round details.',
      'pill.ariaPartial': 'Token cost meter: total {total} for priced calls across {rounds} rounds; {unpriced} unpriced calls are excluded. Open for details.',
      'dialog.title': 'Token cost meter',
      'dialog.subtitle': 'This session · cost per round',
      'dialog.close': 'Close',
      'dialog.estimate': 'Estimate · {currency}',
      'summary.total': 'Estimated session total',
      'summary.rounds': '{count} rounds',
      'summary.tokens': '{count} tokens',
      'summary.partial': '{count} calls are unpriced and excluded from the total',
      'list.title': 'Cost per round',
      'list.order': 'Newest first · Beijing time',
      'round.index': 'Round {turn}',
      'round.modelUnknown': 'Unknown model',
      'round.unpriced': 'Unpriced',
      'round.costTitle': 'Round {turn} has {count} model calls; cost is rounded to the nearest cent',
      'round.partial': '{count} unpriced calls in this round are excluded from its cost',
      'empty.title': 'No cost yet',
      'empty.hint': 'Send a message and each round’s cost will appear here.',
      'tokens.cacheMiss': 'Uncached input',
      'tokens.cacheHit': 'Cache hit',
      'tokens.cacheWrite': 'Cache write',
      'tokens.output': 'Output',
      'footer.note': 'Estimated from {currency} list prices. Each round’s cost is rounded to the nearest cent and the total is the sum of rounded rounds. Times and pricing slots use Beijing time (UTC+8); your official bill is authoritative.',
    };

    const EMPTY_VIEW = Object.freeze({
      currency: 'CNY',
      totalCost: 0,
      unpricedCalls: 0,
      totalTokens: 0,
      turns: [],
    });

    const CSS = `
.tcm-dock{display:inline-flex;min-width:0;max-width:100%;font-size:13px;line-height:20px}
.tcm-pill{display:inline-flex;align-items:center;gap:6px;box-sizing:border-box;max-width:100%;padding:1px 8px;border:none;border-radius:8px;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-variant-numeric:tabular-nums;line-height:inherit;white-space:nowrap;cursor:pointer}
.tcm-pill:hover,.tcm-pill[aria-expanded="true"]{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary)}
.tcm-pill:focus-visible,.tcm-close:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px}
.tcm-pill svg{width:14px;height:14px;flex:none;color:var(--dsw-alias-brand-primary)}
.tcm-pill-label{min-width:0;overflow:hidden;text-overflow:ellipsis}
.tcm-backdrop{position:fixed;inset:0;z-index:1400;display:flex;align-items:center;justify-content:center;padding:12px;box-sizing:border-box;background:color-mix(in srgb,var(--dsw-alias-bg-base) 68%,transparent);backdrop-filter:blur(3px);overscroll-behavior:contain}
.tcm-panel{display:flex;flex-direction:column;box-sizing:border-box;width:min(680px,100%);max-height:calc(100dvh - 24px);min-height:0;overflow:hidden;border:1px solid var(--dsw-alias-border-l1);border-radius:16px;background:var(--dsw-alias-bg-overlay);color:var(--dsw-alias-label-primary);box-shadow:0 18px 48px color-mix(in srgb,var(--dsw-alias-border-l2) 50%,transparent);font-family:inherit;font-size:13px;line-height:20px}
.tcm-panel:focus{outline:none}
.tcm-header{flex:none;display:flex;align-items:flex-start;justify-content:space-between;gap:16px;padding:20px 24px 14px}
.tcm-title{display:flex;align-items:center;gap:8px;margin:0;color:var(--dsw-alias-label-primary);font-size:16px;line-height:24px;font-weight:600}
.tcm-title-icon{display:inline-flex;align-items:center;justify-content:center;flex:none;width:22px;height:22px;color:var(--dsw-alias-brand-primary)}
.tcm-title-icon svg{display:block;width:22px;height:22px}
.tcm-subtitle{margin:2px 0 0;color:var(--dsw-alias-label-secondary);font-size:12px;line-height:18px}
.tcm-close{flex:none;display:inline-flex;align-items:center;justify-content:center;width:28px;height:28px;padding:0;border:none;border-radius:8px;background:transparent;color:var(--dsw-alias-label-secondary);cursor:pointer}
.tcm-close:hover{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary)}
.tcm-close svg{width:16px;height:16px}
.tcm-summary{flex:none;margin:0 24px 16px;padding:16px 18px;border:1px solid color-mix(in srgb,var(--dsw-alias-brand-primary) 22%,var(--dsw-alias-border-l1));border-radius:12px;background:color-mix(in srgb,var(--dsw-alias-brand-primary) 7%,var(--dsw-alias-bg-layer-1))}
.tcm-summary-head{display:flex;align-items:center;justify-content:space-between;gap:12px}
.tcm-kicker{margin:0;color:var(--dsw-alias-label-secondary);font-size:12px;line-height:18px;font-weight:500}
.tcm-chip{flex:none;display:inline-flex;align-items:center;padding:1px 8px;border-radius:999px;color:var(--dsw-alias-label-secondary);background:color-mix(in srgb,var(--dsw-alias-brand-primary) 12%,transparent);font-size:11px;line-height:18px;font-weight:500;white-space:nowrap}
.tcm-total{margin:2px 0 0;color:var(--dsw-alias-label-primary);font-size:30px;line-height:38px;font-weight:600;letter-spacing:-0.02em;font-variant-numeric:tabular-nums;overflow-wrap:anywhere}
.tcm-meta{display:flex;flex-wrap:wrap;align-items:center;gap:2px 8px;margin:3px 0 0;color:var(--dsw-alias-label-secondary);font-size:12px;line-height:18px;font-variant-numeric:tabular-nums}
.tcm-partial{margin:8px 0 0;padding-top:8px;border-top:1px solid color-mix(in srgb,var(--dsw-alias-state-warn-primary) 25%,transparent);color:var(--dsw-alias-label-primary);font-size:12px;line-height:18px}
.tcm-partial::before{content:"";display:inline-block;width:6px;height:6px;margin-right:6px;border-radius:50%;background:var(--dsw-alias-state-warn-primary);vertical-align:1px}
.tcm-list-head{flex:none;display:flex;align-items:baseline;justify-content:space-between;gap:12px;padding:0 24px 8px}
.tcm-list-title{margin:0;color:var(--dsw-alias-label-primary);font-size:12px;line-height:18px;font-weight:600}
.tcm-list-order{color:var(--dsw-alias-label-secondary);font-size:11px;line-height:18px}
.tcm-list{flex:1 1 auto;min-height:0;margin:0;padding:0 24px 14px;overflow-y:auto;overscroll-behavior:contain;list-style:none;display:flex;flex-direction:column;gap:8px;scrollbar-width:thin}
.tcm-list:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:-3px;border-radius:8px}
.tcm-round{flex:none;padding:12px 14px;border:1px solid var(--dsw-alias-border-l1);border-radius:10px;background:var(--dsw-alias-bg-layer-1)}
.tcm-round-top{display:flex;flex-wrap:wrap;align-items:center;gap:4px 10px}
.tcm-round-index{flex:none;color:var(--dsw-alias-label-secondary);font-size:12px;line-height:20px;font-variant-numeric:tabular-nums;white-space:nowrap}
.tcm-round-model{min-width:0;color:var(--dsw-alias-label-primary);font-size:13px;line-height:20px;font-weight:500;overflow-wrap:anywhere}
.tcm-round-cost{flex:none;margin-left:auto;color:var(--dsw-alias-label-primary);font-size:14px;line-height:20px;font-weight:600;font-variant-numeric:tabular-nums;white-space:nowrap}
.tcm-round-cost--unpriced{color:var(--dsw-alias-label-secondary);font-weight:500}
.tcm-round-tokens{display:flex;flex-wrap:wrap;align-items:baseline;gap:3px 14px;margin-top:7px;color:var(--dsw-alias-label-secondary);font-size:12px;line-height:18px;font-variant-numeric:tabular-nums}
.tcm-round-partial{display:flex;align-items:flex-start;gap:6px;margin:6px 0 0;color:var(--dsw-alias-label-secondary);font-size:11px;line-height:16px}
.tcm-round-partial::before{content:"";flex:none;width:6px;height:6px;margin-top:5px;border-radius:50%;background:var(--dsw-alias-state-warn-primary)}
.tcm-token{display:inline-flex;align-items:baseline;gap:4px;white-space:nowrap}
.tcm-token-value{color:var(--dsw-alias-label-primary);font-weight:500}
.tcm-empty{flex:1 1 auto;min-height:160px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;padding:20px 24px 30px;text-align:center}
.tcm-empty-icon{display:inline-flex;align-items:center;justify-content:center;width:42px;height:42px;margin-bottom:4px;border-radius:50%;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-secondary)}
.tcm-empty-icon svg{width:24px;height:24px}
.tcm-empty-title{margin:0;color:var(--dsw-alias-label-primary);font-size:13px;line-height:20px;font-weight:600}
.tcm-empty-hint{max-width:380px;margin:0;color:var(--dsw-alias-label-secondary);font-size:12px;line-height:18px}
.tcm-footer{flex:none;padding:10px 24px 14px;border-top:1px solid var(--dsw-alias-border-l1);color:var(--dsw-alias-label-secondary);font-size:11px;line-height:16px}
.tcm-footer p{margin:0}
@media (max-width:560px){
  .tcm-backdrop{padding:8px;align-items:stretch}
  .tcm-panel{width:100%;max-height:100%;border-radius:14px}
  .tcm-header{padding:16px 16px 12px}
  .tcm-summary{margin:0 16px 14px;padding:14px}
  .tcm-total{font-size:26px;line-height:34px}
  .tcm-list-head{padding:0 16px 8px}
  .tcm-list{padding:0 16px 12px}
  .tcm-empty{padding-left:16px;padding-right:16px}
  .tcm-footer{padding:10px 16px 12px}
}`;

    function CoinIcon({ size = 14 }) {
      return h('svg', {
        viewBox: '0 0 36 36',
        width: size,
        height: size,
        'aria-hidden': 'true',
        focusable: 'false',
      },
      h('circle', { cx: 17, cy: 18, r: 11, fill: 'currentColor', opacity: 0.16 }),
      h('circle', { cx: 17, cy: 18, r: 9.4, fill: 'none', stroke: 'currentColor', strokeWidth: 2 }),
      h('path', {
        d: 'M12.8 13.2 17 18.3l4.2-5.1M17 18.3v5.8M13.3 19.9h7.4M13.3 22.5h7.4',
        fill: 'none',
        stroke: 'currentColor',
        strokeWidth: 2,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
      }),
      h('circle', { cx: 27.5, cy: 10.5, r: 3.4, fill: 'currentColor' }));
    }

    function CloseIcon() {
      return h('svg', { viewBox: '0 0 20 20', 'aria-hidden': 'true', focusable: 'false' },
        h('path', {
          d: 'M5 5l10 10M15 5 5 15',
          fill: 'none',
          stroke: 'currentColor',
          strokeWidth: 1.8,
          strokeLinecap: 'round',
        }));
    }

    function currencySymbol(currency) {
      return currency === 'USD' ? '$' : '¥';
    }

    function formatMoney(value, currency) {
      const amount = new Intl.NumberFormat(undefined, {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      }).format(Number.isFinite(value) ? value : 0);
      return `${currencySymbol(currency)}${amount}`;
    }

    function formatInteger(value) {
      return new Intl.NumberFormat(undefined, { maximumFractionDigits: 0 }).format(value);
    }

    function formatBeijingTime(timestamp) {
      const date = new Date(timestamp + 8 * 60 * 60 * 1000);
      if (Number.isNaN(date.getTime())) return '';
      const pad = (part) => String(part).padStart(2, '0');
      return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())} ${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}:${pad(date.getUTCSeconds())}`;
    }

    function normalizeView(value) {
      if (value === null || typeof value !== 'object' || !Array.isArray(value.turns)) return EMPTY_VIEW;
      return {
        currency: value.currency === 'USD' ? 'USD' : 'CNY',
        totalCost: Number.isFinite(value.totalCost) ? value.totalCost : 0,
        unpricedCalls: Number.isFinite(value.unpricedCalls) ? value.unpricedCalls : 0,
        totalTokens: Number.isFinite(value.totalTokens) ? value.totalTokens : 0,
        turns: value.turns,
      };
    }

    function tokenParts(turn, t) {
      const parts = [];
      const add = (key, value) => parts.push({ key, label: t(key), value });
      if (turn.inputTokens > 0 || (turn.cacheReadTokens === 0 && turn.cacheWriteTokens === 0)) {
        add('tokens.cacheMiss', turn.inputTokens);
      }
      if (turn.cacheReadTokens > 0) add('tokens.cacheHit', turn.cacheReadTokens);
      if (turn.cacheWriteTokens > 0) add('tokens.cacheWrite', turn.cacheWriteTokens);
      add('tokens.output', turn.outputTokens);
      return parts;
    }

    function RoundCard({ round, view, t }) {
      const currency = view.currency;
      const models = round.models.length > 0 ? round.models.join(' / ') : t('round.modelUnknown');
      const unpriced = round.cost === null || round.cost === undefined;
      const costText = unpriced ? t('round.unpriced') : formatMoney(round.cost, currency);
      const costTitle = t('round.costTitle', {
        turn: formatInteger(round.turn),
        count: formatInteger(round.callCount),
      });
      return h('li', { className: 'tcm-round' },
        h('div', { className: 'tcm-round-top' },
          h('span', { className: 'tcm-round-index' },
            t('round.index', { turn: formatInteger(round.turn) }),
            ' · ',
            formatBeijingTime(round.firstTime)),
          h('span', { className: 'tcm-round-model' }, models),
          h('span', {
            className: unpriced ? 'tcm-round-cost tcm-round-cost--unpriced' : 'tcm-round-cost',
            title: costTitle,
          }, costText)),
        h('div', { className: 'tcm-round-tokens' },
          tokenParts(round, t).map((part, index) => h('span', {
            className: 'tcm-token',
            key: `${part.key}-${index}`,
          },
          h('span', { className: 'tcm-token-label' }, part.label),
          h('span', { className: 'tcm-token-value' }, formatInteger(part.value))))),
        round.unpricedCalls > 0
          ? h('p', { className: 'tcm-round-partial' },
            t('round.partial', { count: formatInteger(round.unpricedCalls) }))
          : null);
    }

    function CostMeter({ useProjection, t }) {
      const projection = useProjection('tokenCost');
      const view = normalizeView(projection);
      const [open, setOpen] = useState(false);
      const panelRef = useRef(null);
      const closeRef = useRef(null);
      const titleId = useId();
      const currency = view.currency;
      const totalText = formatMoney(view.totalCost, currency);
      const roundCountText = formatInteger(view.turns.length);
      const ariaLabel = view.unpricedCalls > 0
        ? t('pill.ariaPartial', {
          total: totalText,
          rounds: roundCountText,
          unpriced: formatInteger(view.unpricedCalls),
        })
        : t('pill.aria', { total: totalText, rounds: roundCountText });
      const rounds = view.turns.slice().reverse();

      useEffect(() => {
        if (!open) return undefined;
        const previousFocus = document.activeElement;
        const previousOverflow = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
        const focusFrame = requestAnimationFrame(() => {
          if (closeRef.current) closeRef.current.focus();
        });
        const onKeyDown = (event) => {
          if (event.key === 'Escape') {
            event.preventDefault();
            event.stopPropagation();
            setOpen(false);
            return;
          }
          if (event.key !== 'Tab') return;
          const panel = panelRef.current;
          if (!panel) return;
          const focusables = panel.querySelectorAll(
            'button:not([disabled]),[href],input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])',
          );
          if (focusables.length === 0) {
            event.preventDefault();
            panel.focus();
            return;
          }
          const first = focusables[0];
          const last = focusables[focusables.length - 1];
          const active = document.activeElement;
          if (event.shiftKey) {
            if (active === first || !panel.contains(active)) {
              event.preventDefault();
              last.focus();
            }
          } else if (active === last || !panel.contains(active)) {
            event.preventDefault();
            first.focus();
          }
        };
        document.addEventListener('keydown', onKeyDown, true);
        return () => {
          cancelAnimationFrame(focusFrame);
          document.removeEventListener('keydown', onKeyDown, true);
          document.body.style.overflow = previousOverflow;
          if (previousFocus && typeof previousFocus.focus === 'function' && previousFocus.isConnected) {
            previousFocus.focus();
          }
        };
      }, [open]);

      const dialog = open
        ? createPortal(h('div', {
          className: 'tcm-backdrop',
          onMouseDown: (event) => {
            if (event.target === event.currentTarget) setOpen(false);
          },
        }, h('div', {
          ref: panelRef,
          className: 'tcm-panel',
          role: 'dialog',
          'aria-modal': 'true',
          'aria-labelledby': titleId,
          tabIndex: -1,
        },
        h('div', { className: 'tcm-header' },
          h('div', null,
            h('h2', { id: titleId, className: 'tcm-title' },
              h('span', { className: 'tcm-title-icon' }, h(CoinIcon, { size: 22 })),
              t('dialog.title')),
            h('p', { className: 'tcm-subtitle' }, t('dialog.subtitle'))),
          h('button', {
            ref: closeRef,
            type: 'button',
            className: 'tcm-close',
            'aria-label': t('dialog.close'),
            title: t('dialog.close'),
            onClick: () => setOpen(false),
          }, h(CloseIcon))),
        h('section', { className: 'tcm-summary', 'aria-label': t('summary.total') },
          h('div', { className: 'tcm-summary-head' },
            h('p', { className: 'tcm-kicker' }, t('summary.total')),
            h('span', { className: 'tcm-chip' }, t('dialog.estimate', { currency }))),
          h('p', { className: 'tcm-total' }, totalText),
          h('p', { className: 'tcm-meta' },
            h('span', null, t('summary.rounds', { count: roundCountText })),
            h('span', { 'aria-hidden': 'true' }, '·'),
            h('span', null, t('summary.tokens', { count: formatInteger(view.totalTokens) }))),
          view.unpricedCalls > 0
            ? h('p', { className: 'tcm-partial' }, t('summary.partial', { count: formatInteger(view.unpricedCalls) }))
            : null),
        rounds.length > 0
          ? h(React.Fragment, null,
            h('div', { className: 'tcm-list-head' },
              h('h3', { className: 'tcm-list-title' }, t('list.title')),
              h('span', { className: 'tcm-list-order' }, t('list.order'))),
            h('ol', {
              className: 'tcm-list',
              tabIndex: 0,
              'aria-label': t('list.title'),
            },
              rounds.map((round) => h(RoundCard, {
                key: round.turn,
                round,
                view,
                t,
              }))))
          : h('div', { className: 'tcm-empty' },
            h('span', { className: 'tcm-empty-icon' }, h(CoinIcon, { size: 24 })),
            h('p', { className: 'tcm-empty-title' }, t('empty.title')),
            h('p', { className: 'tcm-empty-hint' }, t('empty.hint'))),
        h('div', { className: 'tcm-footer' },
          h('p', null, t('footer.note', { currency }))),
        )), document.body)
        : null;

      return h(React.Fragment, null,
        h('style', null, CSS),
        h('span', { className: 'tcm-dock' },
          h('button', {
            type: 'button',
            className: 'tcm-pill',
            'aria-haspopup': 'dialog',
            'aria-expanded': open,
            'aria-label': ariaLabel,
            title: t('dialog.title'),
            onClick: () => setOpen((value) => !value),
          },
          h(CoinIcon),
          h('span', { className: 'tcm-pill-label' }, t('pill.label', { total: totalText })))),
        dialog);
    }

    function makeSlot(ctx) {
      return function TokenCostMeterSlot(props) {
        const [, forceRender] = useState(0);
        useEffect(() => ctx.locale.subscribe(() => forceRender((value) => value + 1)), []);
        if (typeof props.useProjection !== 'function') return null;
        return h(CostMeter, { useProjection: props.useProjection, t: ctx.locale.bind(NS) });
      };
    }

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, { zh: ZH, en: EN }), 'token-cost-meter: locale');
        const t = ctx.locale.bind(NS);
        const Slot = makeSlot(ctx);
        ctx.slots.inject('conversation.composer.dock', () => ctx.slots.register({
          name: 'conversation.composer.dock',
          id: 'token-cost-meter',
          order: 2,
          label: () => t('slot.label'),
        }, Slot));
      },
    };
  },
});
