// Security-review fixes (01.12): F1 per-pass reserve budget, F2 bps clamps, F3 config parsing never crashes,
// F4 failure cache, F6 single flight. Offline.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applySiteBonus, rebateOf, clampSiteBps, parseBonusConfig, makeGuardCache, failSafeValue, computeReserve } from '../lib/bonus.mjs';

const cfg = { baseBps: 5000n, siteBps: 7500n };
const tr = (fee, site = true, status = 'ok') => ({ feeOurs: String(fee), rebate: rebateOf(fee, 5000n).toString(), bps: 5000, site, status });

// ---------- F1 ----------
test('F1: a burst of site trades on a small reserve never lets the bonus push owed past the reserve; flips to 50% mid-batch', () => {
  const balance = 1_000_000n, owedBefore = 300_000n;
  const { reserve } = computeReserve({ balance, pending: new Map([['a', owedBefore]]) }); // 700,000
  const threshold = 200_000n;
  const budget = { reserveLeft: reserve, threshold, granted: 0n, refused: 0 };
  const out = Array.from({ length: 40 }, () => tr(100_000n)).map((t) => applySiteBonus(t, budget, cfg)); // base 50,000 · extra 25,000
  const bonusN = out.filter((t) => t.bps === 7500).length;
  assert.ok(bonusN > 0 && bonusN < out.length, `some granted, then refused (${bonusN})`);
  const firstRefused = out.findIndex((t) => t.bps === 5000);
  assert.ok(out.slice(firstRefused).every((t) => t.bps === 5000), 'once refused, never granted again in the batch');
  // at the moment of the last grant, balance − owed (incl. all extras) was still ≥ threshold
  const owedAtLastGrant = owedBefore + rebateOf(100_000n, 5000n) * BigInt(firstRefused) + budget.granted;
  assert.ok(balance - owedAtLastGrant >= threshold);
  assert.equal(budget.granted, BigInt(bonusN) * 25_000n);
  assert.equal(budget.refused, out.length - bonusN);
  // anything owed beyond that comes only from NORMAL rebates — exactly as today without the bonus
  const owed = owedBefore + out.reduce((s, t) => s + BigInt(t.rebate), 0n);
  const owedNormal = owedBefore + out.reduce((s, t) => s + rebateOf(t.feeOurs, 5000n), 0n);
  assert.equal(owed - owedNormal, budget.granted);
});
test('F1: a burst within the reserve → all at 75%, owed ≤ balance and ≥ threshold left', () => {
  const balance = 2_000_000n, threshold = 300_000n;
  const budget = { reserveLeft: balance, threshold, granted: 0n, refused: 0 };
  const out = Array.from({ length: 10 }, () => tr(100_000n)).map((t) => applySiteBonus(t, budget, cfg));
  const owed = out.reduce((s, t) => s + BigInt(t.rebate), 0n);
  assert.ok(out.every((t) => t.bps === 7500)); assert.ok(owed <= balance); assert.ok(balance - owed >= threshold);
});
test('F1: non-site / non-ok trades untouched; no budget (guard off / error) or bonus unset → same object', () => {
  const b = { reserveLeft: 10n ** 12n, threshold: 0n, granted: 0n, refused: 0 };
  const ns = tr(100_000n, false); assert.equal(applySiteBonus(ns, b, cfg), ns);
  const bad = tr(100_000n, true, 'unresolved'); assert.equal(applySiteBonus(bad, b, cfg), bad);
  const s = tr(100_000n); assert.equal(applySiteBonus(s, null, cfg), s);
  assert.equal(applySiteBonus(s, b, { baseBps: 5000n, siteBps: 5000n }), s);
  const neg = { reserveLeft: -5n, threshold: 0n, granted: 0n, refused: 0 }; assert.equal(applySiteBonus(s, neg, cfg).bps, 5000);
});

// ---------- F2 ----------
test('F2: REBATE_BPS_SITE clamped to [REBATE_BPS, 7500]', () => {
  assert.equal(clampSiteBps(75000n, 5000n), 7500n);
  assert.equal(clampSiteBps(7500n, 5000n), 7500n);
  assert.equal(clampSiteBps(6000n, 5000n), 6000n);
  assert.equal(clampSiteBps(3000n, 5000n), 5000n);
  assert.equal(clampSiteBps(9000n, 8000n), 8000n); // base above 7500 → site = base, never more
  assert.equal(parseBonusConfig({ REBATE_BPS_SITE: '75000' }, 5000n).siteBps, 7500n);
});
test('F2: REBATE_BPS capped at 10000 in core (original parsing kept)', async () => {
  const keep = process.env.REBATE_BPS; process.env.REBATE_BPS = '20000';
  try { const { C } = await import('../lib/core.mjs?rebate20000'); assert.equal(C.REBATE_BPS, 10000n); assert.equal(C.REBATE_BPS_SITE, 10000n); }
  finally { if (keep === undefined) delete process.env.REBATE_BPS; else process.env.REBATE_BPS = keep; }
  const { C } = await import('../lib/core.mjs?rebatedefault'); assert.equal(C.REBATE_BPS, 5000n);
});

// ---------- F3 ----------
test('F3: bad bonus env values ("7500.0", "75%", "abc", …) → defaults + warnings, never a throw', () => {
  for (const v of ['7500.0', '75%', 'abc', '-1', '1e4', '0x1d4c']) {
    const r = parseBonusConfig({ REBATE_BPS_SITE: v, SITE_BONUS_MIN_RESERVE_DAYS: v, SITE_BONUS_MIN_RESERVE_ANTC: v }, 5000n);
    assert.equal(r.siteBps, 5000n, v); assert.equal(r.days, 2, v);
    // "7500.0" IS a valid ANTc amount for the reserve floor (7,500 ANTc → bonus stays off = safe); the rest are invalid
    if (v === '7500.0') { assert.equal(r.floor, 750_000_000_000n); assert.equal(r.warnings.length, 2, v); }
    else { assert.equal(r.floor, 20_000_000n, v); assert.equal(r.warnings.length, 3, v); }
  }
  assert.deepEqual(parseBonusConfig({ REBATE_BPS_SITE: '7500', SITE_BONUS_MIN_RESERVE_DAYS: '1.5', SITE_BONUS_MIN_RESERVE_ANTC: '0.35' }, 5000n),
    { siteBps: 7500n, days: 1.5, floor: 35_000_000n, warnings: [] });
  assert.deepEqual(parseBonusConfig({}, 5000n), { siteBps: 5000n, days: 2, floor: 20_000_000n, warnings: [] });
});
test('F3: core.mjs loads with garbage bonus env (the worker still starts)', async () => {
  const ks = ['REBATE_BPS_SITE', 'SITE_BONUS_MIN_RESERVE_DAYS', 'SITE_BONUS_MIN_RESERVE_ANTC'], keep = Object.fromEntries(ks.map((k) => [k, process.env[k]]));
  Object.assign(process.env, { REBATE_BPS_SITE: '75%', SITE_BONUS_MIN_RESERVE_DAYS: 'abc', SITE_BONUS_MIN_RESERVE_ANTC: '7500.0.1' });
  try { const { C } = await import('../lib/core.mjs?garbage'); assert.equal(C.REBATE_BPS_SITE, 5000n); assert.equal(C.CONFIG_WARNINGS.length, 3); }
  finally { for (const k of ks) if (keep[k] === undefined) delete process.env[k]; else process.env[k] = keep[k]; }
});

// ---------- F4 / F6 ----------
test('F4: a failing read is cached 30 s (one wait, not one per tick); a good one reused 60 s unless fresh', async () => {
  let t = 0, calls = 0, fail = true;
  const g = makeGuardCache({ now: () => t, evaluate: async () => { calls++; if (fail) throw new Error('rpc'); return { ok: true, on: true, reserve: 1n, threshold: 0n }; } });
  assert.equal(await g({ fresh: true }), null); assert.equal(calls, 1);
  t = 10e3; assert.equal(await g({ fresh: true }), null); assert.equal(calls, 1);
  t = 31e3; fail = false; assert.equal((await g({ fresh: true })).on, true); assert.equal(calls, 2);
  t = 40e3; await g(); assert.equal(calls, 2);
  await g({ fresh: true }); assert.equal(calls, 3);
});
test('F4: an evaluation hanging past the timeout is not waited for again', async () => {
  let t = 0, calls = 0;
  const g = makeGuardCache({ now: () => t, staleMs: 5000, evaluate: () => { calls++; return new Promise(() => {}); } });
  assert.equal(await failSafeValue(() => g({ fresh: true }), 50, () => {}, null), null);
  t = 6000; const t0 = Date.now();
  assert.equal(await g({ fresh: true }), null); assert.ok(Date.now() - t0 < 50); assert.equal(calls, 1);
});
test('F6: overlapping calls share one evaluation → one alert', async () => {
  let calls = 0, alerts = 0, release;
  const g = makeGuardCache({ evaluate: () => new Promise((r) => { calls++; release = () => { alerts++; r({ ok: true, on: false }); }; }) });
  const p = Promise.all([g({ fresh: true }), g({ fresh: true }), g()]);
  await new Promise((r) => setTimeout(r, 10)); release();
  const rs = await p;
  assert.equal(calls, 1); assert.equal(alerts, 1); assert.ok(rs.every((r) => r && r.on === false));
});
