// $SVAG payout agent — always-on. Watches Base blocks, finds every swap on the SVAG/ANTc pool (any venue),
// credits the trader 50% of the fee the o1 hook paid us (= 0.25% of the trade's ANTc leg) and pays it out in ANTc.
// Site bonus (01.12): trades made on svagbot.com get REBATE_BPS_SITE (75% → 0.375%) while the payout wallet's reserve
// covers it (reserve guard, lib/bonus.mjs); otherwise the normal rate. Each trade stores the rate applied (trades.bps).
// Design: DESIGN.md · Ops: README.md
//
// SAFETY
//  • DRY RUN by default. Real sends need BOTH env SEND_ENABLED=true AND the --send flag (P4), plus PAYOUT_PRIVATE_KEY
//    of a SEPARATE payout wallet (refused if it is the agent/creator wallet or a treasury wallet). The key is read once
//    from the host's secret store, removed from process.env and never logged.
//  • Kill switch (P2): env KILL_SWITCH=1, or a file state/KILL, or an automatic halt (cap breach, revert, nonce mismatch,
//    low balance, stale sanctions list). Halted = keep indexing, stop paying, alert. `--resume` clears an automatic halt.
//  • Write-ahead ledger (P3): each payout tx is signed and stored (status "signed", raw tx + hash + nonce) BEFORE it is
//    broadcast. After a crash/restart the stored tx is re-checked/re-broadcast (same hash) — never re-created → no double pay.
//  • Reorg safety: only blocks ≤ the "safe" head are processed (≈30 s behind on Base).
//  • Sanctions (P1): OFAC SDN EVM addresses (denylist.mjs), refreshed every 12 h; stale list → live payouts stop.
//  • Caps (P5): tiny defaults (0.05 ANTc/day global, 0.02/wallet/day, 0.01/payout, 30 payouts/h) — see lib/core.mjs.
//  • Single worker: lock file per mode.
//
//   node worker.mjs                 # dry run, always on
//   node worker.mjs --once          # one pass and exit (dry run)
//   node worker.mjs --status        # print ledger state
//   node worker.mjs --resume        # clear an automatic halt (after the cause is checked)
//   SEND_ENABLED=true node worker.mjs --send    # LIVE
import { createWalletClient, http, encodeFunctionData, concatHex, erc20Abi, keccak256, formatEther, decodeEventLog, toEventSelector } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { base } from 'viem/chains';
import { existsSync, mkdirSync, writeFileSync, readFileSync, unlinkSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { C, lc, fmt, makeClients, swapEvent, analyse, minPayoutAntc } from './lib/core.mjs';
import { openDb } from './lib/db.mjs';
import { planPayouts } from './lib/plan.mjs';
import { startLogStream } from './lib/stream.mjs';
import { computeReserve, reserveThreshold, guardStep, guardMessage, shouldAlert, requestOffScheduleClaim, pct, failSafeValue, applySiteBonus, makeGuardCache } from './lib/bonus.mjs';
import { loadDenylist, refreshDenylist } from './denylist.mjs';
import { startReserveServer } from './lib/reserve-http.mjs';

const argv = process.argv.slice(2), arg = (k, d) => { const i = argv.indexOf('--' + k); return i >= 0 ? argv[i + 1] : d; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
if (argv.includes('--send') && process.env.SEND_ENABLED !== 'true') { console.error('--send needs SEND_ENABLED=true in the environment too'); process.exit(2); }
const LIVE = argv.includes('--send') && process.env.SEND_ENABLED === 'true';
const MODE = LIVE ? 'live' : 'dryrun';
const STATE = process.env.STATE_DIR || path.join(path.dirname(fileURLToPath(import.meta.url)), 'state');
mkdirSync(STATE, { recursive: true });
const db = openDb(path.join(STATE, `${MODE}.db`));
const { client, wsUrl } = makeClients();
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), `[${MODE}]`, ...a);

// ---------- alerts (stdout + optional webhook: Discord/Slack/Telegram-bridge style JSON) ----------
const lastAlert = new Map();
async function alert(msg) {
  console.error(new Date().toISOString(), `[${MODE}] ALERT:`, msg);
  if (Date.now() - (lastAlert.get(msg) || 0) < 3600e3) return; lastAlert.set(msg, Date.now());
  const tg = process.env.TELEGRAM_BOT_TOKEN, chat = process.env.TELEGRAM_CHAT_ID; // alerts to Telegram
  if (tg && chat) { try { await fetch(`https://api.telegram.org/bot${tg}/sendMessage`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ chat_id: chat, text: `[svag payout ${MODE}] ${msg}`.slice(0, 3900), disable_web_page_preview: true }), signal: AbortSignal.timeout(8000) }); } catch (e) {} }
  const url = process.env.ALERT_WEBHOOK || process.env.ALERT_WEBHOOK_URL; if (!url) return; // optional: Discord webhook URL
  try { await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(/hooks.slack.com/.test(url) ? { text: `[svag payout ${MODE}] ${msg}` } : { content: `[svag payout ${MODE}] ${msg}`.slice(0, 1900) }), signal: AbortSignal.timeout(8000) }); } catch (e) {}
}
const killFile = path.join(STATE, 'KILL');
const haltReason = () => process.env.KILL_SWITCH === '1' ? 'KILL_SWITCH=1' : existsSync(killFile) ? 'state/KILL file' : db.meta('halted');
async function halt(reason) { db.setMeta('halted', reason); await alert('HALTED: ' + reason); }

// ---------- daily stats line (read-only) ----------
// never throws (rule: the new code must never stall a tick / payouts)
function statsText(day) { try { return statsTextUnsafe(day); } catch (e) { return `stats ${day}: unavailable (${e.message})`; } }
function statsTextUnsafe(day) {
  const s = db.dayStats(day, C.REBATE_BPS);
  const share = (a, b) => (b > 0n ? (Number((a * 10000n) / b) / 100).toFixed(1) + '%' : '—');
  return `stats ${day}: ${s.trades} trades · volume ${fmt(s.vol)} ANTc · rebates ${fmt(s.rebates)} ANTc · payouts ${s.payouts} (${fmt(s.paid)} ANTc)` +
    ` · site ${s.siteTrades} trades (${share(BigInt(s.siteTrades), BigInt(s.trades))}), volume ${share(s.siteVol, s.vol)}, rebates ${fmt(s.siteRebates)} ANTc, at bonus rate ${s.bonusTrades}` +
    ` · reserve ${db.meta('site_bonus_reserve') ? fmt(db.meta('site_bonus_reserve')) : '—'} / threshold ${db.meta('site_bonus_threshold') ? fmt(db.meta('site_bonus_threshold')) : '—'} ANTc · site bonus ${db.meta('site_bonus') || 'unknown'} (${pct(C.REBATE_BPS_SITE)} / fallback ${pct(C.REBATE_BPS)})`;
}

// ---------- one-shot commands ----------
if (argv.includes('--resume')) { db.delMeta('halted'); console.log(`${MODE}: automatic halt cleared (KILL_SWITCH / state/KILL still apply if set)`); process.exit(0); }
if (argv.includes('--status')) {
  const r = (sql, ...p) => db.raw.prepare(sql).all(...p);
  const pend = [...db.pending().entries()].filter(([, v]) => v > 0n);
  console.log(JSON.stringify({ mode: MODE, halted: haltReason() || null, cursor: db.meta('cursor'), trades: r(`SELECT status, COUNT(*) n FROM trades GROUP BY status`),
    payouts: r(`SELECT status, COUNT(*) n, SUM(CAST(amount AS INTEGER)) units FROM payouts GROUP BY status`).map((x) => ({ ...x, antc: fmt(x.units || 0) })),
    siteBonus: { siteBps: Number(C.REBATE_BPS_SITE), baseBps: Number(C.REBATE_BPS), guard: db.meta('site_bonus'), reserve: db.meta('site_bonus_reserve'), threshold: db.meta('site_bonus_threshold') },
    today: statsText(new Date().toISOString().slice(0, 10)),
    walletsPending: pend.length, pendingAntc: fmt(pend.reduce((s, [, v]) => s + v, 0n)), blocked: r('SELECT * FROM blocked'),
    denylist: (({ set, ageH }) => ({ count: set.size, ageH: Number.isFinite(ageH) ? +ageH.toFixed(1) : null }))(loadDenylist()) }, null, 1));
  process.exit(0);
}

// ---------- single-worker lock ----------
const lockFile = path.join(STATE, `worker-${MODE}.lock`);
if (existsSync(lockFile)) {
  const pid = Number(readFileSync(lockFile, 'utf8'));
  let alive = false; try { process.kill(pid, 0); alive = true; } catch (e) {}
  if (alive && pid !== process.pid) { console.error(`another ${MODE} worker is running (pid ${pid})`); process.exit(3); }
}
writeFileSync(lockFile, String(process.pid));
const unlock = () => { try { if (readFileSync(lockFile, 'utf8') === String(process.pid)) unlinkSync(lockFile); } catch (e) {} };

// ---------- payout wallet (live only) ----------
let account = null, wallet = null;
if (LIVE) {
  const key = process.env.PAYOUT_PRIVATE_KEY; delete process.env.PAYOUT_PRIVATE_KEY;
  if (!key) { console.error('LIVE needs PAYOUT_PRIVATE_KEY (host secret)'); unlock(); process.exit(2); }
  account = privateKeyToAccount(key);
  const forbidden = [C.AGENT_WALLET, ...C.TEAM_WALLETS].map(lc);
  if (!C.PAYOUT_ADDRESS || lc(account.address) !== lc(C.PAYOUT_ADDRESS)) { console.error('PAYOUT_ADDRESS does not match the payout key'); unlock(); process.exit(2); }
  if (forbidden.includes(lc(account.address))) { console.error('refusing: the payout key must be a separate wallet, not the creator/treasury wallet'); unlock(); process.exit(2); }
  wallet = createWalletClient({ account, chain: base, transport: http(process.env.BASE_RPC || 'https://mainnet.base.org') });
}
const payer = LIVE ? account.address : (C.PAYOUT_ADDRESS || C.AGENT_WALLET); // dry run simulates from the payout wallet if known

// ---------- 1. reconcile write-ahead entries (live) ----------
async function reconcile() {
  if (!LIVE) return true;
  for (const p of db.openPayouts()) {
    const r = await client.getTransactionReceipt({ hash: p.tx_hash }).catch(() => null);
    if (r) {
      if (r.status === 'success') db.setPayout(p.id, 'confirmed');
      else { db.setPayout(p.id, 'failed', 'reverted'); await halt(`payout #${p.id} reverted (${p.tx_hash})`); }
      continue;
    }
    const used = await client.getTransactionCount({ address: account.address, blockTag: 'latest' });
    if (used > p.nonce) { db.setPayout(p.id, 'unknown', 'nonce used, our tx not found'); await halt(`payout #${p.id}: nonce ${p.nonce} used by another tx — check the payout wallet`); continue; }
    try { await client.sendRawTransaction({ serializedTransaction: p.raw_tx }); db.setPayout(p.id, 'sent'); log(`re-broadcast payout #${p.id}`); }
    catch (e) { if (!/known|underpriced|nonce too low/i.test(e.message)) await alert(`re-broadcast #${p.id} failed: ${e.shortMessage || e.message}`); }
  }
  return db.openPayouts().length === 0; // sequential: no new payouts while one is in flight
}

// ---------- 1b. site-bonus reserve guard ----------
// reserve = payout wallet ANTc − owed to traders − in-flight payouts; threshold = max(floor, N days of average credited
// rebates over the last 7 days). Alert ONLY on a state change (state kept in meta, so restarts don't re-alert).
// Rule: ANY error or a slow read (> GUARD_TIMEOUT_MS) → today's normal rate and payouts carry on as before.
// Security review 01.12:
//   F1 every pass with trades re-reads the reserve (fresh=true) and spends it trade by trade (applySiteBonus), so a burst
//      or a catch-up after downtime can't grant more bonus than the reserve holds above the threshold;
//   F4 a failed/slow read is cached for 30 s (one 5 s wait at most, not one per tick); a good one for 60 s (tick refresh);
//   F6 one evaluation at a time (in-flight promise), alerts are fire-and-forget (never awaited on this path).
const BONUS = C.REBATE_BPS_SITE > C.REBATE_BPS;
const GUARD_TIMEOUT_MS = 5000, GUARD_OK_MS = 60e3, GUARD_FAIL_MS = 30e3;
const guardState = () => (db.meta('site_bonus') === 'on' ? true : db.meta('site_bonus') === 'off' ? false : null);
const guard = (opts) => (BONUS ? guardCached(opts) : Promise.resolve(null));
const guardCached = makeGuardCache({ evaluate: () => evaluateGuard(), okMs: GUARD_OK_MS, failMs: GUARD_FAIL_MS, staleMs: GUARD_TIMEOUT_MS,
  onError: (e) => log('site bonus guard error → normal rate:', e.shortMessage || e.message) });
// never throws, never waits more than GUARD_TIMEOUT_MS; null = no bonus this pass
const safeGuard = (opts) => failSafeValue(() => guard(opts), GUARD_TIMEOUT_MS, (e) => log('site bonus guard error → normal rate:', e.shortMessage || e.message), null);
async function evaluateGuard() {
  const addr = LIVE ? account.address : C.PAYOUT_ADDRESS;
  if (!addr) return { ok: false };
  const balance = await client.readContract({ address: C.ANTC, abi: erc20Abi, functionName: 'balanceOf', args: [addr] });
  const prev = guardState();
  const { reserve } = computeReserve({ balance, pending: db.pending(), inFlight: db.inFlight(), blocked: db.blocked() });
  const first = db.firstTrade();
  const windowDays = first ? Math.min(7, Math.max(1, (Date.now() - Date.parse(first)) / 86400e3)) : 1;
  const threshold = reserveThreshold({ creditedInWindow: db.creditedSince(new Date(Date.now() - 7 * 86400e3).toISOString()).sum,
    windowDays, days: C.SITE_BONUS_MIN_RESERVE_DAYS, floor: C.SITE_BONUS_MIN_RESERVE });
  const st = guardStep({ prev, reserve, threshold });
  // off-schedule claim + split (claimer/offschedule.mjs) refills the reserve when it runs low.
  if (!st.on && prev !== false) requestOffScheduleClaim({ reserve, threshold }).catch(() => {});
  db.setMeta('site_bonus', st.on ? 'on' : 'off'); db.setMeta('site_bonus_reserve', reserve); db.setMeta('site_bonus_threshold', threshold); db.setMeta('site_bonus_at', new Date().toISOString());
  if (shouldAlert(prev, st)) alert(guardMessage({ on: st.on, reserve, threshold, baseBps: C.REBATE_BPS, siteBps: C.REBATE_BPS_SITE, fmt })).catch(() => {});
  if (prev === null) log(`site bonus guard: ${st.on ? 'on' : 'off'} · reserve ${fmt(reserve)} ANTc · threshold ${fmt(threshold)} ANTc`);
  return { ok: true, on: st.on, reserve, threshold };
}

// ---------- 2. index new swaps up to the safe head ----------
// WS mode (BASE_WS): swap logs arrive via eth_subscribe into `buffer`; a block is processed only once safe ≥ block.
// Blocks the stream didn't cover (before it connected, or during a disconnect) are backfilled with HTTP getLogs in
// LOGS_CHUNK-block ranges. No BASE_WS, or stream down → pure HTTP getLogs (old path). Same ledger + cursor semantics.
const SWAP_TOPIC = toEventSelector(swapEvent);
const buffer = new Map(); // "tx:logIndex" → normalized log
let stream = null;
function bufferLog(raw) {
  const key = raw.transactionHash + ':' + Number(raw.logIndex);
  if (raw.removed) { buffer.delete(key); return; }          // reorged out
  let ev; try { ev = decodeEventLog({ abi: [swapEvent], data: raw.data, topics: raw.topics }); } catch (e) { return; }
  if (lc(ev.args.id) !== C.POOL_ID) return;
  buffer.set(key, { args: ev.args, transactionHash: raw.transactionHash, logIndex: Number(raw.logIndex), blockNumber: BigInt(raw.blockNumber), blockHash: raw.blockHash });
}
async function httpLogs(from, to) {
  const out = [];
  for (let a = from; a <= to; a += C.CHUNK) {
    const b = a + C.CHUNK - 1n > to ? to : a + C.CHUNK - 1n;
    out.push(...await client.getLogs({ address: C.POOL_MANAGER, event: swapEvent, args: { id: C.POOL_ID }, fromBlock: a, toBlock: b }));
  }
  return out;
}

async function index() {
  const safeHead = (await client.getBlock({ blockTag: 'safe' })).number;
  const gen = stream ? stream.state.gen : 0, cov = stream ? stream.state.coveredFrom : null, ver = stream ? stream.state.verifiedTo : null;
  // with a live stream, go no further than the last block the socket has confirmed (ping) — see lib/stream.mjs
  const safe = cov !== null && ver !== null && ver < safeHead ? ver : safeHead;
  let next = db.meta('cursor') ? BigInt(db.meta('cursor')) : null;
  if (next === null) {
    const lb = Number(arg('lookback', LIVE ? '0' : '20')); // live never back-pays history unless asked
    next = safe + 1n - BigInt(Math.round(lb * 60 * 5));    // 5 blocks/s since Denim
    db.setMeta('cursor', next);
  }
  if (next > safe) return 0;
  const httpTo = cov === null ? safe : (cov - 1n < safe ? cov - 1n : safe);
  const logs = next <= httpTo ? await httpLogs(next, httpTo) : [];
  const fromBuf = cov === null ? [] : [...buffer.values()].filter((l) => l.blockNumber >= next && l.blockNumber >= cov && l.blockNumber <= safe);
  const seen = new Set(), all = [];
  for (const l of [...logs, ...fromBuf]) { const k = l.transactionHash + ':' + l.logIndex; if (!seen.has(k)) { seen.add(k); all.push(l); } }
  all.sort((x, y) => (x.blockNumber === y.blockNumber ? x.logIndex - y.logIndex : x.blockNumber < y.blockNumber ? -1 : 1));
  const trades = [];
  // site bonus: fresh reserve for this pass, spent trade by trade (F1); no guard → everything at the normal rate
  const g = all.length ? await safeGuard({ fresh: true }) : null;
  const budget = g && g.ok && g.on ? { reserveLeft: g.reserve, threshold: g.threshold, granted: 0n, refused: 0 } : null;
  for (const l of all) {
    const [receipt, tx] = await Promise.all([client.getTransactionReceipt({ hash: l.transactionHash }), client.getTransaction({ hash: l.transactionHash })]);
    const t = await analyse(client, l, receipt, tx); // normal rate (exactly as before the bonus)
    let t2 = t; try { t2 = applySiteBonus(t, budget, { baseBps: C.REBATE_BPS, siteBps: C.REBATE_BPS_SITE }); } catch (e) { t2 = t; }
    trades.push(t2);
  }
  if (budget && (budget.granted > 0n || budget.refused)) log(`site bonus this pass: +${fmt(budget.granted)} ANTc extra granted${budget.refused ? `, ${budget.refused} site trade(s) at the normal rate (reserve)` : ''}`);
  if (stream && stream.state.gen !== gen) { log('stream dropped during this pass — will backfill next tick'); return 0; } // buffer not trustworthy
  db.tx(() => { for (const t of trades) db.addTrade(t); db.markSandwiches(Number(next), Number(safe)); db.setMeta('cursor', safe + 1n); });
  for (const [k, l] of buffer) if (l.blockNumber <= safe) buffer.delete(k);
  for (const t of trades) log(`${t.side.padEnd(4)} blk ${t.block} fee→us ${fmt(t.feeOurs)} · reward ${fmt(t.rebate)} ANTc (${pct(t.bps)}${t.site ? ' site' : ''}) · ${t.trader || '—'} · ${t.status}`);
  if (logs.length || next <= httpTo) log(`indexed ${next}…${safe}: ${trades.length} swap(s) (http backfill ${next <= httpTo ? httpTo - next + 1n : 0n} blocks, stream ${fromBuf.length})`);
  return trades.length;
}

// ---------- 3. pay ----------
async function pay() {
  const h = haltReason(); if (h) { log('paused:', h); return; }
  let dl = loadDenylist();
  if (dl.ageH > C.DENYLIST_MAX_AGE_H) { try { await refreshDenylist(); dl = loadDenylist(); } catch (e) { await alert('denylist refresh failed: ' + e.message); } }
  if (dl.ageH > C.DENYLIST_MAX_AGE_H) { if (LIVE) { await alert('sanctions list missing/stale — payouts paused'); return; } log('WARN sanctions list stale (dry run continues)'); }
  const { min, antcUsd } = await minPayoutAntc();
  const day = new Date().toISOString().slice(0, 10);
  const paidToday = db.paidToday(day);
  const plan = planPayouts({ pending: db.pending(), paidToday, globalPaidToday: [...paidToday.values()].reduce((s, v) => s + v, 0n),
    payoutsLastHour: db.payoutsSince(new Date(Date.now() - 3600e3).toISOString()), min, blocked: db.blocked(), denied: dl.set,
    caps: { globalDay: C.CAP_GLOBAL_DAY, perWalletDay: C.CAP_PER_WALLET_DAY, perPayout: C.CAP_PER_PAYOUT, perHour: C.MAX_PAYOUTS_PER_HOUR } });
  if (plan.breach) return halt('cap invariant breached in plan');
  for (const s of plan.skipped) {
    if (s.why === 'sanctions-denylist') { db.blockWallet(s.addr, 'OFAC SDN'); await alert(`sanctioned address held: ${s.addr} (${fmt(s.amount)} ANTc)`); }
    else if (s.why === 'global-day-cap') await alert(`global day cap reached (${fmt(C.CAP_GLOBAL_DAY)} ANTc) — rest waits for tomorrow`);
  }
  if (!plan.payouts.length) return;
  log(`min payout ${fmt(min)} ANTc${antcUsd ? ` ($0.01 @ ANTc $${antcUsd.toFixed(2)})` : ' (fallback)'} · ${plan.payouts.length} payout(s)`);

  for (const p of plan.payouts) {
    if (haltReason()) return;
    const data = concatHex([encodeFunctionData({ abi: erc20Abi, functionName: 'transfer', args: [p.to, p.amount] }), C.AGENT_SUFFIX]);
    // pre-check: the exact transfer from the payer, against current state (B20: pause → receiver → policy → balance)
    let sim;
    try { sim = (await client.simulateCalls({ account: payer, calls: [{ to: C.ANTC, data }] })).results[0]; }
    catch (e) { await alert('simulation RPC error: ' + (e.shortMessage || e.message)); return; }
    if (sim.status !== 'success') {
      const why = (sim.error?.shortMessage || sim.error?.message || 'revert').slice(0, 120);
      if (/balance/i.test(why)) { if (LIVE) return halt('payout wallet ANTc balance too low'); log(`  ${p.to} ${fmt(p.amount)} — sim: balance (stand-in wallet), recorded anyway`); }
      else { db.blockWallet(p.to, 'ANTc policy: ' + why); log(`  ${p.to} skipped for good — ANTc policy: ${why}`); continue; } // no retries
    }
    if (!LIVE) { db.addPayout({ to: p.to, amount: p.amount, day, status: 'dry-run', note: sim.status === 'success' ? 'sim-ok' : 'sim-balance' }); log(`  → ${p.to} ${fmt(p.amount)} ANTc · NOT SENT (dry run)`); continue; }

    const eth = await client.getBalance({ address: account.address });
    if (eth < C.MIN_ETH_RESERVE) return halt(`payout wallet ETH low (${formatEther(eth)})`);
    const chainNonce = await client.getTransactionCount({ address: account.address, blockTag: 'pending' });
    const nonce = Math.max(chainNonce, (db.maxNonce() ?? -1) + 1);
    const req = await wallet.prepareTransactionRequest({ to: C.ANTC, data, nonce, chainId: base.id });
    const raw = await wallet.signTransaction(req), hash = keccak256(raw);
    const id = db.addPayout({ to: p.to, amount: p.amount, day, status: 'signed', nonce, txHash: hash, rawTx: raw }); // WRITE-AHEAD
    try { await client.sendRawTransaction({ serializedTransaction: raw }); db.setPayout(id, 'sent'); }
    catch (e) { await alert(`broadcast #${id} failed (will reconcile): ${e.shortMessage || e.message}`); return; }
    const r = await client.waitForTransactionReceipt({ hash, timeout: 60000 }).catch(() => null);
    if (!r) return; // reconcile next tick
    if (r.status === 'success') { db.setPayout(id, 'confirmed'); log(`  → ${p.to} ${fmt(p.amount)} ANTc · ${hash}`); }
    else { db.setPayout(id, 'failed', 'reverted'); return halt(`payout #${id} reverted (${hash})`); }
  }
}

// ---------- loop ----------
// WS mode: tick every TICK_MS while swaps wait in the buffer or a payout is open, else every IDLE_MS (keeps the
// cursor fresh so a restart backfills little). HTTP-only mode or stream down: every TICK_MS (old behaviour).
let busy = false, lastRun = 0, stopping = false;
const TICK_MS = Number(process.env.TICK_MS || 5000), IDLE_MS = Number(process.env.IDLE_MS || 60000);
async function tick() {
  if (busy || stopping) return; busy = true; lastRun = Date.now();
  try {
    await safeGuard(); // site bonus state refresh / alerts (never throws, ≤ 5 s, cached)
    if (await reconcile()) { await index(); await pay(); } else await index();
    try { const today = new Date().toISOString().slice(0, 10), lastDay = db.meta('stats_day'); // daily stats (read-only)
      if (lastDay !== today) { if (lastDay) log(statsText(lastDay)); db.setMeta('stats_day', today); } } catch (e) {}
    writeFileSync(path.join(STATE, `health-${MODE}.json`), JSON.stringify({ at: new Date().toISOString(), cursor: db.meta('cursor'), stream: stream ? { up: stream.state.connected, coveredFrom: String(stream.state.coveredFrom) } : null, buffered: buffer.size, halted: haltReason() || null }));
  } catch (e) { await alert('tick failed: ' + (e.shortMessage || e.message)); }
  finally { busy = false; }
}
const dueIn = () => (!stream || stream.state.coveredFrom === null || buffer.size > 0 || db.openPayouts().length) ? TICK_MS : IDLE_MS;

if (wsUrl) stream = startLogStream({ url: wsUrl, address: C.POOL_MANAGER, topics: [SWAP_TOPIC, C.POOL_ID], onLog: (l) => { bufferLog(l); },
  onState: (e) => { if (e.event === 'up') log(`log stream up · covered from block ${e.coveredFrom}`); else alert(`log stream down (${e.why}) — HTTP backfill until it reconnects`); } });
log(statsText(new Date().toISOString().slice(0, 10)) + ' (so far)');
for (const w of C.CONFIG_WARNINGS || []) log('config warning:', w);
log(`site bonus: ${BONUS ? `${pct(C.REBATE_BPS_SITE)} for site trades, guard ${C.SITE_BONUS_MIN_RESERVE_DAYS} days (floor ${fmt(C.SITE_BONUS_MIN_RESERVE)} ANTc)` : 'off (REBATE_BPS_SITE ≤ REBATE_BPS)'}`);
log(`start · ${LIVE ? 'LIVE SENDS' : 'dry run (no key, nothing sent)'} · swaps via ${wsUrl ? 'websocket log stream + http backfill' : 'http getLogs'} · payer ${payer}`);
// read-only reserve signal for the claimer's off-schedule refill (opt-in: RESERVE_PORT; never affects payouts)
if (process.env.RESERVE_PORT && !argv.includes('--once')) startReserveServer({ port: process.env.RESERVE_PORT, meta: (k) => db.meta(k), payout: payer, log });
if (argv.includes('--once')) { if (stream) await sleep(3000); await tick(); stream?.stop(); unlock(); process.exit(0); }
const loop = setInterval(() => { if (Date.now() - lastRun >= dueIn()) tick(); }, 1000);
const dlTimer = setInterval(() => refreshDenylist().then((d) => log(`denylist refreshed: ${d.count}`)).catch((e) => alert('denylist refresh failed: ' + e.message)), 12 * 3600e3);
async function shutdown(sig) {
  stopping = true; log(`${sig}: stopping`); clearInterval(loop); clearInterval(dlTimer); stream?.stop();
  for (let i = 0; busy && i < 120; i++) await sleep(500); // let an in-flight payout finish its bookkeeping
  unlock(); process.exit(0);
}
process.on('SIGINT', () => shutdown('SIGINT')); process.on('SIGTERM', () => shutdown('SIGTERM'));
