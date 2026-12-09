// Delay test: build → eth_call at +0, +15 s, +30 s (wallet-prompt time). Tallies failures per DEX in the route.
import { createPublicClient, http, parseEther } from 'viem';
import { base } from 'viem/chains';
const c = createPublicClient({ chain: base, transport: http(process.env.BASE_RPC || 'https://base-rpc.publicnode.com') });
const K = 'https://aggregator-api.kyberswap.com/base/api/v1', H = { 'x-client-id': 'svagbot' };
const ETH = '0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE', SVAG = '0xb200000000000000000000c6BFaaf26aAd50f901', ME = '0x7777777777777777777777777777777777777777';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const excl = process.env.EXCL ? '&excludedSources=' + process.env.EXCL : '';
async function build(amt) {
  const r = await (await fetch(`${K}/routes?tokenIn=${ETH}&tokenOut=${SVAG}&amountIn=${amt}${excl}`, { headers: H })).json();
  const b = await (await fetch(`${K}/route/build`, { method: 'POST', headers: { ...H, 'content-type': 'application/json' },
    body: JSON.stringify({ routeSummary: r.data.routeSummary, sender: ME, recipient: ME, slippageTolerance: 100, deadline: Math.floor(Date.now() / 1000) + 1200, source: 'svagbot' }) })).json();
  return { d: b.data, dex: [...new Set(r.data.routeSummary.route.flat().map((s) => s.exchange))] };
}
const sim = async (d, v) => { try { await c.call({ account: ME, to: d.routerAddress, data: d.data, value: v, stateOverride: [{ address: ME, balance: parseEther('100') }] }); return 1; } catch (e) { return 0; } };
const sizes = ['0.001', '0.003', '0.01', '0.03', '0.1', '0.3'];
const tally = {};
const jobs = sizes.map(async (e, i) => {
  await sleep(i * 1200); const v = parseEther(e); const { d, dex } = await build(v);
  const r0 = await sim(d, v); await sleep(15000); const r15 = await sim(d, v); await sleep(15000); const r30 = await sim(d, v);
  for (const x of dex) { tally[x] ??= { n: 0, fail30: 0 }; tally[x].n++; if (!r30) tally[x].fail30++; }
  console.log(`ETH ${e}: +0 ${r0 ? 'ok' : 'FAIL'} · +15s ${r15 ? 'ok' : 'FAIL'} · +30s ${r30 ? 'ok' : 'FAIL'} · ${dex.join(', ')}`);
});
await Promise.all(jobs);
console.log(JSON.stringify(tally));
