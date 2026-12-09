// On-chain campaign metrics for $SVAG (read-only, public RPC). Usage: node metrics.mjs
const RPC = 'https://base-rpc.publicnode.com';
const PM = '0x498581fF718922c3f8e6A244956aF099B2652b2b';           // Uniswap v4 PoolManager on Base
const POOL = '0xfc93768ac628364eaec1494d560f4749b20576165c18bdde9c61f623abdef66b';
const SVAG = '0xb200000000000000000000c6BFaaf26aAd50f901';
const ANTC = '0xb20000000000000000000016e38FD364d271Ba28';
const START = 61652329n;                                              // launch block 24.11
const SWAP_T = '0x40e9cecb9f5f1f1c5b9c97dec2917b7ee92e57ba5563708daca94dd84ad7112f';
const XFER_T = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';
let id = 0;
async function rpc(method, params) {
  for (let i = 0; i < 6; i++) {
    try {
      const r = await fetch(RPC, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: ++id, method, params }) });
      const j = await r.json(); if (j.error) throw new Error(JSON.stringify(j.error)); return j.result;
    } catch (e) { if (i === 5) throw e; await new Promise((r) => setTimeout(r, 800 * (i + 1))); }
  }
}
async function batch(calls) {
  for (let i = 0; i < 6; i++) {
    try {
      const r = await fetch(RPC, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(calls.map((c, k) => ({ jsonrpc: '2.0', id: k, method: c[0], params: c[1] }))) });
      const j = await r.json(); if (!Array.isArray(j)) throw new Error('not array'); j.sort((a, b) => a.id - b.id);
      if (j.some((x) => x.error)) throw new Error('item error'); return j.map((x) => x.result);
    } catch (e) { if (i === 5) throw e; await new Promise((r) => setTimeout(r, 1000 * (i + 1))); }
  }
}
async function logs(filter, from, to, step = 40000n) {
  const out = [];
  for (let b = from; b <= to; b += step) {
    const e = b + step - 1n > to ? to : b + step - 1n;
    out.push(...await rpc('eth_getLogs', [{ ...filter, fromBlock: '0x' + b.toString(16), toBlock: '0x' + e.toString(16) }]));
  }
  return out;
}
const s128 = (h) => { let v = BigInt('0x' + h); if (v >= 1n << 255n) v -= 1n << 256n; return v; };
const head = BigInt(await rpc('eth_blockNumber', []));
const headTs = Number(BigInt((await rpc('eth_getBlockByNumber', ['0x' + head.toString(16), false])).timestamp));
const startTs = Number(BigInt((await rpc('eth_getBlockByNumber', ['0x' + START.toString(16), false])).timestamp));
const bps = Number(head - START) / (headTs - startTs);
const tsOf = (bn) => startTs + Number(BigInt(bn) - START) / bps;

const swaps = await logs({ address: PM, topics: [SWAP_T, POOL] }, START, head);
const antcIs0 = BigInt(ANTC) < BigInt(SVAG);
let volAntc = 0n; const txs = new Map();
for (const l of swaps) {
  const d = l.data.slice(2); const a0 = s128(d.slice(0, 64)), a1 = s128(d.slice(64, 128));
  const ant = antcIs0 ? a0 : a1; volAntc += ant < 0n ? -ant : ant;
  txs.set(l.transactionHash, l.blockNumber);
}
// tx senders (EOA or bundler) for DAU/WAU
const hashes = [...txs.keys()]; const from = new Map();
for (let i = 0; i < hashes.length; i += 40) {
  const res = await batch(hashes.slice(i, i + 40).map((h) => ['eth_getTransactionByHash', [h]]));
  res.forEach((t, k) => from.set(hashes[i + k], t.from.toLowerCase()));
}
// holders from SVAG transfers
const xf = await logs({ address: SVAG, topics: [XFER_T] }, START, head);
const bal = new Map();
for (const l of xf) {
  const f = '0x' + l.topics[1].slice(26), t = '0x' + l.topics[2].slice(26), v = BigInt(l.data);
  bal.set(f, (bal.get(f) || 0n) - v); bal.set(t, (bal.get(t) || 0n) + v);
}
const holders = [...bal.entries()].filter(([a, v]) => v > 0n && a !== '0x0000000000000000000000000000000000000000').length;
const day = (bn) => new Date(tsOf(bn) * 1000).toISOString().slice(0, 10);
const byDay = new Map(), users = new Set();
for (const [h, bn] of txs) { const u = from.get(h); users.add(u); const d = day(bn); if (!byDay.has(d)) byDay.set(d, new Set()); byDay.get(d).add(u); }
const days = [...byDay.keys()].sort();
const dau = days.map((d) => byDay.get(d).size);
const last7 = new Set(); const cutoff = headTs - 7 * 86400;
for (const [h, bn] of txs) if (tsOf(bn) >= cutoff) last7.add(from.get(h));
console.log(JSON.stringify({
  range: { fromBlock: Number(START), toBlock: Number(head), from: new Date(startTs * 1000).toISOString(), to: new Date(headTs * 1000).toISOString() },
  swapsEvents: swaps.length, tradeTxs: txs.size, uniqueTraders: users.size, volumeAntc: Number(volAntc) / 1e8,
  holders, avgTxPerTrader: +(txs.size / users.size).toFixed(2),
  dauAvg: +(dau.reduce((a, b) => a + b, 0) / dau.length).toFixed(1), dauMax: Math.max(...dau), wauLast7d: last7.size,
  perDay: Object.fromEntries(days.map((d) => [d, byDay.get(d).size])),
}, null, 1));
