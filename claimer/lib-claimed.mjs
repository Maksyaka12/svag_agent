// How much of `token` a confirmed receipt delivered to `to`, read from the receipt's own ERC-20 Transfer logs.
// Used instead of "balance after − balance before": a load-balanced RPC can answer the balance read from a node that is
// a block behind the receipt, which made a successful claim look like "nothing arrived" (04.12.2026).
const TRANSFER = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';
const lc = (a) => (a || '').toLowerCase();
const topicAddr = (t) => '0x' + lc(t).slice(-40);

export function receivedInReceipt(rc, token, to) {
  let sum = 0n;
  for (const l of rc?.logs || []) {
    if (lc(l.address) !== lc(token) || lc(l.topics?.[0]) !== TRANSFER || l.topics.length < 3) continue;
    if (topicAddr(l.topics[2]) !== lc(to)) continue;
    sum += BigInt(l.data && l.data !== '0x' ? l.data : '0x0');
  }
  return sum;
}
