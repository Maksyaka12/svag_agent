import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { newRec, addSwaps, market, parseSwap, prune, sig, DAY } from '../lib/market.mjs'; import { createEngine, makeRpc, SVAG } from '../lib/engine.mjs'; import { makeImages } from '../lib/images.mjs';
const now = Date.now(), CA = '0x' + 'a'.repeat(40), POOL = '0x' + '1'.repeat(64);
const o1 = (ca = CA, pool = POOL) => ({ token: { address: ca, decimals: 18, total_supply_raw: '1' + '0'.repeat(27), image_url: 'https://x.y/ipfs/abc' }, launch: { pool_id: pool, quote: { address: '0x' + '0'.repeat(40), decimals: 18, symbol: 'ETH' }, onchain: { block_number: 100 } }, pool: { token_is_currency0: false },
  market_data: { price: { quote: 1e-9, usd: 1e-6 }, market_cap: { quote: 1 }, quote_price: { usd: 1000 }, activity: { lifetime: { trades: 2, volume_quote_raw: '2000000000000000000' } }, fee_revenue: [{ creator_raw: '16000000000000000', protocol_raw: '10000000000000000' }] } });
const s = (k, b, ago, q, p = 1e-9) => ({ k, b, i: 0, t: now - ago, q: String(BigInt(Math.round(q * 1e6)) * 10n ** 12n), p });
const w = (v) => BigInt.asUintN(256, v).toString(16).padStart(64, '0');
const log = (pool, b, q, i = 0) => ({ topics: ['', pool], blockNumber: '0x' + b.toString(16), logIndex: '0x' + i.toString(16), transactionHash: '0x' + b + '_' + i, blockTimestamp: '0x' + Math.floor(now / 1000).toString(16), data: '0x' + w(-q) + w(5n) + w(1n << 96n) + w(1n) + w(1n) + w(1n) });

test('repeated swaps count once; 24 h window and change', () => {
  const r = newRec(CA); r.o1 = o1(); r.full = true;
  addSwaps(r, [s('a', 1, DAY + 5000, 1, 1e-9), s('b', 2, 5000, 1, 2e-9)], now); assert.equal(addSwaps(r, [s('b', 2, 5000, 1, 2e-9)], now), 0);
  const m = market(r, { usd: 1000, usd24: 500 }, now);
  assert.equal(m.activity.lifetime.trades, 2); assert.equal(m.activity['24h'].trades, 1); assert.equal(m.activity['24h'].volume_usd, 1000);
  assert.equal(m.change_24h, 300);   // token x2, ETH x2
  assert.equal(Math.round(m.market_cap.usd), 2000);
});
test('fees go up with the volume o1 has not indexed yet, never down', () => {
  const r = newRec(CA); r.o1 = o1(); r.full = true; addSwaps(r, [s('a', 1, 9, 1), s('b', 2, 8, 1), s('c', 3, 7, 2)], now);
  assert.equal(market(r, { usd: 1 }).fee_revenue[0].creator_raw, '32000000000000000');
  const e = newRec(CA); e.o1 = o1(); e.full = true; assert.equal(market(e, { usd: 1 }).fee_revenue[0].creator_raw, '16000000000000000');
});
test('swap log: |quote| amount, both currency orders', () => {
  assert.equal(parseSwap(log(POOL, 5, 7n), { token0: false, dec: 18, qdec: 18 }, 5).q, '7'); assert.equal(parseSwap(log(POOL, 5, 7n), { token0: true, dec: 18, qdec: 18 }, 5).q, '5');
});
const mk = (over = {}) => { const calls = { o1: 0 }; const all = [log(POOL, 150, 10n ** 18n), log(POOL, 160, 10n ** 18n)]; const head = { n: 1000 };
  const rpc = async (m, p) => { if (m === 'eth_blockNumber') return '0x' + head.n.toString(16); const f = parseInt(p[0].fromBlock, 16), t = parseInt(p[0].toBlock, 16); return all.filter((l) => p[0].topics[1].includes(l.topics[1]) && parseInt(l.blockNumber, 16) >= f && parseInt(l.blockNumber, 16) <= t); };
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'live-'));
  const cfg = { dir, rpc, getLaunches: async () => [{ token: CA }], getToken: async (ca) => { calls.o1++; return { data: o1(ca, ca === SVAG ? '0x' + '2'.repeat(64) : POOL) }; }, getQuotes: async () => ({ ['0x' + '0'.repeat(40)]: { usd: 1000, usd24: 1000 } }), ...over };
  return { e: createEngine(cfg), calls, all, head, cfg }; };
test('engine: history once, then new swaps arrive as a patch; state survives a restart', async () => {
  const { e, all, head, cfg } = mk(); await e.launches(); await e.records(); await e.quotes(); await e.poll(); assert.ok(e.isReady());
  assert.equal(e.snapshot().tokens[CA].market_data.activity.lifetime.trades, 2); e.push();
  let got; e.ev.on('patch', (x) => { got = x; }); all.push(log(POOL, 1005, 3n * 10n ** 18n)); head.n = 1010; await new Promise((r) => setTimeout(r, 1450)); await e.poll(); e.push();
  assert.equal(got.market[CA].activity.lifetime.trades, 3); assert.equal(got.market[SVAG], undefined);
  all.push(log(POOL, 1003, 10n ** 18n, 4)); await new Promise((r) => setTimeout(r, 1450)); await e.poll();   // a log the node returned late
  assert.equal(e.snapshot().tokens[CA].market_data.activity.lifetime.trades, 4);
  e.save(); assert.equal(createEngine(cfg).snapshot().tokens[CA].market_data.activity.lifetime.trades, 4);
});
test('an empty or failing launch list never wipes the page', async () => { let l = [{ token: CA }]; const { e } = mk({ getLaunches: async () => l }); await e.launches(); l = []; await e.launches(); assert.equal(e.st.launches.length, 1); });
test('o1 budget: launches keep their part of the key', async () => {
  let n = 0; const { e } = mk({ getToken: async (ca) => { n++; return { data: o1(ca, ca === SVAG ? '0x' + '2'.repeat(64) : POOL), remaining: 100 }; } }); await e.launches(); await e.records(); const a = n;
  await e.records(Date.now() + 3600_000 * 0.9); assert.equal(n, a);   // little left → no routine refresh
});
test('RPC falls back to the next node', async () => { const seen = []; const rpc = makeRpc(['https://a', 'https://b'], async (u) => { seen.push(u); return { json: async () => (u === 'https://a' ? { error: { message: 'limit' } } : { result: '0x1' }) }; }); assert.equal(await rpc('x', []), '0x1'); await rpc('x', []); assert.deepEqual(seen, ['https://a', 'https://b', 'https://b']); });
test('a long log range is cut to what the fallback node accepts', async () => { const got = []; const rpc = makeRpc(['https://publicnode', 'https://b'], async (u, o) => { const p = JSON.parse(o.body).params[0], n = parseInt(p.toBlock, 16) - parseInt(p.fromBlock, 16) + 1; if (u.includes('publicnode')) throw new Error('down'); got.push(n); return { json: async () => ({ result: [n] }) }; }); await rpc('eth_getLogs', [{ fromBlock: '0x1', toBlock: '0x4e20' }]); assert.deepEqual(got, [9000, 9000, 2000]); });
test('pictures: another gateway when the first refuses, then from disk', async () => { let n = 0; const im = makeImages({ dir: fs.mkdtempSync(path.join(os.tmpdir(), 'im-')), resize: async (b) => b, f: async (u) => { n++; return u.includes('x.y') ? { ok: false, status: 429 } : { ok: true, arrayBuffer: async () => new Uint8Array([1, 2]).buffer }; } });
  assert.equal((await im.get(CA, 'https://x.y/ipfs/abc')).length, 2); await im.get(CA, 'https://x.y/ipfs/abc'); assert.equal(n, 2); assert.equal(await im.get(CA, 'http://169.254.169.254/'), null); });
test('burns: starts from the known four, adds a new one once, skips dust, survives a restart', async () => {
  const { makeBurns, SEED } = await import('../lib/burns.mjs'); const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bu-'));
  const L = (b, i, amt, tx, ts = '0x' + (1798100000).toString(16)) => ({ blockNumber: '0x' + b.toString(16), logIndex: '0x' + i.toString(16), transactionHash: tx, blockTimestamp: ts, topics: ['', '0x' + 'ab'.repeat(20).padStart(64, '0')], data: '0x' + amt.toString(16) });
  let logs = [L(74184338, 7, 9585n * 10n ** 18n, SEED.list[3].tx)], asked;
  const rpc = async (m, p) => { if (m === 'eth_blockNumber') return '0x' + (74190000).toString(16); if (m === 'eth_getBlockByNumber') return { timestamp: '0x' + (1798100000).toString(16) }; asked = p[0]; return logs; };
  const b = makeBurns({ dir, rpc }); assert.equal(b.list().total, 4); await b.poll(); assert.equal(b.list().total, 4); assert.match(asked.topics[2], /dead$/);
  logs = [L(74189000, 1, 250n * 10n ** 18n, '0xnew', undefined), L(74189001, 1, 10n ** 15n, '0xdust')]; delete logs[0].blockTimestamp; await b.poll(); await b.poll();
  assert.equal(b.list().total, 5); assert.deepEqual([b.list().burns[0].amount, b.list().burns[0].tx, b.list().burns[0].from], [250, '0xnew', '0x' + 'ab'.repeat(20)]);
  assert.equal(makeBurns({ dir, rpc }).list().total, 5);
});
test('o1 limits: the minute limit is not taken for the day one', async () => {
  const { dayLeft } = await import('../lib/limits.mjs'); const h = (l, r) => new Headers({ 'x-ratelimit-limit': l, 'x-ratelimit-remaining': r });
  assert.equal(dayLeft(h('300', '254')), null); assert.equal(dayLeft(h('25000', '22050')), 22050); assert.equal(dayLeft(h('25000', '0')), 0); assert.equal(dayLeft(new Headers()), null);
});
/* ---------- Clanker launches (23.12.2026) ---------- */
import { toRecord, feesOf } from '../lib/clanker.mjs';
const row = { contract_address: '0x1696125aafCaFF2cD759944Df03F0e695582CCcc', name: 'Clank Squad', symbol: 'CLANG', supply: '1' + '0'.repeat(27), pool_address: '0x' + '8'.repeat(64), pool_config: { pairedToken: '0x' + '0'.repeat(40) }, extensions: { tax: { fees: { buyTaxRate: 1500000, sellTaxRate: 1500000 },
  split: { burnAllocationShare: 0, creatorAllocationShare: 80000000, dividendAllocationShare: 0, integratorAllocationShare: 20000000 }, integratorFeeRecipient: '0x53C689F7c1cf61b1CC2BF7124b997c0F7D3c1d73', admittedPolicy: { protocolFeeConfiguration: { protocolTaxShare: 10000000, maximumProtocolFeeRate: 1000000, minimumProtocolFeeRate: 500000 } } } } };
test('clanker record: o1 shape, ETH is currency0, fees follow the volume (0.8% creator, 0.5% clanker)', () => {
  const d = toRecord(row, null, { block: 5, quoteUsd: 1500 }); assert.equal(d.launchpad, 'clanker'); assert.equal(d.pool.token_is_currency0, false); assert.equal(d.launch.tax.integrator_fee_recipient, '0x53c689f7c1cf61b1cc2bf7124b997c0f7d3c1d73');
  const f = feesOf(d, '1000000000000000000'); assert.equal(f.creator_raw, '8000000000000000'); assert.equal(f.protocol_raw, '5000000000000000');
  const r = newRec(CA); r.o1 = d; r.full = true; addSwaps(r, [s('a', 1, 9, 1)], now); const m = market(r, { usd: 1500 }, now); assert.equal(m.fee_revenue[0].creator_raw, '8000000000000000'); assert.equal(Math.round(m.market_cap.usd), 1500);
  assert.throws(() => toRecord({ ...row, extensions: {} }, null, {}));
});
test('a Clanker token nobody traded yet (25.12): shows its start price, not $0; the first swap takes over', async () => {
  const { market, newRec } = await import('../lib/market.mjs'), CA = '0x' + 'c'.repeat(40);
  const row = { contract_address: CA, name: 'A', symbol: 'A', supply: '1000000000000000000000000000', starting_market_cap: 2.5, pool_address: '0x' + '1'.repeat(64), pool_config: { pairedToken: '0x' + '0'.repeat(40) },
    extensions: { tax: { fees: { buyTaxRate: 1500000, sellTaxRate: 1500000 }, split: {}, admittedPolicy: { protocolFeeConfiguration: { protocolTaxShare: 10000000, minimumProtocolFeeRate: 500000, maximumProtocolFeeRate: 1000000 } } } } };
  const rec = { ...newRec(CA), o1: toRecord(row, null, { block: 5, quoteUsd: 1600 }), full: true }; let m = market(rec, { usd: 1600 });
  assert.equal(Math.round(m.market_cap.usd), 4000); assert.ok(Math.abs(m.price.quote - 2.5e-9) < 1e-15); assert.equal(m.activity.lifetime.trades, 0); assert.equal(m.change_24h, 0);
  rec.last = { b: 6, i: 0, p: 5e-9, t: Date.now() }; m = market(rec, { usd: 1600 }); assert.equal(Math.round(m.market_cap.usd), 8000);
  const none = toRecord({ ...row, starting_market_cap: null }, { market: { marketCap: 3200 } }, { block: 5, quoteUsd: 1600 }); assert.equal(none.market_data.market_cap.quote, 2);
});
