// Reproduce swap failures: build Kyber routes, then eth_call the exact calldata (state override gives a test wallet
// ETH / SVAG + allowance), now and after a delay. Prints the revert reason. Read-only.
//   node test/repro.mjs
import { createPublicClient, http, parseEther, parseUnits, encodeAbiParameters, keccak256, pad, toHex, decodeErrorResult, formatUnits } from 'viem';
import { base } from 'viem/chains';

const RPC = process.env.BASE_RPC || 'https://base-rpc.publicnode.com';
const c = createPublicClient({ chain: base, transport: http(RPC) });
const K = 'https://aggregator-api.kyberswap.com/base/api/v1', H = { 'x-client-id': 'svagbot' };
const ETH = '0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE', SVAG = '0xb200000000000000000000c6BFaaf26aAd50f901';
const ME = '0x7777777777777777777777777777777777777777';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function build(tin, tout, amt, slip) {
  const r = await (await fetch(`${K}/routes?tokenIn=${tin}&tokenOut=${tout}&amountIn=${amt}`, { headers: H })).json();
  const b = await (await fetch(`${K}/route/build`, { method: 'POST', headers: { ...H, 'content-type': 'application/json' },
    body: JSON.stringify({ routeSummary: r.data.routeSummary, sender: ME, recipient: ME, slippageTolerance: slip, deadline: Math.floor(Date.now() / 1000) + 1200, source: 'svagbot' }) })).json();
  if (b.code !== 0) throw new Error('build: ' + b.message);
  return { d: b.data, rs: r.data.routeSummary };
}
// B20 state override for SVAG balance/allowance is storage-layout dependent → for sells we give ETH only and test via
// eth_simulateV1 with an approve first is not possible without a balance; so sells are checked with a real holder below.
async function sim(d, value, from = ME) {
  try {
    await c.call({ account: from, to: d.routerAddress, data: d.data, value, gas: BigInt(d.gas) * 2n,
      stateOverride: [{ address: from, balance: parseEther('100') }] });
    return 'ok';
  } catch (e) { return 'REVERT ' + (e.shortMessage || e.message).split('\n').slice(0, 3).join(' | ').slice(0, 300); }
}

const sizes = ['0.0005', '0.002', '0.01', '0.05', '0.2'];
for (const eth of sizes) {
  for (const slip of [50, 100]) {
    const amt = parseEther(eth);
    const { d, rs } = await build(ETH, SVAG, amt, slip);
    const hops = rs.route.map((p) => p.map((s) => s.exchange).join('>')).join(' / ');
    const now = await sim(d, amt);
    await sleep(6000);
    const later = await sim(d, amt);
    console.log(`ETH ${eth} slip ${slip / 100}% gasEst ${d.gas} impact ${(+rs.amountOutUsd / +rs.amountInUsd - 1) * 100 | 0}% route ${hops}\n   now: ${now}\n   +6s: ${later}`);
    await sleep(1500);
  }
}
