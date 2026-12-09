// Off-schedule claim + split (02.12): pure decisions + the real scheduler.mjs against stubbed chain/o1/claim-split.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import http from 'node:http';
import { mkdtempSync, mkdirSync, copyFileSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { redact, okReserveUrl, parseConfig, gate, fundsCheck, recordRun, effectiveReserve, inDailyWindow, parseSplits, runNote, PAYOUT_PIN } from '../offschedule.mjs';

const A = (x) => BigInt(Math.round(x * 1e8));            // ANTc → units
const E = (x) => BigInt(Math.round(x * 1e18));           // ETH → wei
const cfg = parseConfig({});
const T = Date.parse('2026-12-02T15:00:00Z');            // outside the 09:45–11:00 UTC daily window
const fresh = { lastRunAt: 0, day: null, runs: 0 };

test('defaults: 0.5 reserve, 0.1 claim, 0.00003 ETH, 4 h, 3/day, on', () => {
  assert.equal(cfg.minReserve, A(0.5)); assert.equal(cfg.minClaim, A(0.1)); assert.equal(cfg.minEth, E(0.00003));
  assert.equal(cfg.cooldownMs, 4 * 3600e3); assert.equal(cfg.maxPerDay, 3); assert.equal(cfg.enabled, true);
  const bad = parseConfig({ OFF_COOLDOWN_MIN: '5', OFF_MAX_PER_DAY: '99', OFF_CLAIM_MIN_ANTC: 'lots' });
  assert.equal(bad.cooldownMs, 4 * 3600e3); assert.equal(bad.maxPerDay, 3); assert.equal(bad.minClaim, A(0.1)); assert.equal(bad.warnings.length, 3);
  assert.equal(parseConfig({ OFF_SCHEDULE_CLAIM: '0' }).enabled, false);
});

test('trigger: reserve < 0.5 and claimable ≥ 0.1 and gas ok → go', () => {
  assert.deepEqual(gate({ now: T, cfg, state: fresh, running: false, reserve: A(0.3) }), { go: true });
  assert.deepEqual(fundsCheck({ cfg, claimable: A(0.12), eth: E(0.0009) }), { go: true });
});
test('no trigger: reserve ≥ 0.5', () => assert.equal(gate({ now: T, cfg, state: fresh, running: false, reserve: A(0.5) }).why, 'reserve ok'));
test('no trigger: claimable below minimum', () => assert.match(fundsCheck({ cfg, claimable: A(0.09), eth: E(0.001) }).why, /claimable/));
test('low gas → skip with alert', () => { const f = fundsCheck({ cfg, claimable: A(1), eth: E(0.00002) }); assert.equal(f.go, false); assert.equal(f.alert, true); });
test('disabled → skip', () => assert.match(gate({ now: T, cfg: parseConfig({ OFF_SCHEDULE_CLAIM: '0' }), state: fresh, running: false, reserve: 0n }).why, /disabled/));
test('lock: a claim run in progress → skip', () => assert.match(gate({ now: T, cfg, state: fresh, running: true, reserve: 0n }).why, /locked/));
test('daily window 09:45–11:00 UTC → skip; outside → go', () => {
  for (const t of ['09:45', '10:00', '10:59']) assert.equal(inDailyWindow(Date.parse(`2026-12-02T${t}:00Z`), 10), true, t);
  for (const t of ['09:44', '11:00', '15:00']) assert.equal(inDailyWindow(Date.parse(`2026-12-02T${t}:00Z`), 10), false, t);
  assert.equal(inDailyWindow(Date.parse('2026-12-02T23:50:00Z'), 0), true); assert.equal(inDailyWindow(Date.parse('2026-12-02T00:30:00Z'), 0), true);
  assert.equal(gate({ now: Date.parse('2026-12-02T09:50:00Z'), cfg, state: fresh, running: false, reserve: 0n }).why, 'daily window');
});
test('cooldown 4 h, then max 3 runs per UTC day, reset next day', () => {
  let s = recordRun(fresh, T);
  assert.equal(gate({ now: T + 3.9 * 3600e3, cfg, state: s, running: false, reserve: 0n }).why, 'cooldown');
  assert.equal(gate({ now: T + 4 * 3600e3, cfg, state: s, running: false, reserve: 0n }).go, true);
  const d0 = Date.parse('2026-12-03T00:10:00Z');
  s = recordRun(recordRun(recordRun(fresh, d0), d0 + 4 * 3600e3), d0 + 12 * 3600e3);   // 00:10, 04:10, 12:10
  assert.equal(s.runs, 3);
  assert.equal(gate({ now: d0 + 16 * 3600e3, cfg, state: s, running: false, reserve: 0n }).why, 'daily cap reached');
  assert.equal(gate({ now: Date.parse('2026-12-04T01:00:00Z'), cfg, state: s, running: false, reserve: 0n }).go, true);
});
test('reserve: worker signal used when fresh, always capped by balance; else balance', () => {
  const sig = (o) => ({ reserve: String(A(0.2)), at: new Date(T - 60e3).toISOString(), payout: PAYOUT_PIN, ...o });
  const er = (signal, balance = A(0.8)) => effectiveReserve({ balance, signal, now: T, maxAgeMs: 600e3 });
  assert.deepEqual(er(sig()), { reserve: A(0.2), src: 'worker reserve' });
  assert.equal(er(sig({ reserve: String(A(5)) })).reserve, A(0.8));               // a signal can never raise it above the balance
  assert.match(er(sig({ at: new Date(T - 20 * 60e3).toISOString() })).src, /stale/);
  assert.match(er(sig({ payout: '0x0000000000000000000000000000000000000001' })).src, /another wallet/);
  assert.match(er(sig({ reserve: 'abc' })).src, /malformed/);
  assert.equal(er(null, A(0.3)).reserve, A(0.3));
  assert.equal(er(sig({ reserve: String(-A(0.1)) })).reserve, -A(0.1));            // owed > balance → negative reserve → trigger
});
test('note: amounts, split, reserve before/after; failure and dry run', () => {
  const out = 'split 0.06 ANTc → 0x19aa2daa2b3cf41898eac02423773d7cd7b7ba58: https://basescan.org/tx/0xab · success\nsplit 0.06 ANTc → 0x8462EB544F39c498a85863fDA7752435E7fEec23: https://basescan.org/tx/0xcd · success\n';
  const s = parseSplits(out); assert.equal(s.length, 2);
  const n = runNote({ dry: false, before: { reserve: A(0.3), src: 'worker reserve' }, after: { reserve: A(0.36), src: 'worker reserve' }, splits: s, code: 0 });
  assert.match(n, /reserve before 0\.3 ANTc.*claimed 0\.12 ANTc, split 0\.06 → treasury \/ 0\.06 → payout · reserve after 0\.36/);
  assert.match(runNote({ dry: false, before: { reserve: 0n, src: 'x' }, splits: [], code: 1 }), /FAILED \(exit 1\)/);
  assert.match(runNote({ dry: true, before: { reserve: 0n, src: 'x' }, splits: [], code: 0 }), /^DRY RUN .*plan only/);
});

// ---------- the real scheduler.mjs with stubs: lib-o1.mjs (chain + o1) and claim-split.mjs (records each start) ----------
const HERE = path.dirname(fileURLToPath(import.meta.url));
function sandbox({ balance, claimable, eth }) {
  mkdirSync(path.join(HERE, '.tmp'), { recursive: true });
  const d = mkdtempSync(path.join(HERE, '.tmp', 'sch-'));
  for (const f of ['scheduler.mjs', 'offschedule.mjs']) copyFileSync(path.join(HERE, '..', f), path.join(d, f));
  writeFileSync(path.join(d, 'lib-o1.mjs'), `export const pub = { readContract: async () => ${balance}n, getBalance: async () => ${eth}n };
export const api = async () => ({ data: [{ currency: { address: '0xb20000000000000000000016e38FD364d271Ba28' }, recipient: '0x53C689F7c1cf61b1CC2BF7124b997c0F7D3c1d73', claimable_raw: '${claimable}' }] });`);
  writeFileSync(path.join(d, 'claim-split.mjs'), `import { appendFileSync } from 'node:fs';
appendFileSync(new URL('./runs.log', import.meta.url), JSON.stringify({ args: process.argv.slice(2), min: process.env.CLAIM_MIN_ANTC }) + '\\n');
console.log('split 0.06 ANTc → 0x19aa2daa2b3cf41898eac02423773d7cd7b7ba58: https://basescan.org/tx/0x1 · success');
console.log('split 0.06 ANTc → 0x8462EB544F39c498a85863fDA7752435E7fEec23: https://basescan.org/tx/0x2 · success');`);
  return d;
}
async function runScheduler(d, env, ms = 2500) {
  const msgs = [];
  const srv = http.createServer((q, r) => { let b = ''; q.on('data', (c) => (b += c)); q.on('end', () => { msgs.push(JSON.parse(b).content); r.end(); }); });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const p = spawn(process.execPath, ['scheduler.mjs'], { cwd: d, env: { PATH: process.env.PATH, CLAIM_HOUR_UTC: String((new Date().getUTCHours() + 12) % 24),
    OFF_FIRST_CHECK_MS: '50', OFF_CHECK_MS: '1000', ALERT_WEBHOOK: `http://127.0.0.1:${srv.address().port}/`, ...env } });
  let out = ''; p.stdout.on('data', (x) => (out += x)); p.stderr.on('data', (x) => (out += x));
  await new Promise((r) => setTimeout(r, ms)); const gone = new Promise((r) => p.once('exit', r)); p.kill(); await gone; srv.close();
  const runs = existsSync(path.join(d, 'runs.log')) ? readFileSync(path.join(d, 'runs.log'), 'utf8').trim().split('\n').map((l) => JSON.parse(l)) : [];
  return { msgs, runs, out };
}
const done = (d) => rmSync(d, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });

test('scheduler: low reserve → exactly one run (cooldown holds the next checks), --auto, min 0.1, note sent', async () => {
  const d = sandbox({ balance: A(0.3), claimable: A(0.12), eth: E(0.0009) });
  const { msgs, runs, out } = await runScheduler(d, {}, 3500);
  assert.equal(runs.length, 1, out); assert.deepEqual(runs[0].args, ['--auto']); assert.equal(runs[0].min, '0.1');
  assert.ok(msgs.some((m) => /off-schedule claim \(reserve low\): reserve before 0\.3 ANTc.*claimed 0\.12 ANTc.*treasury.*payout/.test(m)), msgs.join('\n'));
  assert.match(out, /skip — cooldown/);
  assert.ok(JSON.parse(readFileSync(path.join(d, 'state', 'offschedule.json'), 'utf8')).runs === 1);
  done(d);
});
test('scheduler: reserve ok → no run, no message', async () => {
  const d = sandbox({ balance: A(2), claimable: A(1), eth: E(0.0009) });
  const { msgs, runs } = await runScheduler(d, {}); assert.equal(runs.length, 0); assert.equal(msgs.length, 0); done(d);
});
test('scheduler: low gas → no run, one alert', async () => {
  const d = sandbox({ balance: A(0.1), claimable: A(1), eth: E(0.00001) });
  const { msgs, runs } = await runScheduler(d, {}, 3000);
  assert.equal(runs.length, 0); assert.equal(msgs.filter((m) => /top up for gas/.test(m)).length, 1, msgs.join('\n')); done(d);
});
test('scheduler: DRY_RUN=1 → child without --auto (plan only), note marked DRY RUN', async () => {
  const d = sandbox({ balance: A(0.1), claimable: A(1), eth: E(0.0009) });
  const { msgs, runs } = await runScheduler(d, { DRY_RUN: '1' });
  assert.equal(runs.length, 1); assert.deepEqual(runs[0].args, []); assert.ok(msgs.some((m) => /^\[svag claimer\] DRY RUN off-schedule/.test(m)), msgs.join('\n')); done(d);
});
test('scheduler: OFF_SCHEDULE_CLAIM=0 → never checks', async () => {
  const d = sandbox({ balance: 0n, claimable: A(1), eth: E(0.0009) });
  const { runs, out } = await runScheduler(d, { OFF_SCHEDULE_CLAIM: '0' }); assert.equal(runs.length, 0); assert.match(out, /off-schedule: off/); done(d);
});
test('scheduler: a stored run within 4 h (restart) → no run', async () => {
  const d = sandbox({ balance: 0n, claimable: A(1), eth: E(0.0009) });
  mkdirSync(path.join(d, 'state')); writeFileSync(path.join(d, 'state', 'offschedule.json'), JSON.stringify({ lastRunAt: Date.now() - 3600e3, day: new Date().toISOString().slice(0, 10), runs: 1 }));
  const { runs, out } = await runScheduler(d, {}); assert.equal(runs.length, 0); assert.match(out, /cooldown/); done(d);
});
test('scheduler: o1 error → no run, alert', async () => {
  const d = sandbox({ balance: 0n, claimable: A(1), eth: E(0.0009) });
  writeFileSync(path.join(d, 'lib-o1.mjs'), `export const pub = { readContract: async () => 0n, getBalance: async () => 10n ** 15n };
export const api = async () => { throw new Error('o1 API GET -> HTTP 500'); };`);
  const { msgs, runs } = await runScheduler(d, {}); assert.equal(runs.length, 0); assert.ok(msgs.some((m) => /check failed, nothing sent: o1 API/.test(m)), msgs.join('\n')); done(d);
});

test('review fixes: alert redaction, private-network RESERVE_URL only, config floors', () => {
  assert.equal(redact('rpc failed URL: https://base-mainnet.g.alchemy.com/v2/SECRETKEY details'), 'rpc failed URL: <url> details');
  const tx = 'https://basescan.org/tx/0x' + 'ab'.repeat(32); assert.equal(redact('done ' + tx), 'done ' + tx);
  assert.equal(redact('data 0x' + 'f'.repeat(100)), 'data <hex>');
  assert.equal(okReserveUrl('http://svag-cashback.railway.internal:8090/reserve'), true);
  for (const u of ['https://evil.example/reserve', 'http://railway.internal.evil.com/', 'nonsense', '']) assert.equal(okReserveUrl(u), false, u);
  const c = parseConfig({ OFF_CLAIM_MIN_ANTC: '0', OFF_MIN_GAS_ETH: '0' }); assert.equal(c.minClaim, A(0.1)); assert.equal(c.minEth, E(0.00003)); assert.equal(c.warnings.length, 2);
  assert.equal(parseConfig({ OFF_CLAIM_MIN_ANTC: '0.02' }).minClaim, A(0.02));
  assert.equal(parseConfig({ CLAIM_HOUR_UTC: 'x' }).dailyHour, 10);
});
test('scheduler: hung claim run → watchdog stops it, alerts, lock released', async () => {
  const d = sandbox({ balance: A(0.1), claimable: A(1), eth: E(0.0009) });
  writeFileSync(path.join(d, 'claim-split.mjs'), `import { appendFileSync } from 'node:fs';
appendFileSync(new URL('./runs.log', import.meta.url), JSON.stringify({ args: [] }) + String.fromCharCode(10));
setInterval(() => {}, 1000);`);
  const { msgs, runs, out } = await runScheduler(d, { OFF_WATCHDOG_MS: '1200' }, 3000);
  assert.equal(runs.length, 1, out);
  assert.ok(msgs.some((m) => /still running after .* stopped/.test(m)), msgs.join('\n'));
  assert.match(out, /exit /);
  done(d);
});
