// REGRESSION (rule: current payouts must stay 100% the same). 58 REAL mainnet trades (receipts + every
// chain read recorded by tools/make-regression-fixtures.mjs) replayed offline through
//   • the FROZEN pre-bonus analyse()  (test/fixtures/core-legacy.mjs, lib/core.mjs as deployed before 01.12)
//   • the new analyse()               (lib/core.mjs)
// and then through the unchanged ledger + payout planner. No network, no keys.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { openDb } from '../lib/db.mjs';
import { planPayouts } from '../lib/plan.mjs';

const FX = JSON.parse(readFileSync(new URL('./fixtures/regression-trades.json', import.meta.url), 'utf8'),
  (_, v) => (v && typeof v === 'object' && '$big' in v ? BigInt(v.$big) : v));
const key = (m, a) => m + ':' + JSON.stringify(a);
// One of the 58 was sent to the trader's own EIP-7702 account: the frozen version reads tx.to as a router, the current one
// credits the account. It is the ONLY trade that may differ.
const OWN = '0x3cc66985Ab49e441CaFDA89c4Cc0806B05072EBe', ownTrade = (t) => t.tx.startsWith('0x1e81bd78a6');
FX.calls[key('getCode', [OWN])] = { ok: '0xef0100' + '11'.repeat(20) };
const replay = {
  getCode: async (a) => { const c = FX.calls[key('getCode', [a.address])]; if (!c) throw new Error('unrecorded getCode ' + a.address); return c.ok; },
  readContract: async (a) => { const c = FX.calls[key('readContract', [a.address, a.functionName])]; if (!c) throw new Error('unrecorded read'); if (c.err) throw new Error('reverted'); return c.ok; },
};
const OLD_FIELDS = ['key', 'block', 'blockHash', 'tx', 'side', 'antcLeg', 'feeOurs', 'rebate', 'trader', 'accountType', 'viaSite', 'status'];
const pickOld = (t) => Object.fromEntries(OLD_FIELDS.map((k) => [k, t[k]]));

async function load(file, envx) {
  const keep = {}; for (const k of Object.keys(envx)) { keep[k] = process.env[k]; if (envx[k] === undefined) delete process.env[k]; else process.env[k] = envx[k]; }
  try { return await import(file + '?' + new URLSearchParams(Object.entries(envx).map(([k, v]) => [k, String(v)]))); }
  finally { for (const k of Object.keys(envx)) if (keep[k] === undefined) delete process.env[k]; else process.env[k] = keep[k]; }
}
async function runAll(mod, opts) {
  const out = [];
  for (const f of FX.trades) {
    const s = f.swap;
    const log = { args: { amount0: BigInt(s.amount0), sender: s.sender }, transactionHash: s.tx, logIndex: s.logIndex, blockNumber: BigInt(s.block), blockHash: f.blockHash };
    out.push(await mod.analyse(replay, log, { logs: f.logs }, f.tx, opts));
  }
  return out;
}
// the unchanged payout path after analyse(): ledger → pending → planner (same caps/min as production defaults)
function plan(trades) {
  const db = openDb(path.join(mkdtempSync(path.join(tmpdir(), 'svag-reg-')), 'live.db'));
  for (const t of trades) db.addTrade(t);
  db.markSandwiches(0, 1e9);
  const pending = db.pending();
  const p = planPayouts({ pending, paidToday: new Map(), globalPaidToday: 0n, payoutsLastHour: 0, min: 12_000n, blocked: new Set(), denied: new Set(),
    caps: { globalDay: 60_000_000n, perWalletDay: 10_000_000n, perPayout: 5_000_000n, perHour: 60 } });
  const statuses = db.raw.prepare('SELECT key, status, rebate FROM trades ORDER BY key').all().map((r) => ({ ...r }));
  return { pending: [...pending.entries()].sort(), payouts: p.payouts, skipped: p.skipped, statuses };
}

const legacy = await load('./fixtures/core-legacy.mjs', { REBATE_BPS: undefined });
const frozen = await runAll(legacy, undefined);
const fixedOwn = (await runAll(await load('../lib/core.mjs', { REBATE_BPS: undefined, REBATE_BPS_SITE: undefined }), undefined)).find(ownTrade);
const oldTrades = frozen.map((t) => (ownTrade(t) ? { ...t, ...pickOld(fixedOwn) } : t));
const isSite = new Set(['0x597399b5cee56ccb3675e54c638caef949eb13160bb2a3532404b97b9befbbf5', '0xcf291fc90dbbc948f691622505bb9a7e93f5748223be0b499bc137d34f427559',
  '0xf7809e765954fd4afea54837d96f0e6cd4e63fde74939a0a6be30c47de77b352', '0x9eadd5ab4e6aef81179166c5a6edcff091f3a240aaf27a1b74aa959f2fd0ae95']);

test('exactly one trade differs from the frozen version: the one sent to its own smart account', () => {
  assert.equal(frozen.filter(ownTrade).length, 1); assert.equal(frozen.find(ownTrade).status, 'unresolved');
  assert.equal(fixedOwn.status, 'ok'); assert.equal(fixedOwn.trader, OWN); assert.equal(fixedOwn.feeOurs, frozen.find(ownTrade).feeOurs);
});
test('fixture covers ok, unresolved, excluded-contract and the 4 real site trades', () => {
  const st = {}; for (const t of frozen) st[t.status] = (st[t.status] || 0) + 1;
  assert.ok(st.ok >= 40 && st.unresolved >= 4 && st['excluded-contract'] >= 4, JSON.stringify(st));
  assert.equal(oldTrades.filter((t) => isSite.has(t.tx)).length, 4);
});

test('REBATE_BPS_SITE unset: every trade (site trades too, guard on or off) is byte-identical to before', async () => {
  const neu = await load('../lib/core.mjs', { REBATE_BPS: undefined, REBATE_BPS_SITE: undefined });
  for (const guardOn of [true, false, undefined]) {
    const nt = await runAll(neu, guardOn === undefined ? undefined : { guardOn });
    assert.deepEqual(nt.map(pickOld), oldTrades.map(pickOld));
    assert.ok(nt.every((t) => t.bps === 5000));
    assert.deepEqual(plan(nt), plan(oldTrades)); // same pending balances, same payout plan (recipients + amounts), same statuses
  }
});

test('REBATE_BPS_SITE=7500, guard ON: non-site trades byte-identical; site trades differ ONLY in rebate (75%)', async () => {
  const neu = await load('../lib/core.mjs', { REBATE_BPS: undefined, REBATE_BPS_SITE: '7500' });
  const nt = await runAll(neu, { guardOn: true });
  for (let i = 0; i < nt.length; i++) {
    const o = oldTrades[i], n = nt[i];
    if (isSite.has(o.tx)) {
      assert.equal(n.site, true, o.tx); assert.equal(n.bps, 7500);
      assert.deepEqual({ ...pickOld(n), rebate: o.rebate }, pickOld(o));
      assert.equal(n.rebate, (BigInt(o.feeOurs) * 7500n / 10000n).toString());
    } else {
      assert.equal(n.site, false); assert.equal(n.bps, 5000); assert.deepEqual(pickOld(n), pickOld(o));
    }
  }
  // payout plan: every non-site wallet gets exactly what it got before
  const a = plan(oldTrades), b = plan(nt);
  const siteTraders = new Set(oldTrades.filter((t) => isSite.has(t.tx)).map((t) => t.trader.toLowerCase()));
  const strip = (r) => r.payouts.filter((p) => !siteTraders.has(p.to));
  assert.deepEqual(strip(b), strip(a));
  assert.deepEqual(b.statuses.map((s) => s.status), a.statuses.map((s) => s.status));
});

test('REBATE_BPS_SITE=7500, guard OFF (low reserve / error / timeout): everything byte-identical to before', async () => {
  const neu = await load('../lib/core.mjs', { REBATE_BPS: undefined, REBATE_BPS_SITE: '7500' });
  for (const opts of [{ guardOn: false }, undefined, { guardOn: 'yes' }, { guardOn: 1 }]) {
    const nt = await runAll(neu, opts);
    assert.deepEqual(nt.map(pickOld), oldTrades.map(pickOld));
    assert.deepEqual(plan(nt), plan(oldTrades));
  }
});

test('EntryPoint tx whose input cannot be decoded → no bonus, trade still paid exactly as before', async () => {
  const neu = await load('../lib/core.mjs', { REBATE_BPS: undefined, REBATE_BPS_SITE: '7500' });
  const f = FX.trades.find((x) => x.swap.tx === '0x597399b5cee56ccb3675e54c638caef949eb13160bb2a3532404b97b9befbbf5');
  const s = f.swap, log = { args: { amount0: BigInt(s.amount0), sender: s.sender }, transactionHash: s.tx, logIndex: s.logIndex, blockNumber: BigInt(s.block), blockHash: f.blockHash };
  const tx = { ...f.tx, to: '0x0000000071727De22E5E9d8BAf0edAc6f37da032' };
  const n = await neu.analyse(replay, log, { logs: f.logs }, tx, { guardOn: true });
  const o = await legacy.analyse(replay, log, { logs: f.logs }, tx);
  assert.equal(n.bps, 5000); assert.equal(n.site, false); assert.deepEqual(pickOld(n), pickOld(o));
});

// the exact worker path since the security review: analyse() with NO options (old call) + applySiteBonus(budget)
import { applySiteBonus } from '../lib/bonus.mjs';
test('worker path (analyse + applySiteBonus): no budget or bonus unset → identical; big budget → only site rebates differ', async () => {
  const neu = await load('../lib/core.mjs', { REBATE_BPS: undefined, REBATE_BPS_SITE: '7500' });
  const base = await runAll(neu, undefined);
  const noBudget = base.map((t) => applySiteBonus(t, null, { baseBps: 5000n, siteBps: 7500n }));
  assert.deepEqual(noBudget.map(pickOld), oldTrades.map(pickOld));
  assert.deepEqual(plan(noBudget), plan(oldTrades));
  const unset = base.map((t) => applySiteBonus(t, { reserveLeft: 10n ** 15n, threshold: 0n, granted: 0n, refused: 0 }, { baseBps: 5000n, siteBps: 5000n }));
  assert.deepEqual(plan(unset), plan(oldTrades));
  const budget = { reserveLeft: 10n ** 15n, threshold: 0n, granted: 0n, refused: 0 };
  const big = base.map((t) => applySiteBonus(t, budget, { baseBps: 5000n, siteBps: 7500n }));
  for (let i = 0; i < big.length; i++) {
    if (isSite.has(big[i].tx)) assert.deepEqual({ ...pickOld(big[i]), rebate: oldTrades[i].rebate }, pickOld(oldTrades[i]));
    else assert.deepEqual(pickOld(big[i]), pickOld(oldTrades[i]));
  }
  assert.equal(big.filter((t) => t.bps === 7500).length, 4);
});
