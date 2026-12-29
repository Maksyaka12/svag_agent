// "Trade $SVAG, earn stocks": how much ANTc an address got, read ON-CHAIN only — ANTc Transfer logs from the payout
// wallet (no access to the worker's ledger). Per instance we keep an index of ALL payout transfers (a few hundred at
// most) and extend it incrementally, so a lookup is one small getLogs for the newest blocks.
import { parseAbiItem, formatUnits } from 'viem';
import { TOKENS, PAYOUT_WALLET, PAYOUT_START_BLOCK, ELIGIBILITY } from '../tokens.mjs';
import { address } from './trade.mjs';
import { rpc, LOG_CHUNK } from '../rpc.mjs';
import { ApiError } from '../errors.mjs';
import seed from '../payouts-seed.json' with { type: 'json' };

const TRANSFER = parseAbiItem('event Transfer(address indexed from, address indexed to, uint256 value)');
const SAFE = 12n;            // blocks below head treated as final (Base: 2 s blocks); the newest ones are re-read each time
const FRESH_MS = 15_000;
const CONC = 6;
// 25.12: payouts up to the last build come with the code (npm run seed), a cold start reads only the days after it.
// Before: 300+ RPC calls and ~18 s on every cold start, growing by ~11 calls a day.
const fromSeed = () => ({ to: BigInt(seed.to), logs: seed.logs.map(([w, v, block, tx, logIndex, at]) => ({ to: seed.wallets[w], value: BigInt(v), block: BigInt(block), tx, logIndex, at })) });
let idx = fromSeed(), tail = { at: 0, head: 0n, logs: [] }, inflight = null;

const view = (l) => ({ to: l.args.to, value: l.args.value, block: l.blockNumber, tx: l.transactionHash, logIndex: l.logIndex,
  at: l.blockTimestamp != null ? Number(l.blockTimestamp) : null });

async function getRange(client, from, to) {
  const ranges = [];
  for (let a = from; a <= to; a += LOG_CHUNK) ranges.push([a, a + LOG_CHUNK - 1n > to ? to : a + LOG_CHUNK - 1n]);
  const out = [];
  for (let i = 0; i < ranges.length; i += CONC) {
    const part = await Promise.all(ranges.slice(i, i + CONC).map(([a, b]) => client.getLogs({ address: TOKENS.ANTc.addr, event: TRANSFER, args: { from: PAYOUT_WALLET }, fromBlock: a, toBlock: b })));
    out.push(...part.flat().map(view));
  }
  return out;
}

async function refresh(client, now) {
  const head = await client.getBlockNumber();
  const safe = head - SAFE;
  if (safe > idx.to) { const add = await getRange(client, idx.to + 1n, safe); idx = { to: safe, logs: [...idx.logs, ...add] }; }
  const t = head > idx.to ? await getRange(client, idx.to + 1n, head) : [];
  tail = { at: now, head, logs: t };
}

export async function payouts({ client = rpc(), now = Date.now() } = {}) {
  if (now - tail.at > FRESH_MS) {
    inflight ||= refresh(client, now).finally(() => { inflight = null; });
    try { await inflight; } catch (e) { if (!tail.at) throw new ApiError(502, 'upstream', 'Base RPC unavailable, try again shortly'); }
  }
  return { head: tail.head, logs: [...idx.logs, ...tail.logs] };
}

export async function earned(args, opts = {}) {
  const who = address(args.address, 'address');
  const { head, logs } = await payouts(opts);
  const mine = logs.filter((l) => l.to.toLowerCase() === who.toLowerCase()).sort((a, b) => (b.block > a.block ? 1 : b.block < a.block ? -1 : b.logIndex - a.logIndex));
  const total = mine.reduce((s, l) => s + l.value, 0n);
  const limit = Math.min(200, Math.max(1, Number(args.limit) || 50));
  const iso = (s) => (s ? new Date(s * 1000).toISOString() : null);
  return { address: who, token: { symbol: 'ANTc', name: 'Anthropic, PBC (tokenized stock)', address: TOKENS.ANTc.addr, decimals: 8 },
    totalAntc: formatUnits(total, 8), totalWei: total.toString(), payouts: mine.length,
    firstAt: iso(mine.at(-1)?.at), lastAt: iso(mine[0]?.at),
    items: mine.slice(0, limit).map((l) => ({ amountAntc: formatUnits(l.value, 8), tx: l.tx, block: Number(l.block), at: iso(l.at), basescan: `https://basescan.org/tx/${l.tx}` })),
    source: { payoutWallet: PAYOUT_WALLET, method: 'ANTc Transfer logs from the payout wallet', fromBlock: Number(PAYOUT_START_BLOCK), toBlock: Number(head) },
    eligibility: ELIGIBILITY };
}
export const _index = () => idx, _useSeed = () => { idx = fromSeed(); tail = { at: 0, head: 0n, logs: [] }; inflight = null; };
export const _resetEarnIndex = () => { idx = { to: PAYOUT_START_BLOCK - 1n, logs: [] }; tail = { at: 0, head: 0n, logs: [] }; inflight = null; };
