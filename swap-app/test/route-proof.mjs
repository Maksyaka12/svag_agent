// Read-only route proof (no keys, nothing signed): quote Kyber + LI.FI in parallel, build + S1-verify each, then
// eth_simulateV1 the EXACT calldata the site would send (incl. bc_ofkgcsgc suffix) from a funded public account.
//   node test/route-proof.mjs [from=0x53C6…1d73] [amountWei=100000000000000]
import { createPublicClient, http, concatHex } from 'viem';
import { base } from 'viem/chains';
import { quoteAll, buildTx, autoSlippageBps } from '../src/routes.js';
import { SITE_SUFFIX } from '../src/wallet.js';
const FROM = process.argv[2] || '0x53C689F7c1cf61b1CC2BF7124b997c0F7D3c1d73';
const AMT = BigInt(process.argv[3] || '100000000000000');
const ETH = { sym: 'ETH', addr: '0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE', dec: 18, native: true };
const SVAG = { sym: 'SVAG', addr: '0xb200000000000000000000c6BFaaf26aAd50f901', dec: 18 };
const pub = createPublicClient({ chain: base, transport: http('https://base-rpc.publicnode.com') });
const qs = await quoteAll(ETH, SVAG, AMT, 250, FROM);
const bps = autoSlippageBps(qs[0].impact);
console.log('quotes (best first):', qs.map((q) => `${q.src} out=${q.out}`).join(' | '), '· auto slippage', bps, 'bps');
for (const q of qs) {
  try {
    const tx = await buildTx(q, ETH, SVAG, AMT, bps, FROM);
    const r = await pub.simulateCalls({ account: FROM, calls: [{ to: tx.to, data: concatHex([tx.data, SITE_SUFFIX]), value: tx.value }] });
    const x = r.results[0];
    console.log(`${tx.src}: to=${tx.to} S1=ok sim=${x.status}${x.status !== 'success' ? ' ' + (x.error?.shortMessage || '') : ''} gas=${x.gasUsed} out=${tx.out}`);
  } catch (e) { console.log(`${q.src}: FAILED ${e.message}`); }
}
