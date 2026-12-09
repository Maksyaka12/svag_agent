// Pure payout planner: pending balances + caps → list of payouts. No I/O (unit-tested).
// Over-cap amounts are not lost: they stay pending and go out on a later pass/day.
export function planPayouts({ pending, paidToday, globalPaidToday, payoutsLastHour, min, caps, blocked, denied }) {
  const out = [], skipped = [];
  let globalRoom = caps.globalDay - globalPaidToday;
  let hourRoom = caps.perHour - payoutsLastHour;
  const rows = [...pending.entries()].filter(([, v]) => v > 0n).sort((a, b) => (b[1] > a[1] ? 1 : b[1] < a[1] ? -1 : 0));
  for (const [addr, amt0] of rows) {
    if (amt0 < min) continue;                                       // below $0.01: keeps accruing
    if (denied.has(addr)) { skipped.push({ addr, amount: amt0, why: 'sanctions-denylist' }); continue; }
    if (blocked.has(addr)) { skipped.push({ addr, amount: amt0, why: 'blocked' }); continue; }
    let amt = amt0;
    const walletRoom = caps.perWalletDay - (paidToday.get(addr) || 0n);
    if (walletRoom < min) { skipped.push({ addr, amount: amt0, why: 'wallet-day-cap' }); continue; }
    if (amt > walletRoom) amt = walletRoom;
    if (amt > caps.perPayout) amt = caps.perPayout;
    if (amt > globalRoom) amt = globalRoom;
    if (amt < min) { skipped.push({ addr, amount: amt0, why: 'global-day-cap' }); continue; }
    if (hourRoom <= 0) { skipped.push({ addr, amount: amt0, why: 'hourly-limit' }); continue; }
    globalRoom -= amt; hourRoom -= 1;
    out.push({ to: addr, amount: amt });
  }
  // invariant check (P2: any breach halts the worker)
  const total = out.reduce((s, p) => s + p.amount, 0n);
  const breach = out.some((p) => p.amount > caps.perPayout || p.amount <= 0n) || total + globalPaidToday > caps.globalDay;
  return { payouts: out, skipped, breach };
}
