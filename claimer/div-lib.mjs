// $SVAG holder dividends: pure logic, no I/O (unit-tested in test/div.test.mjs).
// every day at 12:00 UTC all $SVAG protocol revenue is claimed, swapped to ANTc and split
// 20% infrastructure (0x19aa…ba58) · 30% buyback & burn of $SVAG · 50% to $SVAG holders holding ≥ 500,000 $SVAG.
// Holder weight = average balance over the last 24 hourly snapshots (an hour below 500K counts 0)
//                 × loyalty 1 + min(days held ≥ 500K without a break, 30) / 30   (×1 → ×2 after 30 days).

export const MIN_HOLD = 500_000n * 10n ** 18n;            // 500K $SVAG (18 decimals)
export const SPLIT_BPS = { infra: 2000n, burn: 3000n, holders: 5000n };
export const LOYALTY_MAX_DAYS = 30;
const DAY = 864e5;
const lc = (a) => String(a || '').toLowerCase();

// pinned addresses that never get holder dividends (plus plain contracts and sanctioned addresses, checked at I/O level)
export const NEVER = new Set([
  '0x498581ff718922c3f8e6a244956af099b2652b2b',   // Uniswap v4 PoolManager (holds the pool's $SVAG)
  '0x1f91c998e7c2f4b690d75bdbf6502bdcd6e02acc',   // o1 hook of the $SVAG pool
  '0x9c7155d7216454d9d894f792c8b5c564f2c66acc',   // o1 Tax hook
  '0xfae34bd1311b37d315bf412cc1a4e441f07f4517',   // o1 FeeEscrow
  '0x000000000000000000000000000000000000dead', '0x0000000000000000000000000000000000000000',
  '0xb200000000000000000000c6bfaaf26aad50f901',   // $SVAG itself
  '0x53c689f7c1cf61b1cc2bf7124b997c0f7d3c1d73',   // agent wallet (pays the dividends)
  '0x8462eb544f39c498a85863fda7752435e7feec23',   // payout wallet
  '0x19aa2daa2b3cf41898eac02423773d7cd7b7ba58',   // infrastructure wallet (gets the 20%)
  '0x6131b5fae19ea4f9d964eac0408e4408b66337b5',   // KyberSwap router
  '0x1231deb6f5749ef6ce6943a275a1d3e7486f4eae',   // LI.FI Diamond
].map(lc));

/** split an ANTc amount (raw) → { infra, burn, holders }; rounding dust goes to holders */
export function splitPot(total) {
  const infra = total * SPLIT_BPS.infra / 10000n, burn = total * SPLIT_BPS.burn / 10000n;
  return { infra, burn, holders: total - infra - burn };
}

/** streaks after one snapshot: { addr: sinceMs } — an address keeps its start while it stays ≥ 500K, else it is dropped */
export function nextStreaks(streaks, snapshot) {
  const out = {};
  for (const [a, raw] of Object.entries(snapshot.balances || {})) if (BigInt(raw) >= MIN_HOLD) out[lc(a)] = streaks?.[lc(a)] ?? snapshot.at;
  return out;
}

export function loyalty(sinceMs, nowMs) {
  const days = Math.max(0, (nowMs - sinceMs) / DAY);
  return 1 + Math.min(days, LOYALTY_MAX_DAYS) / LOYALTY_MAX_DAYS;
}

/**
 * weights for one payout. snapshots: [{ at, balances: { addr: rawString } }] taken in the 24 h before `now`.
 * → Map addr → weight (BigInt, whole tokens × loyalty × 1e6). Hours below 500K count 0; missing hours count 0 for everyone.
 */
export function weights(snapshots, streaks, now) {
  const snaps = snapshots.filter((s) => s.at > now - DAY && s.at <= now);
  const w = new Map();
  if (!snaps.length) return w;
  const sum = new Map();
  for (const s of snaps) for (const [a, raw] of Object.entries(s.balances || {})) {
    const v = BigInt(raw); if (v < MIN_HOLD || NEVER.has(lc(a))) continue;
    sum.set(lc(a), (sum.get(lc(a)) || 0n) + v);
  }
  for (const [a, total] of sum) {
    const avgTokens = total * 10n ** 6n / BigInt(snaps.length) / 10n ** 18n;   // average $SVAG over the day (in millionths)
    const since = streaks?.[a]; if (since === undefined) continue;     // not holding ≥ 500K right now → no share today
    const mult = BigInt(Math.round(loyalty(since, now) * 1e6));
    if (avgTokens > 0n) w.set(a, avgTokens * mult);
  }
  return w;
}

/**
 * pot (raw ANTc) + per-wallet carry → payouts. Amounts under `min` are carried to the next day (not lost).
 * → { pay: [{ addr, amount }], carry: { addr: rawString }, rest } ; rest = rounding left in the pot (goes to tomorrow's pot)
 */
export function allocate(pot, w, carry = {}, min = 0n) {
  const W = [...w.values()].reduce((a, b) => a + b, 0n);
  const due = new Map(Object.entries(carry).map(([a, v]) => [lc(a), BigInt(v)]));
  let used = 0n;
  if (W > 0n) for (const [a, x] of w) { const s = pot * x / W; used += s; due.set(a, (due.get(a) || 0n) + s); }
  const pay = [], left = {};
  for (const [a, v] of due) { if (v <= 0n) continue; if (v >= min && w.has(a)) pay.push({ addr: a, amount: v }); else left[a] = String(v); }
  pay.sort((x, y) => (y.amount > x.amount ? 1 : y.amount < x.amount ? -1 : 0));
  return { pay, carry: left, rest: pot - used };
}

/**
 * Should the live run start now? (checked every minute) An unfinished run goes on at any hour; a new day starts at `hour`
 * UTC or later (a restart or a busy lock at 12:00 never skips the day). After an unfinished try: not before nextTry.
 */
export function divDue({ now, hour, open, paidDays = [], doneDay = null, nextTry = 0 }) {
  if (now < nextTry) return false;
  if (open) return true;
  const d = new Date(now), day = d.toISOString().slice(0, 10);
  return d.getUTCHours() >= hour && doneDay !== day && !paidDays.includes(day);
}

/** public list of one day's payout (23.12): every holder with the amount and the tx that paid exactly them, biggest first */
export function payoutDay(ledger, date) {
  const p = (ledger?.payouts || []).find((x) => x.date === date); if (!p) return null;
  const rate = p.usd && Number(p.antc) ? p.usd / Number(p.antc) : 0;
  return { date: p.date, paid: (p.holders?.txs || []).map((x) => ({ to: x.to, amount: Number(x.amount) / 1e8, usd: rate ? Number((Number(x.amount) * rate).toFixed(4)) : null, tx: x.tx })).sort((a, b) => b.amount - a.amount) };
}
