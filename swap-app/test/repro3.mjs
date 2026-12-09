// Two swaps from the same wallet in consecutive simulated blocks (eth_simulateV1): does the 2nd one revert?
import { createPublicClient, http, parseEther, toHex } from 'viem';
import { base } from 'viem/chains';
const c = createPublicClient({ chain: base, transport: http(process.env.BASE_RPC || 'https://base-rpc.publicnode.com') });
const K = 'https://aggregator-api.kyberswap.com/base/api/v1', H = { 'x-client-id': 'svagbot' };
const ETH = '0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE', SVAG = '0xb200000000000000000000c6BFaaf26aAd50f901';
const ME = process.env.ME || '0x7777777777777777777777777777777777777777';
async function build(amt) {
  const r = await (await fetch(`${K}/routes?tokenIn=${ETH}&tokenOut=${SVAG}&amountIn=${amt}`, { headers: H })).json();
  const b = await (await fetch(`${K}/route/build`, { method: 'POST', headers: { ...H, 'content-type': 'application/json' },
    body: JSON.stringify({ routeSummary: r.data.routeSummary, sender: ME, recipient: ME, slippageTolerance: 300, deadline: Math.floor(Date.now() / 1000) + 1200, source: 'svagbot' }) })).json();
  return b.data;
}
const v = parseEther(process.env.AMT || '0.002');
const a = await build(v), b = await build(v);
const now = await c.getBlock();
for (const gap of [1, 12, 120]) {
  const res = await c.simulateBlocks({ blocks: [
    { stateOverrides: [{ address: ME, balance: parseEther('100') }], calls: [{ account: ME, to: a.routerAddress, data: a.data, value: v }] },
    { blockOverrides: { time: now.timestamp + BigInt(gap) }, calls: [{ account: ME, to: b.routerAddress, data: b.data, value: v }] },
  ] });
  const s = res.map((blk) => blk.calls.map((x) => x.status + (x.error ? ' (' + (x.error.shortMessage || x.error.message).split('\n')[0].slice(0, 120) + ')' : '') + ' gas ' + x.gasUsed));
  console.log(`gap ${gap}s → 1st: ${s[0]} · 2nd: ${s[1]}`);
}
