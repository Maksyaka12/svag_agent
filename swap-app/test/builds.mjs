// 10 end-to-end simulated swaps through the SAME code the site uses (routes.js: quoteAll → buildTx with S1 verification),
// then eth_simulateV1 of the exact tx (+ exact approve when needed, + site Builder Code suffix) from a wallet.
// 5 × ETH→SVAG (test wallet with an ETH state override) and 5 × SVAG→ETH (from a public SVAG holder, read-only).
//   node test/builds.mjs        (read-only: nothing is signed or sent)
import { createPublicClient, http, parseEther, encodeFunctionData, erc20Abi, concatHex, formatUnits } from 'viem';
import { base } from 'viem/chains';
import { Attribution } from 'ox/erc8021';
import { quoteAll, buildTx, autoSlippageBps } from '../src/routes.js';

const c = createPublicClient({ chain: base, transport: http(process.env.BASE_RPC || 'https://base-rpc.publicnode.com') });
const SUFFIX = Attribution.toDataSuffix({ codes: ['bc_ofkgcsgc'] });
const T = { ETH: { sym: 'ETH', addr: '0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE', dec: 18, native: true },
  SVAG: { sym: 'SVAG', addr: '0xb200000000000000000000c6BFaaf26aAd50f901', dec: 18 } };
const BUYER = '0x7777777777777777777777777777777777777777';
const SELLER = process.env.SELLER || '0x177A49B83a8c62FB11A7b03E36D57ecE73702d64'; // public EOA holding SVAG (simulation only)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function one(tin, tout, amt, account) {
  const qs = await quoteAll(tin, tout, amt, 250, account);
  const bps = autoSlippageBps(qs[0].impact);
  const rows = [];
  for (const q of qs) {
    try {
      const tx = await buildTx(q, tin, tout, amt, bps, account);
      const calls = [];
      if (!tin.native) calls.push({ to: tin.addr, data: encodeFunctionData({ abi: erc20Abi, functionName: 'approve', args: [tx.to, amt] }) });
      calls.push({ to: tx.to, data: concatHex([tx.data, SUFFIX]), value: tx.value });
      const r = await c.simulateCalls({ account, calls, stateOverrides: tin.native ? [{ address: account, balance: parseEther('50') }] : undefined });
      const last = r.results[r.results.length - 1];
      rows.push({ src: q.src, ok: r.results.every((x) => x.status === 'success'), out: tx.out, gas: last.gasUsed,
        err: r.results.find((x) => x.status !== 'success')?.error?.shortMessage });
    } catch (e) { rows.push({ src: q.src, ok: false, err: e.message.slice(0, 90) }); }
  }
  const best = rows.filter((r) => r.ok).sort((a, b) => (b.out > a.out ? 1 : -1))[0];
  return { bps, rows, best };
}

const cases = [
  ...['0.0005', '0.002', '0.01', '0.05', '0.2'].map((e) => [T.ETH, T.SVAG, parseEther(e), BUYER, e + ' ETH → SVAG']),
  ...['5000', '50000', '250000', '1000000', '3000000'].map((n) => [T.SVAG, T.ETH, parseEther(n), SELLER, n + ' SVAG → ETH']),
];
let pass = 0;
for (const [tin, tout, amt, acct, name] of cases) {
  try {
    const { bps, rows, best } = await one(tin, tout, amt, acct);
    if (best) pass++;
    console.log(`${best ? 'PASS' : 'FAIL'}  ${name.padEnd(20)} slip ${(bps / 100).toFixed(1)}% → best ${best ? best.src + ' ' + Number(formatUnits(best.out, tout.dec)).toPrecision(6) + ' ' + tout.sym + ' gas ' + best.gas : '-'}  | ` +
      rows.map((r) => `${r.src}:${r.ok ? 'ok' : 'x ' + (r.err || '')}`).join(' · '));
  } catch (e) { console.log(`FAIL  ${name}: ${e.message}`); }
  await sleep(1500);
}
console.log(`\n${pass}/${cases.length} passed`);
process.exit(pass === cases.length ? 0 : 1);
