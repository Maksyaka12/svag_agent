// Site bonus: trades made on svagbot.com get REBATE_BPS_SITE (7500 = 75% of our fee share =
// 0.375% of the ANTc leg) instead of REBATE_BPS (5000 = 50% = 0.25%). The claim split stays 50/50, so the extra 25%
// comes from the payout wallet's RESERVE (rebates nobody could take: excluded/contract wallets, < $0.01 dust, caps).
// Reserve guard: reserve < ~N days of average payouts → site trades fall back to REBATE_BPS (never below it, never
// negative). Alert only when the state changes. Pure functions here (unit-tested); I/O lives in worker.mjs.

// Rate for one trade. Non-site trades always get baseBps. A site trade never gets less than a normal one.
export function rebateBps({ site, guardOn, baseBps, siteBps }) {
  if (!site || !guardOn) return baseBps;
  return siteBps > baseBps ? siteBps : baseBps;
}
export const rebateOf = (feeOurs, bps) => (BigInt(feeOurs) * BigInt(bps)) / 10000n;

// reserve = payout wallet ANTc balance − everything still owed to traders (positive pending of payable wallets)
//           − payouts signed/sent but not yet confirmed (still in the balance, already promised).
// Wallets that are blocked (ANTc policy / sanctions) are never paid, so their pending is not "owed".
export function computeReserve({ balance, pending, inFlight = 0n, blocked = new Set() }) {
  let owed = inFlight;
  for (const [a, v] of pending) if (v > 0n && !blocked.has(a)) owed += v;
  return { owed, reserve: BigInt(balance) - owed };
}

// threshold = max(floor, days × average daily rebates credited over the last `windowDays` (or since the first trade)).
export function reserveThreshold({ creditedInWindow, windowDays, days, floor }) {
  const w = windowDays > 0 ? windowDays : 1;
  const perDay = BigInt(creditedInWindow) / BigInt(Math.ceil(w));
  const t = perDay * BigInt(Math.round(days * 1000)) / 1000n;
  return t > floor ? t : floor;
}

// One guard step with 10% hysteresis on recovery (no flapping alerts around the line).
// prev: true (bonus on) | false (fallback) | null (unknown → decide fresh). Returns { on, changed }.
export function guardStep({ prev, reserve, threshold, hysteresisBps = 1000n }) {
  const up = threshold + (threshold * BigInt(hysteresisBps)) / 10000n;
  let on;
  if (prev === true) on = reserve >= threshold;
  else if (prev === false) on = reserve >= up;
  else on = reserve >= threshold;
  return { on, changed: prev !== null && prev !== on };
}

export const pct = (bps) => `${Number(bps) / 100}%`;
export function guardMessage({ on, reserve, threshold, baseBps, siteBps, fmt }) {
  return on
    ? `reserve restored: site bonus back to ${pct(siteBps)}`
    : `payout wallet reserve low (${fmt(reserve)} ANTc < ${fmt(threshold)}): site bonus temporarily ${pct(baseBps)}`;
}

// Note: the off-schedule claim + 50/50 split (claimer/offschedule.mjs) refills the reserve when it runs low
// (instead of, or before, lowering the site bonus). Hook point: worker.mjs → updateGuard(), right before a
// "bonus on → off" change. It would need the agent wallet key (svag-claimer service), so it must live in the claimer,
// triggered by a signal from here — never by giving this worker the creator key.
export async function requestOffScheduleClaim(/* { reserve, threshold } */) { return false; }

// Alert only on a real state change — plus once at the first evaluation if the bonus starts in fallback
// (so the team learns the bonus is not active right after a deploy). Steady state → no alert.
export const shouldAlert = (prev, st) => st.changed || (prev === null && !st.on);

// Rule: the new code must never stall or skip a payout. Runs fn(); any throw, rejection, non-true result or
// a result later than ms → false (= today's normal rate). Never throws.
export async function failSafe(fn, ms = 5000, onError = () => {}) {
  let t;
  try { return (await Promise.race([Promise.resolve().then(fn), new Promise((r) => { t = setTimeout(() => r('timeout'), ms); })])) === true; }
  catch (e) { try { onError(e); } catch (_) {} return false; }
  finally { clearTimeout(t); }
}

// ---------- F2/F3 (security review 01.12): bonus config parsing that can never crash the worker or overpay ----------
// Only the NEW variables are parsed here; REBATE_BPS keeps its original parsing in core.mjs (just capped at 10000).
export const SITE_BPS_MAX = 7500n;
// REBATE_BPS_SITE is clamped to [REBATE_BPS, 7500] (a typo like 75000 can't overpay; a site trade never gets less).
export function clampSiteBps(v, baseBps) {
  const hi = baseBps > SITE_BPS_MAX ? baseBps : SITE_BPS_MAX;
  return v < baseBps ? baseBps : v > hi ? hi : v;
}
export function parseBonusConfig(env, baseBps) {
  const warnings = [], get = (k) => (env[k] === undefined || env[k] === '' ? null : String(env[k]).trim());
  let siteBps = 5000n, days = 2, floor = 20_000_000n; // defaults: 5000 bps · 2 days · 0.2 ANTc (8 dp)
  try { const v = get('REBATE_BPS_SITE'); if (v !== null) { if (!/^\d{1,6}$/.test(v)) throw new Error(); siteBps = BigInt(v); } }
  catch (e) { warnings.push(`REBATE_BPS_SITE="${env.REBATE_BPS_SITE}" is not a whole number → 5000`); siteBps = 5000n; }
  const clamped = clampSiteBps(siteBps, baseBps);
  if (clamped !== siteBps && get('REBATE_BPS_SITE') !== null) warnings.push(`REBATE_BPS_SITE ${siteBps} clamped to ${clamped} (allowed ${baseBps}…${SITE_BPS_MAX})`);
  siteBps = clamped;
  try { const v = get('SITE_BONUS_MIN_RESERVE_DAYS'); if (v !== null) { const n = Number(v); if (!/^\d+(\.\d+)?$/.test(v) || !(n > 0 && n <= 60)) throw new Error(); days = n; } }
  catch (e) { warnings.push(`SITE_BONUS_MIN_RESERVE_DAYS="${env.SITE_BONUS_MIN_RESERVE_DAYS}" invalid → 2`); days = 2; }
  try { const v = get('SITE_BONUS_MIN_RESERVE_ANTC'); if (v !== null) { const m = /^(\d+)(?:\.(\d{1,8}))?$/.exec(v); if (!m) throw new Error();
    floor = BigInt(m[1]) * 100_000_000n + BigInt((m[2] || '').padEnd(8, '0') || '0'); } }
  catch (e) { warnings.push(`SITE_BONUS_MIN_RESERVE_ANTC="${env.SITE_BONUS_MIN_RESERVE_ANTC}" invalid → 0.2`); floor = 20_000_000n; }
  return { siteBps, days, floor, warnings };
}

// ---------- F1 (security review 01.12): per-pass reserve budget ----------
// The guard gives the reserve at the start of a pass. Every credit in the pass is owed from the same balance, so the
// budget is decremented by each ok trade's normal rebate, and a site trade gets the bonus only if the reserve stays
// ≥ threshold after its EXTRA (rebate@site − rebate@normal); otherwise it keeps the normal rate (flips mid-batch).
// budget: { reserveLeft, threshold, granted, refused } (mutated) or null (guard off/unknown → no bonus at all).
export function applySiteBonus(t, budget, { baseBps, siteBps }) {
  if (!budget || t.status !== 'ok') return t;
  const base = rebateOf(t.feeOurs, baseBps);
  budget.reserveLeft -= base;
  if (!t.site || siteBps <= baseBps) return t;
  const bonus = rebateOf(t.feeOurs, siteBps), extra = bonus - base;
  if (budget.reserveLeft - extra < budget.threshold) { budget.refused++; return t; }
  budget.reserveLeft -= extra; budget.granted += extra;
  return { ...t, rebate: bonus.toString(), bps: Number(siteBps) };
}

// like failSafe, but returns the value (or `fallback` on error/timeout). Never throws.
export async function failSafeValue(fn, ms = 5000, onError = () => {}, fallback = null) {
  let t;
  try { const r = await Promise.race([Promise.resolve().then(fn), new Promise((res) => { t = setTimeout(() => res(fallback), ms); })]); return r === undefined ? fallback : r; }
  catch (e) { try { onError(e); } catch (_) {} return fallback; }
  finally { clearTimeout(t); }
}

// ---------- F4/F6 (security review 01.12): guard cache + single flight ----------
// guard({ fresh }) → Promise<result|null>. One evaluation at a time (callers share the in-flight promise → no duplicate
// alerts); a failure (or an evaluation still running) is cached `failMs` so a bad RPC costs one wait, not one per tick;
// a good result is reused for `okMs` unless fresh=true. evaluate() resolves { ok: true, ... } or throws.
// An evaluation still running after staleMs (the callers' timeout) is not waited for again: callers get null at once.
export function makeGuardCache({ evaluate, okMs = 60e3, failMs = 30e3, staleMs = 5000, now = () => Date.now(), onError = () => {} }) {
  let cache = null, inflight = null, inflightAt = 0;
  return function guard({ fresh = false } = {}) {
    if (inflight) return now() - inflightAt >= staleMs ? Promise.resolve(null) : inflight;
    const age = cache ? now() - cache.at : Infinity;
    if (cache && !cache.ok && age < failMs) return Promise.resolve(null);
    if (cache && cache.ok && !fresh && age < okMs) return Promise.resolve(cache);
    cache = { at: now(), ok: false }; inflightAt = now();
    inflight = Promise.resolve().then(evaluate)
      .then((r) => { if (r && r.ok) { cache = { ...r, at: now() }; return cache; } cache = { at: now(), ok: false }; return null; },
        (e) => { cache = { at: now(), ok: false }; try { onError(e); } catch (_) {} return null; })
      .finally(() => { inflight = null; });
    return inflight;
  };
}
