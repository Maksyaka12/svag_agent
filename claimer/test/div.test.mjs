import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MIN_HOLD, splitPot, nextStreaks, loyalty, weights, allocate } from '../div-lib.mjs';

const T = (n) => String(BigInt(n) * 10n ** 18n);   // n whole $SVAG → raw
const H = 3600e3, DAY = 864e5, NOW = Date.UTC(2026, 11, 21, 12);
const A = '0x' + 'a'.repeat(40), B = '0x' + 'b'.repeat(40), C = '0x' + 'c'.repeat(40);
const POOL = '0x498581ff718922c3f8e6a244956af099b2652b2b';
const day = (bal) => Array.from({ length: 24 }, (_, i) => ({ at: NOW - i * H, balances: bal(i) }));

test('split 20 / 30 / 50, dust to holders', () => {
  assert.deepEqual(splitPot(1000n), { infra: 200n, burn: 300n, holders: 500n });
  const s = splitPot(1001n); assert.equal(s.infra + s.burn + s.holders, 1001n); assert.equal(s.holders, 501n);
});

test('500K threshold: below never counts', () => {
  assert.equal(MIN_HOLD, 500000n * 10n ** 18n);
  const snaps = day(() => ({ [A]: T(499_999), [B]: T(500_000) }));
  const st = nextStreaks({}, snaps[0]);
  assert.deepEqual(Object.keys(st), [B]);
  const w = weights(snaps, st, NOW);
  assert.equal(w.has(A), false); assert.equal(w.has(B), true);
});

test('pool and team wallets never get a share', () => {
  const snaps = day(() => ({ [POOL]: T(1e8), [A]: T(1e6) }));
  const w = weights(snaps, nextStreaks({}, snaps[0]), NOW);
  assert.deepEqual([...w.keys()], [A]);
});

test('more tokens = more, longer = more (×2 cap after 30 days)', () => {
  assert.equal(loyalty(NOW, NOW), 1); assert.equal(loyalty(NOW - 15 * DAY, NOW), 1.5);
  assert.equal(loyalty(NOW - 30 * DAY, NOW), 2); assert.equal(loyalty(NOW - 90 * DAY, NOW), 2);
  const snaps = day(() => ({ [A]: T(1e6), [B]: T(1e6), [C]: T(2e6) }));
  const st = { [A]: NOW - 30 * DAY, [B]: NOW, [C]: NOW };
  const w = weights(snaps, st, NOW);
  assert.equal(w.get(A), w.get(C));                 // 1M held 30 days == 2M bought today
  assert.equal(w.get(A), w.get(B) * 2n);
});

test('a holder who bought 2 hours ago gets 2/24 of a full day', () => {
  const snaps = day((i) => ({ [A]: T(1e6), ...(i < 2 ? { [B]: T(1e6) } : {}) }));
  const w = weights(snaps, { [A]: NOW, [B]: NOW }, NOW);
  const d = w.get(A) - w.get(B) * 12n; assert.ok(d >= 0n && d * 1000000n < w.get(A));   // equal up to rounding
});

test('sold below 500K now → no share today, streak reset', () => {
  const snaps = day((i) => ({ [A]: i === 0 ? T(100) : T(1e6), [B]: T(1e6) }));
  const st = nextStreaks({ [A]: NOW - 20 * DAY, [B]: NOW - 20 * DAY }, snaps[0]);
  assert.equal(st[A], undefined);
  assert.equal(weights(snaps, st, NOW).has(A), false);
});

test('allocate: proportional, small amounts carried, nothing lost', () => {
  const w = new Map([[A, 3n], [B, 1n]]);
  const r = allocate(1000n, w, {}, 300n);
  assert.deepEqual(r.pay, [{ addr: A, amount: 750n }]);
  assert.deepEqual(r.carry, { [B]: '250' });
  assert.equal(r.rest, 0n);
  const r2 = allocate(1000n, w, r.carry, 300n);   // next day: B's 250 + 250 = 500 ≥ 300 → paid
  assert.deepEqual(r2.pay.find((p) => p.addr === B), { addr: B, amount: 500n });
});

test('allocate: no eligible holders → whole pot stays', () => {
  const r = allocate(777n, new Map(), {}, 1n);
  assert.deepEqual(r.pay, []); assert.equal(r.rest, 777n);
});

test('payoutDay: everyone paid that day with their own tx, biggest first', async () => {
  const { payoutDay } = await import('../div-lib.mjs');
  const l = { payouts: [{ date: '2026-12-21', antc: '400000000', usd: 400, holders: { txs: [{ to: '0xa', amount: '1000000', tx: '0x1' }, { to: '0xb', amount: '3000000', tx: '0x2' }] } }] };
  assert.deepEqual(payoutDay(l, '2026-12-21').paid, [{ to: '0xb', amount: 0.03, usd: 3, tx: '0x2' }, { to: '0xa', amount: 0.01, usd: 1, tx: '0x1' }]);
  assert.equal(payoutDay(l, '2026-12-20'), null); assert.equal(payoutDay(null, 'x'), null);
});
