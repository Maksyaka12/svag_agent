// Stocks leaderboard + live payout feed for svagbot.com (#swap) and agents. ON-CHAIN only: the same index of ANTc
// Transfer logs from the payout wallet that /earned uses (earn.mjs), so the numbers match basescan exactly.
import { formatUnits } from 'viem';
import { TOKENS, PAYOUT_WALLET, PAYOUT_START_BLOCK, ELIGIBILITY } from '../tokens.mjs';
import { payouts } from './earn.mjs';

const iso = (s) => (s ? new Date(s * 1000).toISOString() : null);
const newestFirst = (a, b) => (b.block > a.block ? 1 : b.block < a.block ? -1 : b.logIndex - a.logIndex);

export async function board(args = {}, opts = {}) {
  const { head, logs } = await payouts(opts);
  const top = opts.all ? Infinity : Math.min(500, Math.max(1, Number(args.top) || 25)), from = Number(args.offset) || 0, rf = Number(args.recentOffset) || 0;
  const recent = Math.min(100, Math.max(1, Number(args.recent) || 25));
  const by = new Map();
  let total = 0n;
  for (const l of logs) {
    total += l.value;
    const k = l.to.toLowerCase(), w = by.get(k) || { address: l.to, wei: 0n, payouts: 0, last: null };
    w.wei += l.value; w.payouts += 1;
    if (!w.last || newestFirst(l, w.last) < 0) w.last = l;
    by.set(k, w);
  }
  const ranked = [...by.values()].sort((a, b) => (b.wei > a.wei ? 1 : b.wei < a.wei ? -1 : 0));
  return {
    token: { symbol: 'ANTc', name: 'Anthropic, PBC (tokenized stock)', address: TOKENS.ANTc.addr, decimals: 8 },
    totals: { antc: formatUnits(total, 8), payouts: logs.length, wallets: by.size },
    leaderboard: ranked.slice(from, from + top).map((w, i) => ({ rank: from + i + 1, address: w.address, totalAntc: formatUnits(w.wei, 8),
      payouts: w.payouts, lastAt: iso(w.last?.at) })),
    recent: [...logs].sort(newestFirst).slice(rf, rf + recent).map((l) => ({ address: l.to, amountAntc: formatUnits(l.value, 8),
      tx: l.tx, block: Number(l.block), at: iso(l.at), basescan: `https://basescan.org/tx/${l.tx}` })),
    ...(from + top < ranked.length ? { nextOffset: from + top } : {}), ...(rf + recent < logs.length ? { nextRecentOffset: rf + recent } : {}),
    source: { payoutWallet: PAYOUT_WALLET, method: 'ANTc Transfer logs from the payout wallet', fromBlock: Number(PAYOUT_START_BLOCK), toBlock: Number(head) },
    eligibility: ELIGIBILITY,
  };
}
