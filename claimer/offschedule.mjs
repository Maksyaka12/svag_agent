// Off-schedule claim + split: when the payout wallet's reserve runs low, run the SAME
// claim + 50/50 split as the daily job (claim-split.mjs --auto, unchanged: same recipients, Builder Codes, safety checks),
// without waiting for 10:00 UTC. scheduler.mjs calls check() every ~5 min. Pure decision logic here is unit-tested.
//
// Reserve (same definition as the worker's computeReserve: payout ANTc balance − owed to traders − in-flight payouts):
//   • from the worker's read-only endpoint RESERVE_URL (payout agent, private network) when it is fresh;
//   • always capped by the payout wallet's on-chain ANTc balance (reserve ≤ balance, because owed ≥ 0). With no
//     (fresh) worker signal the balance alone is used — it is an upper bound, so it can only under-trigger, never over.
// Guards: OFF_SCHEDULE_CLAIM=0 disables · shared lock with the daily run · no runs from 15 min before the daily hour to
// its end · ≥ 4 h between runs · ≤ 3 runs per UTC day · claimable ≥ OFF_CLAIM_MIN_ANTC · agent ETH ≥ OFF_MIN_GAS_ETH
// (else skip + alert) · any error → no run + alert · DRY_RUN=1 → the child runs as a plan + simulation only (nothing sent).
import { erc20Abi, formatUnits, parseUnits, formatEther } from 'viem';

export const AGENT_WALLET = '0x53C689F7c1cf61b1CC2BF7124b997c0F7D3c1d73';
export const PAYOUT_PIN = '0x8462EB544F39c498a85863fDA7752435E7fEec23';
export const ANTC = '0xb20000000000000000000016e38FD364d271Ba28', DEC = 8;
const lc = (a) => String(a || '').toLowerCase();
export const fmtA = (v) => formatUnits(BigInt(v), DEC);

// ---------- config (never throws; bad values fall back to safe defaults + a warning) ----------
export function parseConfig(env) {
  const warnings = [];
  const amt = (k, def, dec) => { const v = env[k]; if (v === undefined || v === '') return parseUnits(def, dec);
    if (!/^\d+(\.\d+)?$/.test(String(v).trim())) { warnings.push(`${k}="${v}" invalid → ${def}`); return parseUnits(def, dec); }
    try { return parseUnits(String(v).trim(), dec); } catch (e) { warnings.push(`${k}="${v}" invalid → ${def}`); return parseUnits(def, dec); } };
  const int = (k, def, lo, hi) => { const v = env[k]; if (v === undefined || v === '') return def; const n = Number(v);
    if (!Number.isInteger(n) || n < lo || n > hi) { warnings.push(`${k}="${v}" invalid → ${def}`); return def; } return n; };
  const floor = (k, v, min, def, dec) => { if (v >= min) return v; warnings.push(`${k} below the floor ${formatUnits(min, dec)} → ${def}`); return parseUnits(def, dec); };   // LOW-3
  const r = {
    enabled: env.OFF_SCHEDULE_CLAIM !== '0',
    minReserve: amt('OFF_RESERVE_MIN_ANTC', '0.5', DEC),       // trigger: reserve below this
    minClaim: amt('OFF_CLAIM_MIN_ANTC', '0.1', DEC),           // only claim when at least this is claimable
    minEth: amt('OFF_MIN_GAS_ETH', '0.00003', 18),             // agent wallet ETH needed for claim + 2 transfers
    cooldownMs: int('OFF_COOLDOWN_MIN', 240, 60, 1440) * 60e3,  // ≥ 1 h, default 4 h
    maxPerDay: int('OFF_MAX_PER_DAY', 3, 1, 6),
    dailyHour: int('CLAIM_HOUR_UTC', 10, 0, 23),
    signalMaxAgeMs: 10 * 60e3,
    warnings,
  };
  r.minClaim = floor('OFF_CLAIM_MIN_ANTC', r.minClaim, parseUnits('0.02', DEC), '0.1', DEC);
  r.minEth = floor('OFF_MIN_GAS_ETH', r.minEth, parseUnits('0.00001', 18), '0.00003', 18);
  return r;
}

// ---------- pure decisions ----------
// In the quiet window (15 min before the daily hour until it ends) the daily job owns the claim.
export function inDailyWindow(now, dailyHour) {
  const d = new Date(now), m = d.getUTCHours() * 60 + d.getUTCMinutes(), start = dailyHour * 60 - 15;
  const s = (start + 1440) % 1440, e = dailyHour * 60 + 60;
  return s < dailyHour * 60 ? m >= s && m < e : m >= s || m < e % 1440;
}
// Effective reserve: min(worker signal if fresh and for the pinned payout wallet, on-chain balance).
export function effectiveReserve({ balance, signal, now, maxAgeMs }) {
  const b = BigInt(balance);
  let src = 'balance (no worker signal)', r = b;
  if (signal) {
    const age = now - Date.parse(signal.at);
    if (lc(signal.payout) !== lc(PAYOUT_PIN)) src = 'balance (worker signal for another wallet ignored)';
    else if (!(age >= -60e3 && age <= maxAgeMs)) src = 'balance (worker signal stale)';
    else if (!/^-?\d+$/.test(String(signal.reserve))) src = 'balance (worker signal malformed)';
    else { const s = BigInt(signal.reserve); r = s < b ? s : b; src = s < b ? 'worker reserve' : 'balance (≤ worker reserve)'; }
  }
  return { reserve: r, src };
}
// state: { lastRunAt, day, runs } · returns { go: false, why } or { go: true }
export function gate({ now, cfg, state, running, reserve }) {
  if (!cfg.enabled) return { go: false, why: 'disabled (OFF_SCHEDULE_CLAIM=0)' };
  if (running) return { go: false, why: 'locked (a claim run is in progress)' };
  if (inDailyWindow(now, cfg.dailyHour)) return { go: false, why: 'daily window' };
  if (reserve >= cfg.minReserve) return { go: false, why: 'reserve ok' };
  if (state.lastRunAt && now - state.lastRunAt < cfg.cooldownMs) return { go: false, why: 'cooldown' };
  const day = new Date(now).toISOString().slice(0, 10);
  if (state.day === day && state.runs >= cfg.maxPerDay) return { go: false, why: 'daily cap reached' };
  return { go: true };
}
export function fundsCheck({ cfg, claimable, eth }) {
  if (BigInt(claimable) < cfg.minClaim) return { go: false, why: `claimable ${fmtA(claimable)} < ${fmtA(cfg.minClaim)} ANTc` };
  if (BigInt(eth) < cfg.minEth) return { go: false, why: `agent wallet ETH ${formatEther(BigInt(eth))} < ${formatEther(cfg.minEth)} — top up for gas`, alert: true };
  return { go: true };
}
export function recordRun(state, now) {
  const day = new Date(now).toISOString().slice(0, 10);
  return { lastRunAt: now, day, runs: state.day === day ? state.runs + 1 : 1 };
}
// "split 0.1 ANTc → 0x…: https://basescan.org/tx/0x… · success" lines from claim-split.mjs
export function parseSplits(out) {
  const res = [];
  for (const m of String(out).matchAll(/split ([\d.]+) ANTc → (0x[0-9a-fA-F]{40}): \S+ · (\w+)/g)) res.push({ amount: m[1], to: m[2], status: m[3] });
  return res;
}
export function runNote({ dry, before, after, splits, code }) {
  const who = (a) => lc(a) === lc(PAYOUT_PIN) ? 'payout' : lc(a) === '0x19aa2daa2b3cf41898eac02423773d7cd7b7ba58' ? 'treasury' : a;
  const claimed = splits.reduce((s, x) => s + parseUnits(x.amount, DEC), 0n);
  const head = `${dry ? 'DRY RUN ' : ''}off-schedule claim (reserve low): reserve before ${fmtA(before.reserve)} ANTc [${before.src}]`;
  if (code !== 0) return `${head} → FAILED (exit ${code}), see logs`;
  if (!splits.length) return `${head} → nothing claimed/split${dry ? ' (plan only)' : ''}`;
  return `${head} → claimed ${fmtA(claimed)} ANTc, split ${splits.map((s) => `${s.amount} → ${who(s.to)}`).join(' / ')}` +
    `${after ? ` · reserve after ${fmtA(after.reserve)} ANTc [${after.src}]` : ''}`;
}

// alert text never carries URLs (an RPC URL may hold an API key) except basescan tx links, nor long hex blobs (LOW-2)
export const redact = (m) => String(m)
  .replace(/https?:\/\/\S+/g, (u) => (/^https:\/\/basescan\.org\/tx\/0x[0-9a-fA-F]{64}$/.test(u) ? u : '<url>'))
  .replace(/0x[0-9a-fA-F]{80,}/g, '<hex>');
// RESERVE_URL must point into the Railway private network (security review 02.12, Q2) — else ignored
export const okReserveUrl = (u) => { try { const x = new URL(u); return x.protocol === 'http:' && x.hostname.endsWith('.railway.internal'); } catch (e) { return false; } };

// ---------- I/O (read-only; the claim itself is done by claim-split.mjs) ----------
export async function readReserve({ pub, url, now = Date.now(), maxAgeMs }) {
  const balance = await pub.readContract({ address: ANTC, abi: erc20Abi, functionName: 'balanceOf', args: [PAYOUT_PIN] });
  let signal = null;
  if (url && okReserveUrl(url)) { try { const r = await fetch(url, { signal: AbortSignal.timeout(4000) }); if (r.ok) signal = await r.json(); } catch (e) {} }
  return { balance, ...effectiveReserve({ balance, signal, now, maxAgeMs }) };
}
export async function readClaimable({ api, chainId = 8453 }) {
  const fc = await api(`/wallets/${AGENT_WALLET}/fee-claims?chain_id=${chainId}&state=claimable&limit=50`);
  return (fc.data || []).filter((p) => lc(p.currency?.address) === lc(ANTC) && lc(p.recipient) === lc(AGENT_WALLET) && BigInt(p.claimable_raw || '0') > 0n)
    .reduce((s, p) => s + BigInt(p.claimable_raw), 0n);
}
