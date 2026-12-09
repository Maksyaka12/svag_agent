// Why SVAG Transfer count != trade count: group SVAG Transfer logs by tx, split into trade txs vs others.
const RPC = 'https://base-rpc.publicnode.com';
const PM = '0x498581fF718922c3f8e6A244956aF099B2652b2b';
const POOL = '0xfc93768ac628364eaec1494d560f4749b20576165c18bdde9c61f623abdef66b';
const SVAG = '0xb200000000000000000000c6BFaaf26aAd50f901';
const START = 61652329n;
const SWAP_T = '0x40e9cecb9f5f1f1c5b9c97dec2917b7ee92e57ba5563708daca94dd84ad7112f';
const XFER_T = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';
let id = 0;
async function rpc(method, params) {
  for (let i = 0; i < 6; i++) {
    try { const r = await fetch(RPC, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: ++id, method, params }) });
      const j = await r.json(); if (j.error) throw new Error(JSON.stringify(j.error)); return j.result; }
    catch (e) { if (i === 5) throw e; await new Promise((r) => setTimeout(r, 800 * (i + 1))); }
  }
}
async function logs(filter, from, to, step = 40000n) {
  const out = [];
  for (let b = from; b <= to; b += step) { const e = b + step - 1n > to ? to : b + step - 1n;
    out.push(...await rpc('eth_getLogs', [{ ...filter, fromBlock: '0x' + b.toString(16), toBlock: '0x' + e.toString(16) }])); }
  return out;
}
const head = BigInt(await rpc('eth_blockNumber', []));
const swaps = await logs({ address: PM, topics: [SWAP_T, POOL] }, START, head);
const tradeTx = new Set(swaps.map((l) => l.transactionHash));
const xf = await logs({ address: SVAG, topics: [XFER_T] }, START, head);
const per = new Map(); let zeroVal = 0, inTrade = 0, outTrade = 0;
for (const l of xf) {
  per.set(l.transactionHash, (per.get(l.transactionHash) || 0) + 1);
  if (BigInt(l.data) === 0n) zeroVal++;
  if (tradeTx.has(l.transactionHash)) inTrade++; else outTrade++;
}
const dist = {}; for (const h of tradeTx) { const n = per.get(h) || 0; dist[n] = (dist[n] || 0) + 1; }
const nonTradeTxs = [...per.keys()].filter((h) => !tradeTx.has(h)).length;
console.log(JSON.stringify({ svagTransfers: xf.length, zeroValueTransfers: zeroVal, tradeTxs: tradeTx.size,
  transfersInsideTrades: inTrade, transfersOutsideTrades: outTrade, nonTradeTxsWithTransfers: nonTradeTxs,
  transfersPerTradeTx: dist, avgPerTrade: +(inTrade / tradeTx.size).toFixed(2) }, null, 1));
