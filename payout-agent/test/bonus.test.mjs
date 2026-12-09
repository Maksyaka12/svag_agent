// Site bonus (75%) tests: rate choice, site detection (router + ERC-8021 code, EntryPoint userOps), reserve guard,
// alert-on-change, default 5000 = today's payouts, DB migration on an old ledger. Offline: no network, no keys.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { encodeFunctionData, concatHex, pad, encodeAbiParameters } from 'viem';
import { entryPoint06Abi, entryPoint06Address, entryPoint07Abi, entryPoint07Address } from 'viem/account-abstraction';
import { Attribution } from 'ox/erc8021';
import { siteCheck, SITE_ROUTERS, SITE_CODE } from '../lib/site.mjs';
import { rebateBps, rebateOf, computeReserve, reserveThreshold, guardStep, shouldAlert, guardMessage, failSafe } from '../lib/bonus.mjs';
import { openDb } from '../lib/db.mjs';

const KYBER = '0x6131B5fae19EA4f9D964eAc0408E4408b66337b5', OO = '0x6352a56caadC4F1E25CD6c75970Fa768A3304e64';
const UNI = '0x6ff5693b99212da76ad316178a184ab56d299b43'; // Uniswap UniversalRouter (not pinned on the site)
const SUF = Attribution.toDataSuffix({ codes: [SITE_CODE] });
const TRADER = '0x' + '7'.repeat(40), OTHER = '0x' + '8'.repeat(40);
const swapData = '0xe21fd0e9' + '00'.repeat(200); // some router calldata

// ---------- rate ----------
test('rate: non-site 50%, site 75% while the guard is on, 50% when it is off, never below normal', () => {
  const b = { baseBps: 5000n, siteBps: 7500n };
  assert.equal(rebateBps({ ...b, site: false, guardOn: true }), 5000n);
  assert.equal(rebateBps({ ...b, site: true, guardOn: true }), 7500n);
  assert.equal(rebateBps({ ...b, site: true, guardOn: false }), 5000n);
  assert.equal(rebateBps({ baseBps: 5000n, siteBps: 4000n, site: true, guardOn: true }), 5000n);
  assert.equal(rebateOf(1_000_000n, 7500n), 750_000n);
  assert.equal(rebateOf('569055', 5000n), 284_527n);
});

// ---------- site detection: EOA path ----------
test('router check: pinned router + our code = site; other router, no code, or code without router = not', () => {
  assert.equal(siteCheck({ to: KYBER, input: concatHex([swapData, SUF]) }).site, true);
  assert.equal(siteCheck({ to: OO, input: concatHex([swapData, SUF]) }).site, true);
  assert.equal(siteCheck({ to: KYBER, input: swapData }).why, 'router-no-code');
  assert.equal(siteCheck({ to: UNI, input: concatHex([swapData, SUF]) }).why, 'code-other-to');
  assert.equal(siteCheck({ to: OTHER, input: concatHex([swapData, SUF]) }).site, false);
  assert.equal(siteCheck({ to: null, input: '0x' }).site, false);
});
test('a wallet adding its own code next to ours still counts (decoded codes, base-docs)', () => {
  const multi = Attribution.toDataSuffix({ codes: [SITE_CODE, 'bc_wallet01'] });
  assert.equal(siteCheck({ to: KYBER, input: concatHex([swapData, multi]) }).site, true);
  const other = Attribution.toDataSuffix({ codes: ['bc_ipu1jetp'] });
  assert.equal(siteCheck({ to: KYBER, input: concatHex([swapData, other]) }).site, false);
});
test('pinned routers match apps/swap-app/src/routes.js', () => {
  const src = readFileSync(new URL('../../swap-app/src/routes.js', import.meta.url), 'utf8');
  for (const r of SITE_ROUTERS) assert.match(src.toLowerCase(), new RegExp(r));
});

// ---------- site detection: ERC-4337 path ----------
const executeAbi = [{ type: 'function', name: 'execute', stateMutability: 'payable', inputs: [{ name: 'target', type: 'address' }, { name: 'value', type: 'uint256' }, { name: 'data', type: 'bytes' }], outputs: [] }];
const exec = (target, data) => encodeFunctionData({ abi: executeAbi, functionName: 'execute', args: [target, 0n, data] });
const op06 = (sender, callData) => ({ sender, nonce: 0n, initCode: '0x', callData, callGasLimit: 1n, verificationGasLimit: 1n, preVerificationGas: 1n, maxFeePerGas: 1n, maxPriorityFeePerGas: 1n, paymasterAndData: '0x', signature: '0x' });
const op07 = (sender, callData) => ({ sender, nonce: 0n, initCode: '0x', callData, accountGasLimits: pad('0x01'), preVerificationGas: 1n, gasFees: pad('0x01'), paymasterAndData: '0x', signature: '0x' });
const bundle06 = (ops) => ({ to: entryPoint06Address, input: encodeFunctionData({ abi: entryPoint06Abi, functionName: 'handleOps', args: [ops, OTHER] }) });
const bundle07 = (ops) => ({ to: entryPoint07Address, input: encodeFunctionData({ abi: entryPoint07Abi, functionName: 'handleOps', args: [ops, OTHER] }) });

test('smart wallet: suffix INSIDE the userOp (site appends it to the inner router call) = site', () => {
  const tx = bundle06([op06(TRADER, exec(KYBER, concatHex([swapData, SUF])))]);
  assert.ok(!tx.input.toLowerCase().endsWith(SUF.slice(2).toLowerCase()), 'suffix is not at the end of tx.input');
  assert.deepEqual(siteCheck(tx, { trader: TRADER }), { site: true, why: 'entrypoint+router+code', codes: [SITE_CODE] });
});
test('smart wallet: suffix at the END of the userOp callData (wallet dataSuffix capability) = site, v0.7 too', () => {
  const tx = bundle07([op07(TRADER, concatHex([exec(OO, swapData), SUF]))]);
  assert.equal(siteCheck(tx, { trader: TRADER }).site, true);
});
test('smart wallet: wrong sender, no pinned router, no code, or not an EntryPoint = not site', () => {
  const good = exec(KYBER, concatHex([swapData, SUF]));
  assert.equal(siteCheck(bundle06([op06(OTHER, good)]), { trader: TRADER }).why, 'entrypoint-code-other-sender');
  assert.equal(siteCheck(bundle06([op06(TRADER, exec(UNI, concatHex([swapData, SUF])))]), { trader: TRADER }).why, 'entrypoint-code-no-router');
  assert.equal(siteCheck(bundle06([op06(TRADER, exec(KYBER, swapData))]), { trader: TRADER }).why, 'entrypoint-no-code');
  assert.equal(siteCheck(bundle06([op06(TRADER, good)]), { trader: null }).site, false);
  // same bytes sent to a random contract: the inside-search is ONLY for EntryPoint txs
  assert.equal(siteCheck({ to: OTHER, input: bundle06([op06(TRADER, good)]).input }, { trader: TRADER }).site, false);
  assert.equal(siteCheck({ to: entryPoint06Address, input: '0xdeadbeef' }, { trader: TRADER }).why, 'entrypoint-undecoded');
});
test('bundle with several userOps: only the trader\'s own op counts', () => {
  const tx = bundle06([op06(OTHER, exec(KYBER, concatHex([swapData, SUF]))), op06(TRADER, exec(KYBER, swapData))]);
  assert.equal(siteCheck(tx, { trader: TRADER }).site, false);
  const tx2 = bundle06([op06(OTHER, exec(KYBER, swapData)), op06(TRADER, exec(KYBER, concatHex([swapData, SUF])))]);
  assert.equal(siteCheck(tx2, { trader: TRADER }).site, true);
});

// ---------- real mainnet fixtures (read-only, collected by tools/pool-history.mjs + tools/scan-site-trades.mjs) ----------
const FX = new URL('./fixtures/real-trades.json', import.meta.url);
test('real mainnet trades are classified as recorded', { skip: !existsSync(FX) }, () => {
  const fx = JSON.parse(readFileSync(FX, 'utf8'));
  assert.ok(fx.length > 0);
  for (const f of fx) assert.equal(siteCheck({ to: f.to, input: f.input }, { trader: f.trader }).site, f.expectSite, `${f.note} ${f.tx}`);
});

// ---------- reserve guard ----------
test('reserve = balance − owed (positive pending of payable wallets) − in-flight', () => {
  const pending = new Map([['a', 300n], ['b', -50n], ['c', 200n], ['x', 999n]]);
  assert.deepEqual(computeReserve({ balance: 2000n, pending, inFlight: 100n, blocked: new Set(['x']) }), { owed: 600n, reserve: 1400n });
  assert.equal(computeReserve({ balance: 100n, pending: new Map([['a', 500n]]) }).reserve, -400n);
});
test('threshold = N days of average credited rebates, never below the floor', () => {
  assert.equal(reserveThreshold({ creditedInWindow: 7_000_000n, windowDays: 7, days: 2, floor: 20_000_000n }), 20_000_000n);
  assert.equal(reserveThreshold({ creditedInWindow: 140_000_000n, windowDays: 7, days: 2, floor: 20_000_000n }), 40_000_000n);
  assert.equal(reserveThreshold({ creditedInWindow: 30_000_000n, windowDays: 0.5, days: 2, floor: 0n }), 60_000_000n); // < 1 day of data → per day = all
});
test('guard: below threshold → off; recovery needs +10% (hysteresis); a negative reserve is just "off"', () => {
  assert.deepEqual(guardStep({ prev: null, reserve: 100n, threshold: 100n }), { on: true, changed: false });
  assert.deepEqual(guardStep({ prev: true, reserve: 99n, threshold: 100n }), { on: false, changed: true });
  assert.deepEqual(guardStep({ prev: false, reserve: 105n, threshold: 100n }), { on: false, changed: false });
  assert.deepEqual(guardStep({ prev: false, reserve: 110n, threshold: 100n }), { on: true, changed: true });
  assert.deepEqual(guardStep({ prev: true, reserve: -5n, threshold: 100n }), { on: false, changed: true });
});
test('alert only on change: a day of reserve readings → exactly 2 alerts (down, recovered)', () => {
  let prev = null; const alerts = [];
  for (const r of [500n, 400n, 300n, 90n, 80n, 95n, 105n, 120n, 130n, 125n]) {
    const st = guardStep({ prev, reserve: r, threshold: 100n });
    if (shouldAlert(prev, st)) alerts.push(guardMessage({ on: st.on, reserve: r, threshold: 100n, baseBps: 5000n, siteBps: 7500n, fmt: String }));
    prev = st.on;
  }
  assert.deepEqual(alerts, ['payout wallet reserve low (90 ANTc < 100): site bonus temporarily 50%', 'reserve restored: site bonus back to 75%']);
  // first evaluation already low → one alert so the team knows the bonus isn't active; then quiet
  const st = guardStep({ prev: null, reserve: 10n, threshold: 100n });
  assert.equal(shouldAlert(null, st), true);
  assert.equal(shouldAlert(false, guardStep({ prev: false, reserve: 10n, threshold: 100n })), false);
});

// ---------- analyse(): default 5000 = identical payouts to today; 7500 only for site trades with the guard on ----------
const lcHex = (a) => a.toLowerCase();
function fakeTrade({ to = KYBER, input = concatHex([swapData, SUF]), fee = 569_055n, C }) {
  const word = (v) => pad(`0x${BigInt(v).toString(16)}`).slice(2);
  const topicAddr = (a) => pad(lcHex(a));
  const credit = { address: C.HOOK, topics: [C.HOOK_CREDIT_TOPIC, C.POOL_ID, pad('0x0'), topicAddr(C.AGENT_WALLET)], data: '0x' + word(0) + word(fee) };
  const xfer = (from, toA, amt) => ({ address: C.SVAG, topics: ['0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef', topicAddr(from), topicAddr(toA)], data: '0x' + word(amt) });
  const receipt = { logs: [credit, xfer(C.POOL_MANAGER, KYBER, 1000n), xfer(KYBER, TRADER, 1000n)] };
  const log = { args: { amount0: -113_811_050n, sender: KYBER }, transactionHash: '0x' + '1'.repeat(64), logIndex: 3, blockNumber: 1n, blockHash: '0x' };
  return { log, receipt, tx: { to, input, from: TRADER } };
}
const eoaClient = { getCode: async () => '0x' };
async function coreWith(envx) {
  const keep = {}; for (const k of Object.keys(envx)) { keep[k] = process.env[k]; process.env[k] = envx[k]; }
  try { return await import('../lib/core.mjs?' + new URLSearchParams(envx)); }
  finally { for (const k of Object.keys(envx)) if (keep[k] === undefined) delete process.env[k]; else process.env[k] = keep[k]; }
}
test('default REBATE_BPS_SITE=5000: every trade (site or not, guard on or off) pays exactly fee×50% like today', async () => {
  const { analyse, C } = await coreWith({ REBATE_BPS: '5000', REBATE_BPS_SITE: '5000' });
  for (const guardOn of [true, false]) for (const input of [concatHex([swapData, SUF]), swapData]) {
    const f = fakeTrade({ input, C });
    const t = await analyse(eoaClient, f.log, f.receipt, f.tx, { guardOn });
    assert.equal(t.status, 'ok'); assert.equal(t.trader.toLowerCase(), TRADER);
    assert.equal(t.rebate, (569_055n * 5000n / 10000n).toString()); assert.equal(t.bps, 5000);
  }
});
test('REBATE_BPS_SITE=7500: site trade 75% with guard on, 50% with guard off; non-site always 50%', async () => {
  const { analyse, C } = await coreWith({ REBATE_BPS: '5000', REBATE_BPS_SITE: '7500' });
  let f = fakeTrade({ C });
  let t = await analyse(eoaClient, f.log, f.receipt, f.tx, { guardOn: true });
  assert.equal(t.site, true); assert.equal(t.siteWhy, 'router+code'); assert.equal(t.bps, 7500); assert.equal(t.rebate, '426791');
  t = await analyse(eoaClient, f.log, f.receipt, f.tx, { guardOn: false });
  assert.equal(t.bps, 5000); assert.equal(t.rebate, '284527');
  f = fakeTrade({ to: UNI, C }); // our code but not a pinned router (e.g. someone appended it on Uniswap)
  t = await analyse(eoaClient, f.log, f.receipt, f.tx, { guardOn: true });
  assert.equal(t.site, false); assert.equal(t.bps, 5000);
});

// ---------- DB migration on an existing (pre-bonus) ledger ----------
test('migration: an old live.db gets site/site_why/bps columns, keeps rows and balances, accepts new trades', () => {
  const file = path.join(mkdtempSync(path.join(tmpdir(), 'svag-mig-')), 'live.db');
  const old = new DatabaseSync(file);
  old.exec(`CREATE TABLE trades (key TEXT PRIMARY KEY, block INTEGER, block_hash TEXT, tx TEXT, side TEXT, trader TEXT,
      account_type TEXT, antc_leg TEXT, fee_ours TEXT, rebate TEXT, status TEXT, via_site INTEGER, created_at TEXT);
    CREATE TABLE payouts (id INTEGER PRIMARY KEY AUTOINCREMENT, to_addr TEXT, amount TEXT, day TEXT, status TEXT,
      nonce INTEGER, tx_hash TEXT, raw_tx TEXT, note TEXT, created_at TEXT, updated_at TEXT);
    INSERT INTO trades VALUES ('k1', 1, '0x', '0x1', 'buy', '${TRADER}', 'eoa', '100', '1000', '500', 'ok', 1, '2026-11-30T10:00:00Z');
    INSERT INTO payouts (to_addr, amount, day, status) VALUES ('${TRADER}', '200', '2026-11-30', 'confirmed');`);
  old.close();
  const db = openDb(file);
  const cols = db.raw.prepare('PRAGMA table_info(trades)').all().map((c) => c.name);
  for (const c of ['site', 'site_why', 'bps']) assert.ok(cols.includes(c));
  assert.equal(db.pending().get(TRADER), 300n);
  const row = db.raw.prepare("SELECT bps, site FROM trades WHERE key='k1'").get();
  assert.equal(row.bps, null); assert.equal(row.site, null);
  db.addTrade({ key: 'k2', block: 2, blockHash: '0x', tx: '0x2', side: 'sell', trader: TRADER, accountType: 'eoa', antcLeg: '100', feeOurs: '1000', rebate: '750', status: 'ok', viaSite: true, site: true, siteWhy: 'router+code', bps: 7500 });
  assert.equal(db.raw.prepare("SELECT bps FROM trades WHERE key='k2'").get().bps, 7500);
  assert.equal(db.pending().get(TRADER), 1050n);
  openDb(file); // reopening is a no-op (idempotent migration)
  const s = db.dayStats(new Date().toISOString().slice(0, 10), 5000n);
  assert.equal(s.siteTrades, 1); assert.equal(s.bonusTrades, 1); assert.equal(s.rebates, 750n);
});

test('failSafe: guard error, rejection, timeout or non-true → false (normal rate); never throws', async () => {
  assert.equal(await failSafe(() => true), true);
  assert.equal(await failSafe(async () => true), true);
  assert.equal(await failSafe(() => { throw new Error('rpc down'); }), false);
  assert.equal(await failSafe(async () => { throw new Error('rpc down'); }), false);
  assert.equal(await failSafe(() => 'on'), false);
  const t0 = Date.now();
  assert.equal(await failSafe(() => new Promise((r) => setTimeout(() => r(true), 2000)), 100), false);
  assert.ok(Date.now() - t0 < 1000, 'returns at the timeout, does not wait for the slow read');
  let seen = null; await failSafe(() => { throw new Error('x'); }, 100, (e) => { seen = e.message; }); assert.equal(seen, 'x');
  assert.equal(await failSafe(() => { throw new Error('x'); }, 100, () => { throw new Error('logger broke'); }), false);
});
