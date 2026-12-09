// Exact trader count: for ERC-4337 bundles, the trader is the UserOperation sender (from UserOperationEvent),
// matched to an address that actually moved SVAG/ANTc in that tx. Read-only, public RPC.
const RPC = 'https://base-rpc.publicnode.com';
const PM = '0x498581fF718922c3f8e6A244956aF099B2652b2b';
const POOL = '0xfc93768ac628364eaec1494d560f4749b20576165c18bdde9c61f623abdef66b';
const SVAG = '0xb200000000000000000000c6BFaaf26aAd50f901'.toLowerCase();
const ANTC = '0xb20000000000000000000016e38FD364d271Ba28'.toLowerCase();
const START = 61652329n;
const SWAP_T = '0x40e9cecb9f5f1f1c5b9c97dec2917b7ee92e57ba5563708daca94dd84ad7112f';
const XFER_T = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';
const UOE_T = '0x49628fd1471006c1482da88028e9ce4dbb080b815c9b0344d39e5a8e6ec1419f';
const EPS = new Set(['0x5ff137d4b0fdcd49dca30c7cf57e578a026d2789', '0x0000000071727de22e5e9d8baf0edac6f37da032',
  '0x4337084d9e255ff0702461cf8895ce9e3b5ff108', '0x433709009b8330fda32311df1c2afa402ed8d009']);
let id = 0;
async function post(body) {
  for (let i = 0; i < 7; i++) {
    try { const r = await fetch(RPC, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }); return await r.json(); }
    catch (e) { if (i === 6) throw e; await new Promise((r) => setTimeout(r, 1000 * (i + 1))); }
  }
}
async function rpc(method, params) { for (let i = 0; i < 6; i++) { const j = await post({ jsonrpc: '2.0', id: ++id, method, params }); if (!j.error) return j.result; await new Promise((r) => setTimeout(r, 1000 * (i + 1))); } throw new Error(method); }
async function batch(calls) {
  for (let i = 0; i < 7; i++) {
    const j = await post(calls.map((c, k) => ({ jsonrpc: '2.0', id: k, method: c[0], params: c[1] })));
    if (Array.isArray(j) && !j.some((x) => x.error || x.result == null)) { j.sort((a, b) => a.id - b.id); return j.map((x) => x.result); }
    await new Promise((r) => setTimeout(r, 1500 * (i + 1)));
  }
  throw new Error('batch failed');
}
async function logs(filter, from, to, step = 40000n) {
  const out = [];
  for (let b = from; b <= to; b += step) { const e = b + step - 1n > to ? to : b + step - 1n;
    out.push(...await rpc('eth_getLogs', [{ ...filter, fromBlock: '0x' + b.toString(16), toBlock: '0x' + e.toString(16) }])); }
  return out;
}
const head = BigInt(await rpc('eth_blockNumber', []));
const headTs = Number(BigInt((await rpc('eth_getBlockByNumber', ['0x' + head.toString(16), false])).timestamp));
const startTs = Number(BigInt((await rpc('eth_getBlockByNumber', ['0x' + START.toString(16), false])).timestamp));
const bps = Number(head - START) / (headTs - startTs); const tsOf = (bn) => startTs + Number(BigInt(bn) - START) / bps;
const swaps = await logs({ address: PM, topics: [SWAP_T, POOL] }, START, head);
const hashes = [...new Set(swaps.map((l) => l.transactionHash))];
const txs = new Map();
for (let i = 0; i < hashes.length; i += 40) {
  const res = await batch(hashes.slice(i, i + 40).map((h) => ['eth_getTransactionByHash', [h]]));
  res.forEach((t) => txs.set(t.hash, { from: t.from.toLowerCase(), to: (t.to || '').toLowerCase() }));
}
const aa = hashes.filter((h) => EPS.has(txs.get(h).to));
const trader = new Map(); let aaResolved = 0, aaMulti = 0;
for (const h of hashes) if (!EPS.has(txs.get(h).to)) trader.set(h, txs.get(h).from);
for (let i = 0; i < aa.length; i += 25) {
  const recs = await batch(aa.slice(i, i + 25).map((h) => ['eth_getTransactionReceipt', [h]]));
  for (const rc of recs) {
    const senders = rc.logs.filter((l) => l.topics[0] === UOE_T).map((l) => '0x' + l.topics[2].slice(26));
    const moved = new Set();
    for (const l of rc.logs) if (l.topics[0] === XFER_T && (l.address.toLowerCase() === SVAG || l.address.toLowerCase() === ANTC) && l.topics.length === 3) {
      moved.add('0x' + l.topics[1].slice(26)); moved.add('0x' + l.topics[2].slice(26)); }
    const hit = senders.filter((s) => moved.has(s));
    if (senders.length > 1) aaMulti++;
    const t = hit[0] || senders[0] || txs.get(rc.transactionHash).from;
    if (hit.length || senders.length) aaResolved++;
    trader.set(rc.transactionHash, t);
  }
}
const naive = new Set(hashes.map((h) => txs.get(h).from));
const exact = new Set(trader.values());
const aaUsers = new Set(aa.map((h) => trader.get(h)));
const bundlers = new Set(aa.map((h) => txs.get(h).from));
// top senders (spot bots / relayers)
const cnt = new Map(); for (const t of trader.values()) cnt.set(t, (cnt.get(t) || 0) + 1);
const top = [...cnt.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8);
const blk = new Map(swaps.map((l) => [l.transactionHash, l.blockNumber]));
const byDay = new Map(), wk = new Set();
for (const [h, t] of trader) { const ts = tsOf(blk.get(h)); const d = new Date(ts * 1000).toISOString().slice(0, 10);
  if (!byDay.has(d)) byDay.set(d, new Set()); byDay.get(d).add(t); if (ts >= headTs - 7 * 86400) wk.add(t); }
const dau = [...byDay.values()].map((x) => x.size);
console.log(JSON.stringify({ dauAvg: +(dau.reduce((a, b) => a + b, 0) / dau.length).toFixed(1), dauMax: Math.max(...dau), wauLast7d: wk.size, to: new Date(headTs * 1000).toISOString() }));
console.log(JSON.stringify({ trades: hashes.length, tradesViaSmartWallets: aa.length, aaResolved, bundlesWithSeveralUserOps: aaMulti,
  bundlerAddresses: bundlers.size, smartWalletTraders: aaUsers.size,
  tradersNaive: naive.size, tradersExact: exact.size, avgTradesPerTrader: +(hashes.length / exact.size).toFixed(2),
  top: top.map(([a, n]) => a.slice(0, 6) + '…' + a.slice(-4) + ' ' + n) }, null, 1));
