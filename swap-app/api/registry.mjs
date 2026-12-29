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
import { launchedQuote, launchedSwap } from './endpoints/trade.mjs';
import { launches, launch, trades, holders, candles, burnAndDividends, creators, creator, SORTS, FRAMES } from './endpoints/launches.mjs';
import { overview, rewards, rewardsOn, burns, winners, wallet, agents, about, verify, launchGuide, pairs, launchPost } from './endpoints/project.mjs';
import { supply, supplyOf } from './endpoints/supply.mjs';
import { docsList, docsPage } from './endpoints/docs.mjs';

const ADDR = { type: 'string', pattern: '^0x[0-9a-fA-F]{40}$' };
const TRADE = {
  side: { type: 'string', enum: ['buy', 'sell'], description: 'buy = pay with `token`, get $SVAG; sell = pay $SVAG, get `token`' },
  token: { type: 'string', enum: OTHER, description: 'the other side of the trade' },
  amount: { type: 'string', pattern: '^[0-9]+(\\.[0-9]+)?$', description: 'amount you PAY, in token units (decimal string, e.g. "0.01")' },
  slippageBps: { type: 'integer', minimum: 10, maximum: 500, description: 'max slippage in basis points; omit for auto (2.5–5%, as on the site)' },
};

const S = (description, x = {}) => ({ type: 'string', description, ...x }), LIMIT = (max, def) => ({ type: 'integer', minimum: 1, maximum: max, description: `how many (default ${def})` });
const OFFSET = { type: 'integer', minimum: 0, maximum: 100000, description: 'skip this many (paging)' }, NUM = '^[0-9]+(\\.[0-9]+)?$', PCT = (d) => ({ type: 'integer', minimum: 0, maximum: 100, description: d });
const TOKEN = { ...ADDR, description: 'contract address of a token launched through @svag_bot (or $SVAG)' };
const LTRADE = { address: TOKEN, side: { type: 'string', enum: ['buy', 'sell'], description: 'buy = get the launched token; sell = pay with it' }, with: { type: 'string', enum: ['pair', 'ETH', 'USDC'], description: 'the other side: its paired asset (default), ETH or USDC' }, amount: TRADE.amount, slippageBps: TRADE.slippageBps };
const read = (name, title, path, summary, props, handler, x = {}) => ({ name, title, method: 'GET', path, summary, params: { type: 'object', properties: props, ...(x.required ? { required: x.required } : {}) }, rate: x.rate || 60, cache: x.cache ?? 15, price: null, readOnly: true, handler });

export const ROUTES = [
  read('svag_project_overview', 'The whole project at a glance', '/project', 'Everything svagbot.com shows in one answer: $SVAG price, ANTc paid to traders, $SVAG holder rewards, burns, Claude winners and launchpad totals. Start here.', {}, () => overview(), { cache: 30 }),
  { name: 'svag_token_stats', title: '$SVAG token stats', method: 'GET', path: '/token',
    summary: 'Live $SVAG numbers on Base: price (USD and ANTc), 24h change, 24h volume, liquidity, FDV/market cap, 24h trades.',
    params: { type: 'object', properties: {} }, rate: 60, cache: 30, price: null, readOnly: true,
    handler: () => tokenStats() },
  read('svag_supply', '$SVAG supply', '/supply', 'Max, total and circulating supply of $SVAG and how much is burned, read from the contract on Base.', {}, () => supply(), { cache: 60 }),
  read('svag_supply_number', 'One supply number', '/supply/{kind}', 'One $SVAG supply number as {"result": "…"}, the short form for price trackers.', { kind: { type: 'string', enum: ['total', 'circulating', 'max', 'burned'], description: 'which number' } }, (a) => supplyOf(a), { required: ['kind'], cache: 60 }),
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
      recent: { type: 'integer', minimum: 1, maximum: 100, description: 'latest payouts listed (default 25)' }, offset: { ...OFFSET, description: 'skip this many of the leaderboard (paging)' }, recentOffset: { ...OFFSET, description: 'skip this many payouts (paging, all of them are here)' } } },
    rate: 60, cache: 10, price: null, readOnly: true, handler: (a) => board(a) },
  read('svag_wallet', 'One wallet, seen from the project', '/wallets/{address}', 'Balances of a Base wallet, the ANTc it earned from trading $SVAG and its rank, $SVAG holder rewards it received, Claude prizes and dividends of launched tokens.', { address: { ...ADDR, description: 'any Base wallet' } }, (a) => wallet(a), { required: ['address'], rate: 20 }),
  read('svag_holder_rewards', '$SVAG holder rewards', '/holder-rewards', 'Daily rewards in ANTc for holders of 500,000+ $SVAG, paid from the $SVAG protocol revenue (0.2% of every trade of tokens launched through @svag_bot): totals, every day so far, when the next payout is and how much is collected for it.', { limit: LIMIT(365, 30) }, (a) => rewards(a), { cache: 60 }),
  read('svag_holder_rewards_day', 'Holder rewards of one day', '/holder-rewards/{date}', 'Every holder paid on one day, with the amount in ANTc and the transaction.', { date: S('day in UTC, YYYY-MM-DD', { pattern: '^20[0-9]{2}-[01][0-9]-[0-3][0-9]$' }), limit: LIMIT(1000, 100) }, (a) => rewardsOn(a), { required: ['date'], cache: 300 }),
  read('svag_burns', '$SVAG burns', '/burns', 'Every $SVAG burn with amount and transaction, the total burned and its share of the supply.', { limit: LIMIT(500, 25) }, (a) => burns(a), { cache: 30 }),
  read('svag_claude_winners', 'Claude subscription winners', '/winners', 'Wallets that won a Claude subscription by swapping $SVAG on svagbot.com, with the winning swap and the prize transaction.', { limit: LIMIT(200, 25) }, (a) => winners(a), { cache: 30 }),
  read('launchpad_tokens', 'Tokens launched through @svag_bot', '/launches', 'Every token launched through @svag_bot on o1 and Clanker: price, market cap, volume, trades, fees earned by creators and holders. Filter, search and sort; includes launchpad totals.', { search: S('name, ticker, contract or creator', { maxLength: 60 }), launchpad: { type: 'string', enum: ['o1', 'clanker'], description: 'only this launchpad' }, pair: S('only this paired asset, e.g. ETH or ANTc', { maxLength: 20 }), kind: { type: 'string', enum: ['crypto', 'stock'], description: 'paired with a coin or with a tokenized stock' }, sort: { type: 'string', enum: SORTS, description: 'highest / newest first (default new)' }, limit: LIMIT(200, 25), offset: OFFSET }, (a) => launches(a), { cache: 5 }),
  read('launchpad_token', 'One launched token in detail', '/launches/{token}', 'One token launched through @svag_bot (or $SVAG): market, tax and fee split, who earned what, pool, launch post and links.', { token: TOKEN }, (a) => launch(a), { required: ['token'], cache: 5 }),
  read('launchpad_token_trades', 'Latest trades of a launched token', '/launches/{token}/trades', 'Latest buys and sells of a token launched through @svag_bot (or $SVAG) with wallets, amounts and transactions.', { token: TOKEN, side: { type: 'string', enum: ['buy', 'sell'], description: 'only buys or only sells' }, limit: LIMIT(100, 25), cursor: S('nextCursor of the previous answer (o1 tokens, limit 100)', { pattern: '^[\\w.=-]{1,400}$' }) }, (a) => trades(a), { required: ['token'], rate: 30 }),
  read('launchpad_token_holders', 'Top holders of a launched token', '/launches/{token}/holders', 'Biggest holders of a token launched through @svag_bot (or $SVAG) with balance and share of the supply.', { token: TOKEN, limit: LIMIT(100, 25) }, (a) => holders(a), { required: ['token'], rate: 30, cache: 60 }),
  read('launchpad_token_candles', 'Price chart of a launched token', '/launches/{token}/candles', 'Price candles (open, high, low, close, volume in USD) of a token launched through @svag_bot (or $SVAG).', { token: TOKEN, interval: { type: 'string', enum: FRAMES, description: 'candle length (default 1h)' }, limit: LIMIT(500, 100) }, (a) => candles(a), { required: ['token'], rate: 20, cache: 60 }),
  read('launchpad_token_burn_and_dividends', 'Burn and dividends of a launched token', '/launches/{token}/burn-dividends', 'How much of a token launched through @svag_bot is burned or waiting to be burned, and what its holders get: share of every trade, paid asset, minimum holding, earned so far.', { token: TOKEN }, (a) => burnAndDividends(a), { required: ['token'], rate: 30, cache: 30 }),
  read('launchpad_creators', 'Top creators', '/creators', 'X accounts that launched tokens through @svag_bot, ranked by the fees they earned, with what the holders of their tokens earned.', { limit: LIMIT(200, 25) }, (a) => creators(a)),
  read('launchpad_creator', 'All launches of one X account', '/creators/{x}', 'All tokens one X account launched through @svag_bot, with market data per token and the sums: volume, trades, fees earned, also as a part of the fees of other people\'s tokens.', { x: S('X handle, with or without @', { pattern: '^@?\\w{1,15}$' }) }, (a) => creator(a), { required: ['x'] }),
  read('launchpad_how_to_launch', 'How to launch a token', '/launch-guide', 'How to launch a token on Base through @svag_bot: launchpads, costs, every option and its limits.', {}, () => launchGuide(), { cache: 300 }),
  read('launchpad_pairs', 'Assets to pair a new token with', '/pairs', 'All 550+ tokenized stocks and coins a new token can be paired with. Search by ticker or name.', { search: S('ticker or name, e.g. NVDA', { maxLength: 40 }), kind: { type: 'string', enum: ['stock', 'coin'], description: 'only stocks or only coins' }, limit: LIMIT(600, 50), offset: OFFSET }, (a) => pairs(a), { cache: 300 }),
  read('launchpad_launch_post', 'Write the launch post', '/launch-post', 'Turns launch settings into the exact X post for @svag_bot and a link that opens it on X. It launches nothing by itself: the token owner publishes the post.', {
    name: S('token name', { maxLength: 60 }), ticker: S('token ticker', { maxLength: 20 }), launchpad: { type: 'string', enum: ['o1', 'clanker'], description: 'where to launch' }, pair: S('paired asset, see launchpad_pairs (default ETH)', { maxLength: 20 }),
    buyTaxPct: S('1 to 10, default 1.5', { pattern: NUM }), sellTaxPct: S('1 to 10, default = buy tax', { pattern: NUM }), holdersPct: PCT('share of the fees for token holders'), burnPct: PCT('share of the fees that burns the token; the rest goes to the creator'), feesTo: S('who gets the creator part: X handle or 0x address (default you), or several people on Clanker as "30% @bob, 20% @ann" (percent of all creator fees, the rest stays with you)', { pattern: '^[0-9a-zA-Z_@%.,\\s]{1,400}$', maxLength: 400 }),
    devBuyEth: S('dev buy in ETH, up to 0.24', { pattern: NUM }), description: S('token description', { maxLength: 500 }), website: S('website', { maxLength: 200 }), x: S('X link or handle', { maxLength: 200 }), telegram: S('Telegram link', { maxLength: 200 }), logoAttached: { type: 'boolean', description: 'true = you attach the logo to the post' } }, (a) => launchPost(a), { cache: 60 }),
  { ...read('launchpad_token_quote', 'Quote a launched token', '/launched-quote', 'Best price to buy or sell a token launched through @svag_bot against its paired asset, ETH or USDC. Read-only.', { ...LTRADE, from: { ...ADDR, description: 'optional: your address (more exact quote)' } }, (a) => launchedQuote(a), { required: ['address', 'side', 'amount'], rate: 30 }), geo: true, cache: undefined },
  { name: 'launchpad_build_swap', title: 'Build an unsigned swap of a launched token', method: 'POST', path: '/launched-swap', geo: true,
    summary: 'Builds a verified, UNSIGNED swap transaction for a token launched through @svag_bot. `from` signs and sends it on Base. Nothing is signed or sent by svagbot.',
    params: { type: 'object', properties: { ...LTRADE, from: { ...ADDR, description: 'the wallet that will sign and send; also receives the output' }, acceptHighImpact: { type: 'boolean', description: 'required when price impact is above 5%' } }, required: ['address', 'side', 'amount', 'from'] },
    rate: 12, price: null, readOnly: true, handler: (a) => launchedSwap(a) },
  read('svag_verify_contract', 'Is this the real $SVAG?', '/verify/{address}', 'Fake check for a contract address: the official $SVAG, a token launched through @svag_bot, or neither.', { address: { ...ADDR, description: 'contract address to check' } }, (a) => verify(a), { required: ['address'], cache: 30 }),
  read('svag_about', 'About, FAQ and links', '/about', 'What svagbot is, the launch story, the FAQ, official contract and links, and what stays private.', {}, () => about(), { cache: 300 }),
  read('svag_docs', 'Docs: list and search', '/docs', 'All pages of svagbot.com/docs: the idea, $SVAG, earning stocks, holder rewards, the svagbot wallet, launching tokens, API. Search by words, then read a page with svag_docs_page.', { search: S('words to look for', { maxLength: 80 }) }, (a) => docsList(a), { cache: 300 }),
  read('svag_docs_page', 'Read one docs page', '/docs/{page}', 'The full text of one page of the docs as Markdown.', { page: S('page name from svag_docs, e.g. launch-on-o1', { pattern: '^[a-z0-9-]{1,40}$' }) }, (a) => docsPage(a), { required: ['page'], cache: 300 }),
  read('svag_agents', 'My onchain agents', '/agents', 'The three ERC-8004 agents behind svagbot with their wallets, agent cards and Builder Codes.', {}, () => agents(), { cache: 300 }),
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
    else { v = String(v).trim(); if (def.maxLength && v.length > def.maxLength) { errs.push(`${k} is longer than ${def.maxLength}`); continue; } if (def.enum && !def.enum.some((e) => e.toLowerCase() === v.toLowerCase())) { errs.push(`${k} must be one of ${def.enum.join(', ')}`); continue; } if (def.enum) v = def.enum.find((e) => e.toLowerCase() === v.toLowerCase()); if (def.pattern && !new RegExp(def.pattern).test(v)) { errs.push(`${k} is not valid`); continue; } }
    out[k] = v;
  }
  for (const k of s.required || []) if (out[k] === undefined) errs.push(`${k} is required`);
  return { args: out, errs };
}
