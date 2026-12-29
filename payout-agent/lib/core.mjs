// Shared config + trade analysis for the payout agent. No keys here.
import { createPublicClient, http, fallback, parseAbiItem, decodeEventLog, getAddress, formatUnits, parseUnits } from 'viem';
import { base } from 'viem/chains';
import { Attribution } from 'ox/erc8021';
import { siteCheck } from './site.mjs';
import { rebateBps, rebateOf, parseBonusConfig } from './bonus.mjs';

const env = (k, d) => (process.env[k] === undefined || process.env[k] === '' ? d : process.env[k]);
const antc = (k, d) => parseUnits(env(k, d), 8); // caps are given in ANTc (decimal string)

export const C = {
  POOL_ID: '0xfc93768ac628364eaec1494d560f4749b20576165c18bdde9c61f623abdef66b',
  POOL_MANAGER: '0x498581ff718922c3f8e6a244956af099b2652b2b',
  HOOK: '0x1f91c998e7c2f4b690d75bdbf6502bdcd6e02acc',
  // o1 hook per-recipient fee credit: topics [sig, poolId, 0, recipient], data[1] = amount. Full 32-byte match.
  HOOK_CREDIT_TOPIC: '0x05b67257eda5d17e2ddc81556ad7978769dca39ac59bb1a77ba69261c1078348',
  ANTC: '0xb20000000000000000000016e38FD364d271Ba28', ANTC_DEC: 8,
  SVAG: '0xb200000000000000000000c6BFaaf26aAd50f901',
  AGENT_WALLET: '0x53C689F7c1cf61b1CC2BF7124b997c0F7D3c1d73',   // fee recipient (creator). Its key is NEVER used here.
  TEAM_WALLETS: ['0x19aa2daa2b3cf41898eac02423773d7cd7b7ba58', '0x4c91D3BEd372C11795b9Ce9a9017dFE447Bf050a'],
  ROUTERS: ['0x6131B5fae19EA4f9D964eAc0408E4408b66337b5', '0x6ff5693b99212da76ad316178a184ab56d299b43', '0x000000000022D473030F116dDEE9F6B43aC78BA3'],
  PAYOUT_ADDRESS: env('PAYOUT_ADDRESS', null),                  // public address of the payout wallet (not secret)
  REBATE_BPS: BigInt(env('REBATE_BPS', '5000')),                // 50% of our fee share = 0.25% of the trade's ANTc leg
  MIN_PAYOUT_USD: Number(env('MIN_PAYOUT_USD', '0.01')),
  MIN_PAYOUT_FALLBACK: antc('MIN_PAYOUT_FALLBACK_ANTC', '0.0002'),
  // P5: tiny defaults for the first live run; production caps come from the host env.
  CAP_GLOBAL_DAY: antc('CAP_GLOBAL_DAY_ANTC', '0.05'),
  CAP_PER_WALLET_DAY: antc('CAP_PER_WALLET_DAY_ANTC', '0.02'),
  CAP_PER_PAYOUT: antc('CAP_PER_PAYOUT_ANTC', '0.01'),
  MAX_PAYOUTS_PER_HOUR: Number(env('MAX_PAYOUTS_PER_HOUR', '30')),
  MIN_ETH_RESERVE: parseUnits(env('MIN_ETH_RESERVE', '0.0002'), 18),
  DENYLIST_MAX_AGE_H: Number(env('DENYLIST_MAX_AGE_H', '36')),
  CHUNK: BigInt(env('LOGS_CHUNK', '1500')), // Alchemy free tier: max 10 blocks per eth_getLogs → LOGS_CHUNK=10                                                  // base-docs: keep eth_getLogs ranges < 2,000 blocks
  // payout wallet's own Builder Code (registered 26.11.2026 for 0x8462…ec23); override with BUILDER_CODE
  // also attribute to the app's Base Dashboard project code (bc_ofkgcsgc); ERC-8021 is multi-code
  AGENT_SUFFIX: Attribution.toDataSuffix({ codes: ['bc_ofkgcsgc', env('BUILDER_CODE', 'bc_aflpdfd0')] }),
  SITE_SUFFIX: Attribution.toDataSuffix({ codes: ['bc_ofkgcsgc'] }).toLowerCase().slice(2),
};
// REBATE_BPS: original parsing above, only capped at 10000 (security review F2: never more than our whole fee share).
if (C.REBATE_BPS > 10000n) C.REBATE_BPS = 10000n;
// site bonus — parsed separately so a bad value can never crash the worker (F3) or overpay (F2):
//   REBATE_BPS_SITE (default 5000 = no change; production 7500, clamped to [REBATE_BPS, 7500]),
//   SITE_BONUS_MIN_RESERVE_DAYS (2), SITE_BONUS_MIN_RESERVE_ANTC (0.2). Warnings are logged by the worker at start.
{ const b = parseBonusConfig(process.env, C.REBATE_BPS);
  Object.assign(C, { REBATE_BPS_SITE: b.siteBps, SITE_BONUS_MIN_RESERVE_DAYS: b.days, SITE_BONUS_MIN_RESERVE: b.floor, CONFIG_WARNINGS: b.warnings }); }
export const lc = (a) => (a || '').toLowerCase();
export const fmt = (v) => formatUnits(BigInt(v), C.ANTC_DEC);

// HTTP is required (reads, backfill, sends). BASE_WS optional: swap logs pushed via eth_subscribe (lib/stream.mjs).
// pollingInterval 1 s: viem's default for 200 ms blocks would poll receipts ~10×/s (CU burn).
// When the main RPC fails, the next one answers.
export const NODES = env('BASE_RPC_FALLBACKS', 'https://mainnet.base.org,https://mainnet-preconf.base.org,https://base-rpc.publicnode.com').split(',').filter(Boolean);
export const payTransport = () => fallback([...new Set([env('BASE_RPC', 'https://mainnet.base.org'), ...NODES])].map((u) => http(u, { retryCount: 1, retryDelay: 250, timeout: 10_000 })), { retryCount: 3, retryDelay: 1000 });
export function makeClients() {
  const client = createPublicClient({ chain: base, transport: payTransport(), pollingInterval: 1000 });
  return { client, wsUrl: env('BASE_WS', null) };
}

export const swapEvent = parseAbiItem('event Swap(bytes32 indexed id, address indexed sender, int128 amount0, int128 amount1, uint160 sqrtPriceX96, uint128 liquidity, int24 tick, uint24 fee)');
const transferEvent = parseAbiItem('event Transfer(address indexed from, address indexed to, uint256 amount)');
const eip712Abi = [{ type: 'function', name: 'eip712Domain', stateMutability: 'view', inputs: [], outputs: [{ type: 'bytes1' }, { name: 'name', type: 'string' }, { type: 'string' }, { type: 'uint256' }, { type: 'address' }, { type: 'bytes32' }, { type: 'uint256[]' }] }];
const entryPointAbi = [{ type: 'function', name: 'entryPoint', stateMutability: 'view', inputs: [], outputs: [{ type: 'address' }] }];

const codeCache = new Map();
export async function accountType(client, addr) {
  if (codeCache.has(addr)) return codeCache.get(addr);
  let t = 'eoa';
  const code = await client.getCode({ address: addr });
  if (code && code !== '0x') {
    if (code.toLowerCase().startsWith('0xef0100')) t = 'eip7702';
    else {
      t = 'contract';
      try { const d = await client.readContract({ address: addr, abi: eip712Abi, functionName: 'eip712Domain' }); if (/smart wallet|base account/i.test(d[1])) t = 'smart-wallet'; } catch (e) {}
      if (t === 'contract') { try { await client.readContract({ address: addr, abi: entryPointAbi, functionName: 'entryPoint' }); t = 'smart-wallet'; } catch (e) {} }
    }
  }
  codeCache.set(addr, t); return t;
}

// One Swap log → trade record (exact fee credited to us, real trader, eligibility status).
// opts.guardOn: site-bonus reserve guard state at index time (false → site trades get the normal REBATE_BPS).
export async function analyse(client, log, receipt, tx, { guardOn = false } = {}) {
  const { amount0 } = log.args;
  const side = amount0 < 0n ? 'buy' : 'sell';
  let feeOurs = 0n; const creditRecipients = new Set();
  for (const l of receipt.logs) {
    if (lc(l.address) === C.HOOK && lc(l.topics[0]) === C.HOOK_CREDIT_TOPIC && lc(l.topics[1]) === C.POOL_ID && l.topics[3]) {
      const recipient = lc('0x' + l.topics[3].slice(26)); creditRecipients.add(recipient);
      const words = l.data.slice(2).match(/.{64}/g) || [];
      if (recipient === lc(C.AGENT_WALLET) && words[1]) feeOurs += BigInt('0x' + words[1]);
    }
  }
  const net = new Map();
  for (const l of receipt.logs) {
    if (lc(l.address) !== lc(C.SVAG)) continue;
    let ev; try { ev = decodeEventLog({ abi: [transferEvent], data: l.data, topics: l.topics }); } catch (e) { continue; }
    const { from, to, amount } = ev.args;
    net.set(lc(from), (net.get(lc(from)) || 0n) - amount); net.set(lc(to), (net.get(lc(to)) || 0n) + amount);
  }
  const infra = new Set([C.POOL_MANAGER, C.HOOK, lc(log.args.sender), lc(tx.to), '0x0000000000000000000000000000000000000000',
    lc(C.SVAG), lc(C.ANTC), ...C.ROUTERS.map(lc), ...creditRecipients]);
  // a smart account (EIP-7702 or a smart wallet) is often called directly: tx.to is then the TRADER, not a router.
  // A plain contract (router, bot) stays infrastructure as before.
  const own = lc(tx.to), moved = net.get(own) || 0n, pinned = new Set([C.POOL_MANAGER, C.HOOK, lc(C.SVAG), lc(C.ANTC), ...C.ROUTERS.map(lc), ...creditRecipients]);
  if (own && !pinned.has(own) && (side === 'buy' ? moved > 0n : moved < 0n) && (await accountType(client, getAddress(own))) !== 'contract') infra.delete(own);
  // project wallets that never get rewards: agent, payout and the 50% split wallet
  const ours = new Set([lc(C.AGENT_WALLET), lc(C.TEAM_WALLETS[0]), lc(C.PAYOUT_ADDRESS)].filter(Boolean));
  const cands = [...net.entries()].filter(([a]) => !infra.has(a)).sort((x, y) => side === 'buy' ? (y[1] > x[1] ? 1 : -1) : (x[1] > y[1] ? 1 : -1));
  let trader = null, status = 'ok';
  const top = cands[0], abs = (v) => (v < 0n ? -v : v);
  if (!top || (side === 'buy' ? top[1] <= 0n : top[1] >= 0n)) status = 'unresolved';
  else {
    const second = cands[1];
    if (second && (side === 'buy' ? second[1] > 0n : second[1] < 0n) && abs(second[1]) * 100n >= abs(top[1]) * 99n) status = 'unresolved';
    else trader = getAddress(top[0]);
  }
  if (trader && ours.has(lc(trader))) status = 'excluded-own-wallet';
  let acct = null;
  if (trader && status === 'ok') { acct = await accountType(client, trader); if (acct === 'contract') status = 'excluded-contract'; }
  if (feeOurs === 0n && status === 'ok') status = 'no-fee-to-us';
  // site trade = pinned router (or EntryPoint userOp from the trader to a pinned router) + our ERC-8021 code, in the
  // same tx as this pool Swap log (lib/site.mjs). viaSite (legacy: input ends with the suffix) is kept for continuity.
  // Rule: any error here → not a site trade → today's REBATE_BPS (never skip or stall the trade).
  let sc = { site: false, why: 'check-error' }, site = false, bps = C.REBATE_BPS;
  try { sc = siteCheck(tx, { trader }); site = sc.site === true && status === 'ok';
    bps = rebateBps({ site, guardOn: guardOn === true, baseBps: C.REBATE_BPS, siteBps: C.REBATE_BPS_SITE }); }
  catch (e) { site = false; bps = C.REBATE_BPS; }
  return {
    key: `${log.transactionHash}:${log.logIndex}`, block: Number(log.blockNumber), blockHash: log.blockHash, tx: log.transactionHash, side,
    antcLeg: abs(amount0).toString(), feeOurs: feeOurs.toString(), rebate: rebateOf(feeOurs, bps).toString(),
    trader, accountType: acct, viaSite: (tx.input || '').toLowerCase().endsWith(C.SITE_SUFFIX), status,
    site, siteWhy: sc.why, bps: Number(bps),
  };
}

// $0.01 minimum → ANTc at the pool price (GeckoTerminal). Falls back to a fixed minimum.
let priceCache = null; // GeckoTerminal is rate-limited: cache the price for 5 min
export async function minPayoutAntc() {
  if (priceCache && Date.now() - priceCache.at < 300e3) return priceCache.v;
  try {
    const j = await (await fetch('https://api.geckoterminal.com/api/v2/networks/base/pools/' + C.POOL_ID, { signal: AbortSignal.timeout(8000) })).json();
    const usd = parseFloat(j.data.attributes.quote_token_price_usd);
    if (usd > 0) { priceCache = { at: Date.now(), v: { min: BigInt(Math.ceil((C.MIN_PAYOUT_USD / usd) * 10 ** C.ANTC_DEC)), antcUsd: usd } }; return priceCache.v; }
  } catch (e) {}
  return { min: C.MIN_PAYOUT_FALLBACK, antcUsd: null };
}
