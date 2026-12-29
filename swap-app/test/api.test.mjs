// Agent API (svagbot.com/api/v1 + /mcp) — offline: upstreams (KyberSwap, LI.FI, GeckoTerminal, DexScreener) are stubbed
// on globalThis.fetch, the RPC is a stub client. Includes the PROOF that an API swap is a SITE trade for the payout
// worker: the returned tx goes through payout-agent/lib/site.mjs siteCheck unchanged (EOA + smart-wallet bundles).
//   node --test test/api.test.mjs
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { encodeFunctionData, decodeFunctionData, erc20Abi, concatHex } from 'viem';
import { Attribution } from 'ox/erc8021';
import { handle, tools, openapi, index, payment, _resetRate, rateStep } from '../api/server.mjs';
import { ROUTES, match, validate } from '../api/registry.mjs';
import { swap, quote, pair, amountIn, slippage } from '../api/endpoints/trade.mjs';
import { _resetTokenCache, fromGecko, fromDex } from '../api/endpoints/token.mjs';
import { TOKENS, SITE_SUFFIX, ELIGIBILITY } from '../api/tokens.mjs';
import { ROUTER_ABI } from '../src/verify.js';
import { KYBER_ROUTER, LIFI_DIAMOND } from '../src/routes.js';
import { siteCheck, SITE_ROUTERS, SITE_CODE } from '../../payout-agent/lib/site.mjs';
import { smartWallet, bundleTx, EXECUTE_BATCH_ABI } from './spec-wallet.mjs';
import { sendRaw } from '../src/wallet.js';

const ME = '0x1111111111111111111111111111111111111111';
const OTHER_ADDR = '0x2222222222222222222222222222222222222222';
const realFetch = globalThis.fetch;
let up = {};   // knobs for the stubbed upstreams
beforeEach(() => { up = { impactUsd: [100, 99], lifi: false, gecko: true }; _resetRate(); _resetTokenCache(); globalThis.fetch = stub; });

// ---- stubbed upstreams: a Kyber route + a build whose calldata passes the REAL S1 verifier ----
async function stub(url, init = {}) {
  const u = String(url), J = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { 'content-type': 'application/json' } });
  if (u.includes('/routes?')) {
    const q = new URL(u).searchParams;
    return J({ code: 0, data: { routerAddress: KYBER_ROUTER, routeSummary: { tokenIn: q.get('tokenIn'), tokenOut: q.get('tokenOut'), amountIn: q.get('amountIn'),
      amountOut: '5000000000000000000000', amountInUsd: String(up.impactUsd[0]), amountOutUsd: String(up.impactUsd[1]), gasUsd: '0.01', route: [[{ exchange: 'uniswap-v4-o1' }]] } } });
  }
  if (u.endsWith('/route/build')) {
    const b = JSON.parse(init.body), rs = b.routeSummary, amt = BigInt(rs.amountIn), out = BigInt(rs.amountOut);
    const data = encodeFunctionData({ abi: ROUTER_ABI, functionName: 'swap', args: [{ callTarget: OTHER_ADDR, approveTarget: OTHER_ADDR, targetData: '0x',
      desc: { srcToken: rs.tokenIn, dstToken: rs.tokenOut, srcReceivers: [], srcAmounts: [amt], feeReceivers: [], feeAmounts: [], dstReceiver: b.recipient,
        amount: amt, minReturnAmount: out * BigInt(10000 - b.slippageTolerance) / 10000n, flags: 0n, permit: '0x' }, clientData: '0x' }] });
    const native = rs.tokenIn.toLowerCase() === TOKENS.ETH.addr.toLowerCase();
    return J({ code: 0, data: { routerAddress: KYBER_ROUTER, amountIn: rs.amountIn, amountOut: rs.amountOut, data, transactionValue: native ? rs.amountIn : '0' } });
  }
  if (u.includes('li.quest')) return J({ message: 'no route' }, 404);
  if (u.includes('geckoterminal')) return up.gecko ? J({ data: { attributes: { base_token_price_usd: '0.00002', base_token_price_quote_token: '0.00000017', price_change_percentage: { h24: '-1.5' },
    volume_usd: { h24: '4400' }, reserve_in_usd: '15000', fdv_usd: '20000', market_cap_usd: null, transactions: { h24: { buys: 3, sells: 4, buyers: 2, sellers: 3 } } } } }) : J({}, 500);
  if (u.includes('dexscreener')) return J({ pair: { priceUsd: '0.000021', priceNative: '0.00000018', priceChange: { h24: 2 }, volume: { h24: 5000 }, liquidity: { usd: 16000 }, fdv: 21000, txns: { h24: { buys: 5, sells: 6 } } } });
  return realFetch(url, init);
}
const client = (o = {}) => ({ readContract: async () => o.allowance ?? 0n, call: async () => { if (o.revert) throw new Error('execution reverted: STF'); return { data: '0x' }; },
  estimateGas: async () => 400000n });
const req = (path, { method = 'GET', country = 'DE', body } = {}) => new Request('https://svagbot.com/api/v1/' + path, { method, headers: { 'x-vercel-ip-country': country, 'content-type': 'application/json' }, body: body && JSON.stringify(body) });
const call = async (path, o) => { const r = await handle(req(path, o), path.split('?')[0]); return { status: r.status, headers: r.headers, body: r.status === 202 || r.status === 204 ? null : await r.json() }; };
const mcp = async (msg, country = 'DE') => { const r = await handle(new Request('https://svagbot.com/mcp', { method: 'POST', headers: { 'x-vercel-ip-country': country, 'content-type': 'application/json' }, body: JSON.stringify(msg) }), '__mcp'); return { status: r.status, body: r.status === 202 ? null : await r.json() }; };

// ---------------- registry ----------------
test('registry: unique names/paths, schema, all v1 routes free; MCP tools + OpenAPI + index are generated from it', () => {
  assert.equal(new Set(ROUTES.map((r) => r.name)).size, ROUTES.length);
  assert.equal(new Set(ROUTES.map((r) => r.method + r.path)).size, ROUTES.length);
  for (const r of ROUTES) {
    assert.match(r.name, /^[a-z][a-z0-9_]{2,63}$/); assert.ok(['GET', 'POST'].includes(r.method)); assert.ok(r.path.startsWith('/'));
    assert.equal(r.params.type, 'object'); assert.ok(r.rate > 0); assert.equal(typeof r.handler, 'function'); assert.ok(r.summary.length > 20);
    assert.equal(r.price, null, 'v1 has no paid routes');
    if (r.geo) assert.ok(!r.cache, 'geo routes are never CDN-cached');
  }
  assert.deepEqual(tools().map((t) => t.name), ROUTES.map((r) => r.name));
  assert.deepEqual(Object.keys(openapi('https://x').paths).sort(), ROUTES.map((r) => '/api/v1' + r.path).sort());
  assert.deepEqual(index('https://x').endpoints.map((e) => e.name), ROUTES.map((r) => r.name));
  assert.deepEqual(ROUTES.filter((r) => r.geo).map((r) => r.name).sort(), ['launchpad_build_swap', 'launchpad_token_quote', 'svag_build_swap', 'svag_quote']);
});
test('adding a route = one registry entry → new HTTP endpoint AND new MCP tool, no other code', async () => {
  ROUTES.push({ name: 'svag_test_echo', title: 'echo', method: 'GET', path: '/echo/{word}', summary: 'test-only echo route for the registry test', params: { type: 'object', properties: { word: { type: 'string' } }, required: ['word'] }, rate: 5, price: null, handler: (a) => ({ said: a.word }) });
  try {
    assert.deepEqual((await call('echo/hi')).body, { said: 'hi' });
    assert.ok(tools().some((t) => t.name === 'svag_test_echo'));
    const r = await mcp({ jsonrpc: '2.0', id: 9, method: 'tools/call', params: { name: 'svag_test_echo', arguments: { word: 'yo' } } });
    assert.deepEqual(r.body.result.structuredContent, { said: 'yo' });
  } finally { ROUTES.pop(); }
});
test('x402 slot: a priced route fails closed (501) until a payment module exists — never served free by accident', async () => {
  ROUTES.push({ name: 'svag_test_paid', title: 'paid', method: 'GET', path: '/paid', summary: 'test-only priced route for the payment slot', params: { type: 'object', properties: {} }, rate: 5, price: { usd: '0.01' }, handler: () => ({ secret: 1 }) });
  try { const r = await call('paid'); assert.equal(r.status, 501); assert.equal(r.body.error.code, 'payment_unavailable'); } finally { ROUTES.pop(); }
  assert.equal(typeof payment.check, 'function');
});
test('match + validate: path params, 404/405, enum case, patterns, integer bounds', async () => {
  assert.equal(match('GET', '/earned/0xabc').pathParams.address, '0xabc');
  assert.equal(match('GET', '/nope'), null);
  assert.ok(match('GET', '/swap').wrongMethod);
  assert.equal((await call('swap')).status, 405);
  assert.equal((await call('nope')).status, 404);
  const q = ROUTES.find((r) => r.name === 'svag_quote');
  assert.deepEqual(validate(q, { side: 'BUY', token: 'antc', amount: '1.5' }).args, { side: 'buy', token: 'ANTc', amount: '1.5' });
  assert.ok(validate(q, { side: 'buy', token: 'DOGE', amount: '1' }).errs.length);
  assert.ok(validate(q, { side: 'buy', token: 'ETH', amount: '-1' }).errs.length);
  assert.ok(validate(q, { side: 'buy', token: 'ETH', amount: '1', slippageBps: '9999' }).errs.length);
  assert.ok(validate(q, { side: 'buy', token: 'ETH', amount: '1', from: '0x12' }).errs.length);
  assert.equal((await call('quote?side=buy&token=ETH')).status, 400);
  assert.throws(() => pair('hold', 'ETH')); assert.throws(() => amountIn('1.0000001', TOKENS.USDC)); assert.equal(slippage(undefined, 0), 250); assert.equal(slippage(undefined, 1), 500);
});

// ---------------- geo ----------------
test('U.S. geoblock covers quote + swap (HTTP and MCP), fail-closed on unknown country; stats stay open', async () => {
  for (const c of ['US', 'PR', 'GU', '']) {
    const q = await call('quote?side=buy&token=ETH&amount=0.01', { country: c });
    assert.equal(q.status, 451, 'quote ' + c); assert.ok(q.body.error.message.includes(ELIGIBILITY));
    assert.equal((await call('swap', { method: 'POST', country: c, body: { side: 'buy', token: 'ETH', amount: '0.01', from: ME } })).status, 451, 'swap ' + c);
    const m = await mcp({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'svag_build_swap', arguments: { side: 'buy', token: 'ETH', amount: '0.01', from: ME } } }, c);
    assert.equal(m.body.result.isError, true); assert.match(m.body.result.content[0].text, /region/);
  }
  assert.equal((await call('token', { country: 'US' })).status, 200);
  assert.equal((await call('earn-stocks', { country: 'US' })).status, 200);
  assert.equal((await call('quote?side=buy&token=ETH&amount=0.01', { country: 'DE' })).status, 200);
});

// ---------------- rate limit ----------------
test('rate limit per IP per route → 429 with retry-after', async () => {
  const r = ROUTES.find((x) => x.name === 'svag_build_swap');
  for (let i = 0; i < r.rate; i++) rateStep(r, '9.9.9.9', 1000);
  assert.throws(() => rateStep(r, '9.9.9.9', 1000), (e) => e.status === 429);
  rateStep(r, '8.8.8.8', 1000);                      // other IP unaffected
  rateStep(r, '9.9.9.9', 62_000);                    // window reset
  for (let i = 0; i < 60; i++) await call('earn-stocks');
  const x = await call('earn-stocks'); assert.equal(x.status, 429); assert.ok(Number(x.headers.get('retry-after')) > 0);
});

// ---------------- MCP ----------------
test('MCP: initialize (version negotiation), notifications → 202, tools/list, ping, errors, GET → description (JSON) / page (HTML), PUT → 405', async () => {
  const i = await mcp({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '1' } } });
  assert.equal(i.body.result.protocolVersion, '2025-06-18'); assert.ok(i.body.result.capabilities.tools); assert.equal(i.body.result.serverInfo.name, 'svagbot');
  assert.equal((await mcp({ jsonrpc: '2.0', id: 2, method: 'initialize', params: { protocolVersion: '1999-01-01' } })).body.result.protocolVersion, '2025-11-25');
  assert.equal((await mcp({ jsonrpc: '2.0', method: 'notifications/initialized' })).status, 202);
  const l = await mcp({ jsonrpc: '2.0', id: 3, method: 'tools/list' });
  assert.equal(l.body.result.tools.length, ROUTES.length);
  for (const t of l.body.result.tools) { assert.equal(t.inputSchema.type, 'object'); assert.equal(t.annotations.destructiveHint, false); }
  assert.deepEqual((await mcp({ jsonrpc: '2.0', id: 4, method: 'ping' })).body.result, {});
  assert.equal((await mcp({ jsonrpc: '2.0', id: 5, method: 'resources/list' })).body.error.code, -32601);
  assert.equal((await mcp({ jsonrpc: '2.0', id: 6, method: 'tools/call', params: { name: 'nope' } })).body.error.code, -32602);
  const bad = await mcp({ jsonrpc: '2.0', id: 7, method: 'tools/call', params: { name: 'svag_quote', arguments: { side: 'buy' } } });
  assert.equal(bad.body.result.isError, true);
  const g = await handle(new Request('https://svagbot.com/mcp'), '__mcp'); assert.equal(g.status, 200); const gj = await g.json(); assert.equal(gj.server.name, 'svagbot'); assert.equal(gj.tools.length, ROUTES.length);
  const gh = await handle(new Request('https://svagbot.com/mcp', { headers: { accept: 'text/html' } }), '__mcp'); assert.ok(gh.headers.get('content-type').includes('text/html')); const html = await gh.text(); for (const r of ROUTES) assert.ok(html.includes(r.name), r.name); assert.ok(!/cashback|rebate|75%/i.test(html));
  const pu = await handle(new Request('https://svagbot.com/mcp', { method: 'PUT' }), '__mcp'); assert.equal(pu.status, 405);
  const p = await handle(new Request('https://svagbot.com/mcp', { method: 'POST', body: '{nope' }), '__mcp'); assert.equal((await p.json()).error.code, -32700);
  const s = await mcp({ jsonrpc: '2.0', id: 8, method: 'tools/call', params: { name: 'svag_token_stats', arguments: {} } });
  assert.equal(s.body.result.structuredContent.priceUsd, 0.00002);
});

// ---------------- token stats ----------------
test('token stats: GeckoTerminal first, DexScreener fallback, CDN-cacheable', async () => {
  const a = await call('token'); assert.equal(a.status, 200); assert.equal(a.body.source, 'geckoterminal'); assert.equal(a.body.marketCapUsd, 20000);
  assert.match(a.headers.get('cache-control'), /s-maxage=30/);
  _resetTokenCache(); up.gecko = false;
  const b = await call('token'); assert.equal(b.body.source, 'dexscreener'); assert.equal(b.body.liquidityUsd, 16000);
  assert.throws(() => fromGecko({})); assert.throws(() => fromDex({}));
});

// ---------------- wording ----------------
test('public wording: no "cashback" / "rebate" / "75%" anywhere; exact eligibility line', async () => {
  const all = JSON.stringify([index('https://svagbot.com'), openapi('https://svagbot.com'), tools(), (await call('earn-stocks')).body,
    (await mcp({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} })).body]);
  assert.doesNotMatch(all, /cashback|rebate|75\s?%/i);
  assert.match(all, /50% more stocks/);
  assert.ok(all.includes('tokenized stocks are only available in eligible jurisdictions outside of the U.S.'));
});

// ---------------- quote + swap ----------------
test('quote: best route, min out at auto slippage, no-store', async () => {
  const r = await call('quote?side=buy&token=ETH&amount=0.01');
  assert.equal(r.status, 200); assert.equal(r.body.best.source, 'KyberSwap'); assert.equal(r.body.best.router, KYBER_ROUTER);
  assert.equal(r.body.amountInWei, '10000000000000000'); assert.equal(r.body.slippageMode, 'auto'); assert.equal(r.headers.get('cache-control'), 'no-store');
  const q = await quote({ side: 'sell', token: 'USDC', amount: '1000', slippageBps: 100 });
  assert.equal(q.tokenIn.symbol, 'SVAG'); assert.equal(q.slippageBps, 100);
});
test('swap (ETH in): verified tx to the pinned router, Builder Code appended once, simulated, gas hint', async () => {
  const s = await swap({ side: 'buy', token: 'ETH', amount: '0.01', from: ME }, { client: client() });
  assert.equal(s.tx.to, KYBER_ROUTER); assert.equal(s.tx.value, '10000000000000000'); assert.equal(s.approval, null);
  assert.ok(s.tx.data.toLowerCase().endsWith(SITE_SUFFIX.slice(2).toLowerCase()));
  assert.equal(s.tx.data.toLowerCase().split(SITE_SUFFIX.slice(2).toLowerCase()).length - 1, 1);
  assert.deepEqual(Attribution.fromData(s.tx.data).codes, ['bc_ofkgcsgc']);
  assert.equal(decodeFunctionData({ abi: ROUTER_ABI, data: s.tx.data }).args[0].desc.dstReceiver, ME);   // still decodes, output → caller
  assert.equal(s.simulation, 'ok'); assert.equal(s.tx.gas, '520000');
});
test('swap (ERC-20 in): exact-amount approval for the router, also with the code; no simulation until approved', async () => {
  const s = await swap({ side: 'sell', token: 'USDC', amount: '1000', from: ME }, { client: client({ allowance: 5n }) });
  assert.equal(s.approval.to, TOKENS.SVAG.addr); assert.equal(s.approval.spender, KYBER_ROUTER);
  const d = decodeFunctionData({ abi: erc20Abi, data: s.approval.data });
  assert.equal(d.functionName, 'approve'); assert.equal(d.args[0], KYBER_ROUTER); assert.equal(d.args[1], 1000n * 10n ** 18n);
  assert.match(s.simulation, /approve first/);
  const ok = await swap({ side: 'sell', token: 'USDC', amount: '1000', from: ME }, { client: client({ allowance: 10n ** 30n }) });
  assert.equal(ok.approval, null); assert.equal(ok.simulation, 'ok'); assert.equal(ok.tx.value, '0');
});
test('swap refuses: high price impact without acceptHighImpact, and a tx that would revert', async () => {
  up.impactUsd = [100, 90];
  await assert.rejects(swap({ side: 'buy', token: 'ETH', amount: '0.01', from: ME }, { client: client() }), (e) => e.status === 422 && e.code === 'high_price_impact');
  const s = await swap({ side: 'buy', token: 'ETH', amount: '0.01', from: ME, acceptHighImpact: true }, { client: client() }); assert.equal(s.priceImpactPct, 10);
  up.impactUsd = [100, 99];
  await assert.rejects(swap({ side: 'buy', token: 'ETH', amount: '0.01', from: ME }, { client: client({ revert: true }) }), (e) => e.status === 422 && e.code === 'would_revert');
});

// ---------------- PROOF: the worker counts an API swap as a SITE trade ----------------
test('payout agent siteCheck: API swap tx = site trade (EOA, smart wallet with/without the dataSuffix capability)', async () => {
  // same routers on both sides (routes.js ↔ worker)
  for (const r of [KYBER_ROUTER, LIFI_DIAMOND]) assert.ok(SITE_ROUTERS.includes(r.toLowerCase()));
  assert.equal(SITE_CODE, 'bc_ofkgcsgc');
  const s = await swap({ side: 'buy', token: 'ETH', amount: '0.01', from: ME }, { client: client() });
  // (1) EOA sends tx as returned
  assert.deepEqual(siteCheck({ to: s.tx.to, input: s.tx.data }, { trader: ME }), { site: true, why: 'router+code', codes: ['bc_ofkgcsgc'] });
  // (2) smart wallet sends it as one plain call (suffix ends up inside executeBatch calldata)
  const plain = encodeFunctionData({ abi: EXECUTE_BATCH_ABI, functionName: 'executeBatch', args: [[{ target: s.tx.to, value: BigInt(s.tx.value), data: s.tx.data }]] });
  const op = (callData, sender = ME) => ({ sender, nonce: 0n, initCode: '0x', callData, callGasLimit: 1n, verificationGasLimit: 1n, preVerificationGas: 1n, maxFeePerGas: 1n, maxPriorityFeePerGas: 1n, paymasterAndData: '0x', signature: '0x' });
  assert.equal(siteCheck(bundleTx([op(plain)]), { trader: ME }).site, true);
  // (3) smart wallet via wallet_sendCalls + dataSuffix capability (the site's own wallet.js path, suffix at the END)
  const sw = smartWallet(ME);
  await sendRaw({ to: s.tx.to, data: s.tx.data.slice(0, -(SITE_SUFFIX.length - 2)), value: BigInt(s.tx.value) }, sw.wallet);
  assert.deepEqual(siteCheck(bundleTx(sw.userOps), { trader: ME }), { site: true, why: 'entrypoint+router+code', codes: ['bc_ofkgcsgc'] });
  // negatives: code stripped → not a site trade; someone else's userOp → not this trader's site trade
  assert.equal(siteCheck({ to: s.tx.to, input: s.tx.data.slice(0, -(SITE_SUFFIX.length - 2)) }).site, false);
  assert.equal(siteCheck(bundleTx([op(plain, OTHER_ADDR)]), { trader: ME }).site, false);
  assert.equal(concatHex(['0x', SITE_SUFFIX]).length > 2, true);
});

// ---------------- stocks leaderboard + live payouts (08.12) ----------------
test('payouts board: ranks wallets by total ANTc, newest payouts first, totals match the logs', async () => {
  const { board } = await import('../api/endpoints/board.mjs');
  const { _resetEarnIndex } = await import('../api/endpoints/earn.mjs');
  _resetEarnIndex();
  const A = '0xaAaAaAaaAaAaAaaAaAAAAAAAAaaaAaAaAaaAaaAa', B = '0xbBbBBBBbbBBBbbbBbbBbbbbBBbBbbbbBbBbbBBbB';
  const log = (to, v, block, li, ts) => ({ args: { to, value: v }, blockNumber: block, transactionHash: '0x' + String(block).padStart(64, '0'), logIndex: li, blockTimestamp: ts });
  const logs = [log(A, 100n, 62590656n, 0, 1764172506n), log(B, 500n, 62600000n, 0, 1764174000n), log(A, 300n, 62700000n, 1, 1764190000n)];
  const stubClient = { getBlockNumber: async () => 62700100n, getLogs: async ({ fromBlock, toBlock }) => logs.filter((l) => l.blockNumber >= fromBlock && l.blockNumber <= toBlock) };
  const r = await board({}, { client: stubClient, now: Date.now() });
  assert.deepEqual(r.totals, { antc: '0.000009', payouts: 3, wallets: 2 });
  assert.equal(r.leaderboard[0].address, B); assert.equal(r.leaderboard[0].totalAntc, '0.000005');
  assert.equal(r.leaderboard[1].address, A); assert.equal(r.leaderboard[1].payouts, 2); assert.equal(r.leaderboard[1].lastAt, new Date(1764190000 * 1000).toISOString());
  assert.equal(r.recent[0].amountAntc, '0.000003'); assert.equal(r.recent.at(-1).address, A);
  assert.ok(r.recent[0].basescan.startsWith('https://basescan.org/tx/0x'));
  assert.doesNotMatch(JSON.stringify(r), /cashback|rebate|75\s?%/i);
  const route = ROUTES.find((x) => x.path === '/payouts');
  assert.equal(route.name, 'svag_stocks_leaderboard'); assert.equal(route.geo, undefined); assert.equal(route.cache, 10);
  _resetEarnIndex();
});
