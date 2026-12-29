// Clanker V5 launches: the second launchpad next to o1. Same input as launch.mjs prepare(), same
// output { txs, predicted }, so core.mjs and send() treat both alike. No API key: the transaction goes to Clanker's factory
// from the person's own wallet. prepare() never sends; it simulates the exact bytes that will be signed.
import { concatHex, encodeFunctionData } from 'viem';
import { Attribution } from 'ox/erc8021';
import { Clanker, TAX_ADDRESSES, TaxRWAERC20LaunchpadFactory_abi } from 'clanker-sdk/v5';
import { MAX_SERVER_TX_WEI } from './limits.mjs';
import { taxShares, INTEGRATOR } from './launch.mjs';
import { ZERO, KNOWN } from './limits.mjs';
import { anyPairRoute } from './devbuy.mjs';

export const CLANKER_FACTORY = '0x572e88D3cD7f23E4241EB6ceDD96667271bF09A0';   // Base; pinned here on purpose, a package update must not move it
export const CLANKER_SUFFIX = Attribution.toDataSuffix({ codes: ['bc_ofkgcsgc', 'bc_zbb142kp'] });
const eq = (a, b) => String(a).toLowerCase() === String(b).toLowerCase();
export const clankerUrl = (token) => 'https://www.clanker.world/clanker/' + token;
/** pairs the SDK can buy into by itself; for all others devbuy.mjs finds the route (25.12) */
export const sdkBuyPair = (quote) => eq(quote, ZERO) || eq(quote, KNOWN.USDC.addr);
export const MAX_SPLIT = 7;   // Clanker V5: 1 to 7 fee recipients, written in the token

/** our spec → the SDK's token config. Shares there have 2 decimals: ours is rounded up, so it is never under 0.2% */
export function clankerToken(s, policy) {
  const sh = taxShares(s.taxPct ?? 1.5, { ...s, policy }), pct = (v) => Number(v) / 100, unit = 10000n;
  const integrator = pct((sh.integrator + unit - 1n) / unit), holders = pct(sh.holders / unit), burn = pct(sh.burn / unit);
  const socials = [['website', s.website], ['x', s.xLink], ['telegram', s.telegram]].filter(([, url]) => url).map(([platform, url]) => ({ platform, url }));
  return {
    name: s.name, symbol: s.symbol, image: s.imageUrl, chainId: 8453,
    metadata: { ...(s.description ? { description: s.description } : {}), socialMediaUrls: socials, auditUrls: [] },
    context: { interface: 'svagbot', ...(/^\d{5,25}$/.test(String(s.postId || '')) ? { platform: 'twitter', messageId: String(s.postId), ...(s.xId ? { id: String(s.xId) } : {}) } : {}) },
    ...(s.payer ? { tokenAdmin: s.creator } : {}),   // 24.12: our gas wallet sends it, the person is the creator
    metadataEditable: s.editable === true, antiSnipeEnabled: s.antiSnipe !== false,
    buyFee: Number(sh.tax) / 1e6, sellFee: Number(sh.sell) / 1e6,
    pool: { pairedToken: s.quote || ZERO },
    // 25.12: several recipients = Clanker's own reward slots, each is paid straight from the fee escrow. Everyone else is the
    // admin of their own slot, so the creator cannot take a promised share back later.
    rewards: { recipients: s.split?.length ? s.split.map((p) => ({ recipient: p.address, admin: p.address, bps: p.bps })) : [{ recipient: s.feeRecipient || s.creator, admin: s.creator, bps: 10000 }] },
    integrator: { address: INTEGRATOR, share: integrator },
    ...(burn > 0 ? { burn } : {}),
    ...(holders > 0 ? { dividends: { share: holders, minimumHolding: BigInt(Math.round(s.minHolding || 10000)) * 10n ** 18n } } : {}),
    ...(s.devBuyWei > 0n ? { devBuy: { ethAmount: weiToEth(s.devBuyWei) } } : {}),
  };
}
const weiToEth = (w) => `${w / 10n ** 18n}.${String(w % 10n ** 18n).padStart(18, '0')}`;

// 23.12: the SDK reads everything at one fixed block, and a public node that has not seen that block yet answers "block not
// found" (it broke the first live launch). prepare() signs and sends nothing, so it simply runs again, next time on the other node.
export async function withRetry(fn, clients, { tries = 6, waitMs = 1500, log = console.log } = {}) {
  for (let i = 0; ; i++) {
    try { return await fn(clients[i % clients.length]); }
    catch (e) { if (e.tell) throw e; log('[launcher] clanker prepare, try ' + (i + 1) + ': ' + String(e.details || e.shortMessage || e.message).slice(0, 160)); if (i + 1 >= tries) throw e; }
    await new Promise((ok) => setTimeout(ok, waitMs));
  }
}
export function makeClanker(...clients) {
  const api = clients.map(onNode);
  return { fee: () => withRetry((c) => c.fee(), api), prepare: (spec) => withRetry((c) => c.prepare(spec), api) };
}
function onNode(pub) {
  const read = (functionName) => pub.readContract({ address: CLANKER_FACTORY, abi: TaxRWAERC20LaunchpadFactory_abi, functionName });
  /** launch fee in wei (0 on 23.12; Clanker can change it, so it is read every time) */
  const fee = () => read('nativeLaunchFee');
  async function prepare(spec) {
    if (!eq(TAX_ADDRESSES[8453].factory, CLANKER_FACTORY)) throw new Error('clanker factory changed in the package: check before use');
    const f = (await read('taxPolicy')).protocolFeeConfiguration;
    const policy = { share: BigInt(f.protocolTaxShare), min: BigInt(f.minimumProtocolFeeRate), max: BigInt(f.maximumProtocolFeeRate) };
    const token = clankerToken(spec, policy), from = spec.payer || spec.creator;
    const t = await new Clanker({ publicClient: pub }).getDeployTransaction(token, { account: from, ...(spec.devBuyWei > 0n && !sdkBuyPair(spec.quote || ZERO) ? { buildBuyRoute: anyPairRoute(pub, { factory: CLANKER_FACTORY, note: (r) => console.log('[launcher] dev buy route', r.pool, 'hops', r.hops, 'of the market price', Number(r.got * 1000n / r.expected) / 10 + '%') }) } : {}) });
    if (spec.payer && !eq(t.args[0].creator, spec.creator)) throw new Error('the person is not the creator in the launch data');
    if (!eq(t.address, CLANKER_FACTORY)) throw new Error('unexpected target ' + t.address);
    if (t.value > MAX_SERVER_TX_WEI) throw new Error('value over server cap');
    const data = concatHex([encodeFunctionData({ abi: t.abi, functionName: t.functionName, args: t.args }), spec.suffix || CLANKER_SUFFIX]);
    await pub.call({ account: from, to: t.address, data, value: t.value });   // throws when it would revert → nothing is signed
    // stock pools check how much gas is left (seen with ANTc), an exact estimate can fail there → 40% on top, unused gas is not paid
    const gas = spec.devBuyWei > 0n ? (await pub.estimateGas({ account: from, to: t.address, data, value: t.value })) * 14n / 10n : null;
    return { predicted: t.expectedAddress, txs: [{ transaction: { to: t.address, data, value: String(t.value), ...(gas ? { gas: String(gas) } : {}) } }], token, args: t.args };
  }
  return { fee, prepare };
}
