// Offline tests: caps/accrual planner, write-ahead ledger maths, sandwich filter, OFAC parsing, send-mode guards.
// npm test   (no network, no keys; the guard tests use Anvil's PUBLIC test key #0, never a real wallet)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { planPayouts } from '../lib/plan.mjs';
import { openDb } from '../lib/db.mjs';
import { parseSdn } from '../denylist.mjs';

const A = '0x' + 'a'.repeat(40), B = '0x' + 'b'.repeat(40), D = '0x' + 'd'.repeat(40);
const caps = { globalDay: 5_000_000n, perWalletDay: 2_000_000n, perPayout: 1_000_000n, perHour: 30 };
const base = { paidToday: new Map(), globalPaidToday: 0n, payoutsLastHour: 0, min: 12_000n, caps, blocked: new Set(), denied: new Set() };

test('below $0.01 keeps accruing; above pays', () => {
  const r = planPayouts({ ...base, pending: new Map([[A, 11_999n], [B, 50_000n]]) });
  assert.deepEqual(r.payouts, [{ to: B, amount: 50_000n }]);
});
test('per-payout and per-wallet-day caps; remainder stays pending', () => {
  const r = planPayouts({ ...base, pending: new Map([[A, 9_000_000n]]), paidToday: new Map([[A, 1_500_000n]]) });
  assert.deepEqual(r.payouts, [{ to: A, amount: 500_000n }]);
});
test('global day cap stops payouts and never breaches', () => {
  const r = planPayouts({ ...base, pending: new Map([[A, 900_000n], [B, 900_000n]]), globalPaidToday: 4_500_000n });
  assert.equal(r.payouts.length, 1); assert.equal(r.payouts[0].amount, 500_000n); assert.equal(r.breach, false);
  assert.equal(r.skipped[0].why, 'global-day-cap');
});
test('sanctioned and blocked wallets are never paid', () => {
  const r = planPayouts({ ...base, pending: new Map([[A, 50_000n], [B, 50_000n], [D, 50_000n]]), denied: new Set([A]), blocked: new Set([B]) });
  assert.deepEqual(r.payouts.map((p) => p.to), [D]);
  assert.deepEqual(r.skipped.map((s) => s.why).sort(), ['blocked', 'sanctions-denylist']);
});
test('hourly limit', () => {
  const r = planPayouts({ ...base, pending: new Map([[A, 50_000n], [B, 60_000n]]), payoutsLastHour: 29 });
  assert.equal(r.payouts.length, 1);
});

function tempDb() { return openDb(path.join(mkdtempSync(path.join(tmpdir(), 'svag-')), 't.db')); }
const trade = (key, block, trader, rebate, status = 'ok') => ({ key, block, blockHash: '0x', tx: '0x' + key, side: 'buy', trader, accountType: 'eoa', antcLeg: '0', feeOurs: String(rebate * 2), rebate: String(rebate), status, viaSite: false });

test('ledger: signed (not yet broadcast) payouts already count as paid → no double pay after a crash', () => {
  const db = tempDb();
  db.addTrade(trade('t1', 10, A, 100_000)); db.addTrade(trade('t1', 10, A, 100_000)); // duplicate ignored
  db.addTrade(trade('t2', 11, A, 50_000));
  assert.equal(db.pending().get(A.toLowerCase()), 150_000n);
  db.addPayout({ to: A, amount: 150_000n, day: '2026-11-26', status: 'signed', nonce: 0, txHash: '0x1', rawTx: '0xraw' });
  assert.equal(db.pending().get(A.toLowerCase()), 0n);
  assert.equal(db.openPayouts().length, 1);
  db.setPayout(1, 'failed'); // a failed (reverted) payout gives the amount back
  assert.equal(db.pending().get(A.toLowerCase()), 150_000n);
});
test('ledger: sandwich filter excludes buy + sell by one trader in one block', () => {
  const db = tempDb();
  db.addTrade(trade('s1', 20, B, 10)); db.addTrade({ ...trade('s2', 20, B, 10), side: 'sell' }); db.addTrade(trade('s3', 21, B, 10));
  assert.equal(db.markSandwiches(0, 100), 2);
  assert.equal(db.pending().get(B.toLowerCase()), 10n);
});
test('OFAC SDN parsing keeps EVM addresses only', () => {
  const csv = '"x","Digital Currency Address - ETH 0x8589427373D6D84E98730D7795D8f6f8731FDA16; Digital Currency Address - XBT 1abc; Digital Currency Address - USDT 0x' + 'C'.repeat(40) + '"';
  assert.deepEqual(parseSdn(csv), ['0x8589427373d6d84e98730d7795d8f6f8731fda16', '0x' + 'c'.repeat(40)]);
});

const W = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'worker.mjs');
const run = (args, envx) => spawnSync(process.execPath, ['--disable-warning=ExperimentalWarning', W, ...args],
  { env: { ...process.env, STATE_DIR: mkdtempSync(path.join(tmpdir(), 'svag-')), PAYOUT_PRIVATE_KEY: '', SEND_ENABLED: '', ...envx }, encoding: 'utf8', timeout: 20000 });
const ANVIL0 = '0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80'; // public test key, address 0xf39F…2266
test('guard: --send without SEND_ENABLED=true refuses', () => { const r = run(['--send', '--once'], {}); assert.equal(r.status, 2); assert.match(r.stderr, /SEND_ENABLED/); });
test('guard: live without a key refuses', () => { const r = run(['--send', '--once'], { SEND_ENABLED: 'true' }); assert.equal(r.status, 2); assert.match(r.stderr, /PAYOUT_PRIVATE_KEY/); });
test('guard: key must match PAYOUT_ADDRESS', () => {
  const r = run(['--send', '--once'], { SEND_ENABLED: 'true', PAYOUT_PRIVATE_KEY: ANVIL0, PAYOUT_ADDRESS: '0x53C689F7c1cf61b1CC2BF7124b997c0F7D3c1d73' });
  assert.equal(r.status, 2); assert.match(r.stderr, /does not match/);
});
