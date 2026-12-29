// $SVAG holder dividends: chain + API helpers (reads, quotes, one signed-send helper).
// Every tx the agent wallet sends here carries the Builder Codes bc_ofkgcsgc + bc_zbb142kp (ERC-8021).
import { readFileSync, writeFileSync, mkdirSync, renameSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { encodeFunctionData, erc20Abi, parseAbi, getAddress, parseEventLogs } from 'viem';
import { Attribution } from 'ox/erc8021';
import { MIN_HOLD, NEVER, nextStreaks } from './div-lib.mjs';

export const STATE = process.env.DIV_STATE_DIR || path.join(path.dirname(fileURLToPath(import.meta.url)), 'state', 'div');
export const AGENT = '0x53C689F7c1cf61b1CC2BF7124b997c0F7D3c1d73';
export const INFRA = '0x19aa2daa2b3cf41898eac02423773d7cd7b7ba58';   // infrastructure
export const DEAD = '0x000000000000000000000000000000000000dEaD';
export const SVAG = '0xb200000000000000000000c6BFaaf26aAd50f901';
export const ANTC = '0xb20000000000000000000016e38FD364d271Ba28', ANTC_DEC = 8;
export const USDC = '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913';
export const NATIVE = '0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE', ZERO = '0x0000000000000000000000000000000000000000';
export const FEE_ESCROW = '0xFae34Bd1311b37d315bF412cc1a4e441F07f4517';
// 25.12: our 0.2% from tokens launched on Clanker goes into the same pot. Clanker V5 has its own FeeEscrow, same functions and events
export const CLANKER_ESCROW = '0x5dd237d1f716C65426CCd2FAe82B95109825FA61', ESCROWS = [FEE_ESCROW, CLANKER_ESCROW];
export const KYBER_ROUTER = '0x6131B5fae19EA4f9D964eAc0408E4408b66337b5';
const KYBER = 'https://aggregator-api.kyberswap.com/base/api/v1', KH = { 'x-client-id': 'svagbot' };
export const SUFFIX = Attribution.toDataSuffix({ codes: ['bc_ofkgcsgc', 'bc_zbb142kp'] });
// 21.12: holders are paid from the payout wallet (the one that pays earn-stocks), with its own Builder Codes
export const PAYOUT = '0x8462EB544F39c498a85863fDA7752435E7fEec23';
export const PAYOUT_SUFFIX = Attribution.toDataSuffix({ codes: ['bc_ofkgcsgc', 'bc_aflpdfd0'] });
export const ESCROW_ABI = parseAbi(['function owed(address recipient, address currency) view returns (uint256)', 'function claimTo(address currency, address destination)']);
const eq = (a, b) => String(a || '').toLowerCase() === String(b || '').toLowerCase();
const lc = (a) => String(a || '').toLowerCase();

// ---------- state files  ----------
export function load(name, dflt) { try { return JSON.parse(readFileSync(path.join(STATE, name), 'utf8')); } catch (e) { return dflt; } }
export function save(name, v) { mkdirSync(STATE, { recursive: true }); const f = path.join(STATE, name); writeFileSync(f + '.tmp', JSON.stringify(v)); renameSync(f + '.tmp', f); }

// ---------- sanctions (OFAC SDN, same source as the payout agent), refreshed once a day ----------
export async function denylist() {
  const d = load('denylist.json', null);
  if (d && Date.now() - d.at < 864e5) return new Set(d.addresses);
  try {
    const r = await fetch('https://sanctionslistservice.ofac.treas.gov/api/PublicationPreview/exports/SDN.CSV', { signal: AbortSignal.timeout(60_000) });
    const set = new Set([...(await r.text()).matchAll(/Digital Currency Address - [A-Z0-9]+ (0x[0-9a-fA-F]{40})\b/g)].map((m) => m[1].toLowerCase()));
    if (set.size < 50) throw new Error('OFAC list looks wrong');
    save('denylist.json', { at: Date.now(), addresses: [...set] }); return set;
  } catch (e) {
    if (d && Date.now() - d.at < 7 * 864e5) return new Set(d.addresses);   // a week-old list still blocks known addresses
    throw new Error('no sanctions list (fail closed): ' + e.message);
  }
}

// ---------- account type: plain contracts get nothing, wallets (EOA, EIP-7702, smart wallets) do ----------
const E712 = parseAbi(['function eip712Domain() view returns (bytes1, string, string, uint256, address, bytes32, uint256[])']), EP = parseAbi(['function entryPoint() view returns (address)']);
export async function accountType(pub, addr, cache) {
  if (cache[addr]) return cache[addr];
  let t = 'eoa';
  const code = await pub.getCode({ address: addr });
  if (code && code !== '0x') {
    if (code.toLowerCase().startsWith('0xef0100')) t = 'eip7702';
    else {
      t = 'contract';
      try { const d = await pub.readContract({ address: addr, abi: E712, functionName: 'eip712Domain' }); if (/smart wallet|base account/i.test(d[1])) t = 'smart-wallet'; } catch (e) {}
      if (t === 'contract') { try { await pub.readContract({ address: addr, abi: EP, functionName: 'entryPoint' }); t = 'smart-wallet'; } catch (e) {} }
    }
  }
  cache[addr] = t; return t;
}

/**
 * Hourly snapshot: who holds ≥ 500K $SVAG right now. o1's holder list (keyed API, sorted by balance) finds the addresses,
 * the chain (balanceOf via multicall) gives the balances. Excluded: pinned team/pool addresses, plain contracts,
 * sanctioned addresses, wallets the ANTc policy refused. → { at, balances: { addr: raw } } and updates streaks.json.
 */
export async function snapshot({ pub, api, now = Date.now() }) {
  const cand = [];
  let cursor = null;
  for (let i = 0; i < 30; i++) {
    const p = `/tokens/8453/${SVAG}/holders?limit=100${cursor ? '&cursor=' + encodeURIComponent(cursor) : ''}`;
    let j = null;
    for (let t = 0; t < 5 && !j; t++) {   // o1 rate limit: pace the pages, back off on 429
      if (i || t) await new Promise((r) => setTimeout(r, 1500 * (t + 1)));
      try { j = await api(p); } catch (e) { if (e.status !== 429 || t === 4) throw e; }
    }
    const rows = j.data || [];
    for (const h of rows) if (BigInt(h.balance_raw || 0) >= MIN_HOLD * 9n / 10n) cand.push(lc(h.address));
    const last = rows[rows.length - 1];
    if (!j.pagination?.has_more || !last || BigInt(last.balance_raw || 0) < MIN_HOLD * 9n / 10n) break;
    cursor = j.pagination.next_cursor;
  }
  const deny = await denylist(), blocked = load('blocked.json', {}), types = load('acct.json', {});
  const list = [...new Set(cand)].filter((a) => !NEVER.has(a) && !deny.has(a) && !blocked[a]);
  const bals = await pub.multicall({ contracts: list.map((a) => ({ address: SVAG, abi: erc20Abi, functionName: 'balanceOf', args: [a] })), allowFailure: true });
  const balances = {};
  for (let i = 0; i < list.length; i++) {
    const v = bals[i].status === 'success' ? bals[i].result : 0n;
    if (v < MIN_HOLD) continue;
    if ((await accountType(pub, getAddress(list[i]), types)) === 'contract') continue;
    balances[list[i]] = String(v);
  }
  save('acct.json', types);
  const snap = { at: now, balances };
  const snaps = load('snaps.json', []).filter((s) => s.at > now - 30 * 3600e3); snaps.push(snap); save('snaps.json', snaps);
  save('streaks.json', nextStreaks(load('streaks.json', {}), snap));
  return snap;
}

// ---------- quotes / swaps (KyberSwap, router pinned) ----------
export async function kyberRoute(tokenIn, tokenOut, amountIn) {
  const q = await (await fetch(`${KYBER}/routes?tokenIn=${tokenIn}&tokenOut=${tokenOut}&amountIn=${amountIn}&gasInclude=true`, { headers: KH, signal: AbortSignal.timeout(12_000) })).json();
  const rs = q.data?.routeSummary;
  if (q.code !== 0 || !rs) throw new Error('no route ' + tokenIn.slice(0, 8) + '→' + tokenOut.slice(0, 8) + ': ' + (q.message || ''));
  if (!eq(q.data.routerAddress, KYBER_ROUTER) || !eq(rs.tokenIn, tokenIn) || !eq(rs.tokenOut, tokenOut) || BigInt(rs.amountIn) !== BigInt(amountIn)) throw new Error('quote failed safety checks');
  return rs;
}
export const quoteOut = async (tin, tout, amt) => BigInt((await kyberRoute(tin, tout, amt)).amountOut);

// what a mined tx delivered: sum of `token` Transfer logs to `who` (exact; no balance reads on a lagging node)
export const received = (rc, token, who) => parseEventLogs({ abi: erc20Abi, eventName: 'Transfer', logs: rc.logs })
  .filter((l) => eq(l.address, token) && eq(l.args.to, who)).reduce((s, l) => s + l.args.value, 0n);
export const bal = (pub, token, who) => eq(token, NATIVE) || eq(token, ZERO) ? pub.getBalance({ address: who }) : pub.readContract({ address: token, abi: erc20Abi, functionName: 'balanceOf', args: [who] });
export const transferData = (to, v) => encodeFunctionData({ abi: erc20Abi, functionName: 'transfer', args: [getAddress(to), v] });

/** the KyberSwap tx for `amount` of tokenIn → tokenOut into the agent wallet (router pinned, 3% slippage). Nothing is sent. */
export async function swapTx(tokenIn, tokenOut, amount, slippageBps = 300) {
  const rs = await kyberRoute(tokenIn, tokenOut, amount);
  const b = await (await fetch(`${KYBER}/route/build`, { method: 'POST', headers: { ...KH, 'content-type': 'application/json' }, signal: AbortSignal.timeout(15_000),
    body: JSON.stringify({ routeSummary: rs, sender: AGENT, recipient: AGENT, slippageTolerance: slippageBps, deadline: Math.floor(Date.now() / 1000) + 600, source: 'svagbot' }) })).json();
  const d = b.data;
  if (b.code !== 0 || !d?.data || !eq(d.routerAddress, KYBER_ROUTER) || BigInt(d.amountIn) !== BigInt(amount)) throw new Error('swap build failed: ' + (b.message || 'route changed'));
  return { to: KYBER_ROUTER, data: d.data, value: eq(tokenIn, NATIVE) ? BigInt(amount) : 0n };
}
