// THE route registry. One entry = one HTTP endpoint (/api/v1<path>) AND one MCP tool (name) AND one row in the
// /api/v1 index + OpenAPI. To add a feature (leaderboard, giveaways, launch kit…): write a handler, add an entry here.
//   name      MCP tool name (snake_case, stable)
//   method    GET (args from query/path) | POST (args from JSON body, query also accepted)
//   path      may hold {param} segments
//   params    JSON Schema (object) — validated + coerced for HTTP, used as-is for the MCP inputSchema
//   geo       true → blocked for U.S. visitors (same rule as svagbot.com/middleware.js)
//   rate      requests per minute per IP (per instance — a soft limit)
//   cache     seconds of public CDN cache (GET only, never for geo routes)
//   price     null = free. x402 slot: a later version sets e.g. { usd: '0.01', payTo } and the payment step in
//             server.mjs runs before the handler. v1 has no paid routes.
//   readOnly  MCP annotation (no route here sends anything; swap only BUILDS an unsigned tx)
import { tokenStats } from './endpoints/token.mjs';
import { quote, swap } from './endpoints/trade.mjs';
import { earned } from './endpoints/earn.mjs';
import { earnInfo } from './endpoints/info.mjs';
import { board } from './endpoints/board.mjs';
import { OTHER } from './tokens.mjs';

const ADDR = { type: 'string', pattern: '^0x[0-9a-fA-F]{40}$' };
const TRADE = {
  side: { type: 'string', enum: ['buy', 'sell'], description: 'buy = pay with `token`, get $SVAG; sell = pay $SVAG, get `token`' },
  token: { type: 'string', enum: OTHER, description: 'the other side of the trade' },
  amount: { type: 'string', pattern: '^[0-9]+(\\.[0-9]+)?$', description: 'amount you PAY, in token units (decimal string, e.g. "0.01")' },
  slippageBps: { type: 'integer', minimum: 10, maximum: 500, description: 'max slippage in basis points; omit for auto (2.5–5%, as on the site)' },
};

export const ROUTES = [
  { name: 'svag_token_stats', title: '$SVAG token stats', method: 'GET', path: '/token',
    summary: 'Live $SVAG numbers on Base: price (USD and ANTc), 24h change, 24h volume, liquidity, FDV/market cap, 24h trades.',
    params: { type: 'object', properties: {} }, rate: 60, cache: 30, price: null, readOnly: true,
    handler: () => tokenStats() },
  { name: 'svag_quote', title: 'Quote a $SVAG trade', method: 'GET', path: '/quote', geo: true,
    summary: 'Best price to buy or sell $SVAG against ETH, USDC or ANTc (KyberSwap + LI.FI, best output wins — same routing as svagbot.com). Read-only.',
    params: { type: 'object', properties: { ...TRADE, from: { ...ADDR, description: 'optional: your address (more exact LI.FI quote)' } }, required: ['side', 'token', 'amount'] },
    rate: 30, price: null, readOnly: true, handler: (a) => quote(a) },
  { name: 'svag_build_swap', title: 'Build an unsigned $SVAG swap', method: 'POST', path: '/swap', geo: true,
    summary: 'Builds a verified, UNSIGNED swap transaction (to/data/value) for `from` to sign and send on Base. Includes an exact-amount approval step when needed. Carries the svagbot Builder Code, so the trade gets 50% more stocks (ANTc). Nothing is signed or sent by svagbot.',
    params: { type: 'object', properties: { ...TRADE, from: { ...ADDR, description: 'the wallet that will sign and send; also receives the output' },
      acceptHighImpact: { type: 'boolean', description: 'required when price impact is above 5%' } }, required: ['side', 'token', 'amount', 'from'] },
    rate: 12, price: null, readOnly: true, handler: (a) => swap(a) },
  { name: 'svag_earned_stocks', title: 'Stocks earned by an address', method: 'GET', path: '/earned/{address}',
    summary: 'How much ANTc (Anthropic tokenized stock) an address has received for trading $SVAG, with every payout tx. Read from Base logs.',
    params: { type: 'object', properties: { address: { ...ADDR, description: 'trader wallet' }, limit: { type: 'integer', minimum: 1, maximum: 200, description: 'max payouts listed (default 50)' } }, required: ['address'] },
    rate: 20, cache: 15, price: null, readOnly: true, handler: (a) => earned(a) },
  { name: 'svag_earn_stocks_info', title: 'How "trade $SVAG, earn stocks" works', method: 'GET', path: '/earn-stocks',
    summary: 'How trading $SVAG earns ANTc stocks, who is eligible, and how svagbot trades get 50% more stocks.',
    params: { type: 'object', properties: {} }, rate: 60, cache: 300, price: null, readOnly: true, handler: () => earnInfo() },
  { name: 'svag_stocks_leaderboard', title: 'Stocks leaderboard + live payouts', method: 'GET', path: '/payouts',
    summary: 'Who earned the most ANTc (Anthropic tokenized stock) for trading $SVAG, the latest payouts with tx links, and all-time totals (ANTc paid, payouts, wallets). Read from Base logs.',
    params: { type: 'object', properties: { top: { type: 'integer', minimum: 1, maximum: 500, description: 'leaderboard size (default 25, max 500)' },
      recent: { type: 'integer', minimum: 1, maximum: 100, description: 'latest payouts listed (default 25)' } } },
    rate: 60, cache: 10, price: null, readOnly: true, handler: (a) => board(a) },
];

// path matcher: '/earned/{address}' ↔ '/earned/0xabc' → { address: '0xabc' }
export function match(method, path) {
  const segs = path.replace(/\/+$/, '').split('/');
  let wrongMethod = null;
  for (const r of ROUTES) {
    const rs = r.path.split('/');
    if (rs.length !== segs.length) continue;
    const p = {}; let ok = true;
    for (let i = 0; i < rs.length && ok; i++) {
      const m = /^\{(\w+)\}$/.exec(rs[i]);
      if (m) { if (!segs[i]) ok = false; else p[m[1]] = decodeURIComponent(segs[i]); } else ok = rs[i] === segs[i];
    }
    if (!ok) continue;
    if (r.method !== method && !(method === 'HEAD' && r.method === 'GET')) { wrongMethod = r; continue; }
    return { route: r, pathParams: p };
  }
  return wrongMethod ? { wrongMethod } : null;
}

// coerce + validate args against the route's JSON Schema (the subset used above)
export function validate(route, raw) {
  const s = route.params, out = {}, errs = [];
  for (const [k, def] of Object.entries(s.properties || {})) {
    let v = raw[k];
    if (v === undefined || v === null || v === '') continue;
    if (def.type === 'integer') { v = typeof v === 'number' ? v : Number(v); if (!Number.isInteger(v)) { errs.push(`${k} must be an integer`); continue; } if (def.minimum != null && v < def.minimum || def.maximum != null && v > def.maximum) { errs.push(`${k} must be ${def.minimum}–${def.maximum}`); continue; } }
    else if (def.type === 'boolean') { if (v === 'true' || v === true) v = true; else if (v === 'false' || v === false) v = false; else { errs.push(`${k} must be true or false`); continue; } }
    else { v = String(v); if (def.enum && !def.enum.some((e) => e.toLowerCase() === v.toLowerCase())) { errs.push(`${k} must be one of ${def.enum.join(', ')}`); continue; } if (def.enum) v = def.enum.find((e) => e.toLowerCase() === v.toLowerCase()); if (def.pattern && !new RegExp(def.pattern).test(v)) { errs.push(`${k} is not valid`); continue; } }
    out[k] = v;
  }
  for (const k of s.required || []) if (out[k] === undefined) errs.push(`${k} is required`);
  return { args: out, errs };
}
