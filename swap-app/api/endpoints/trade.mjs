// Quote + unsigned swap for agents — the SAME best-route code as the svagbot.com swap zone (src/routes.js: KyberSwap +
// LI.FI, pinned routers, every build S1-verified by src/verify.js before it is returned). The API never signs or sends.
// The swap tx carries the site Builder Code (ERC-8021 bc_ofkgcsgc) at the end of its calldata, exactly like a site swap
// from an EOA, so the payout agent (payout-agent/lib/site.mjs) counts it as a site trade (+50% more stocks).
import { parseUnits, formatUnits, getAddress, isAddress, encodeFunctionData, erc20Abi } from 'viem';
import { quoteAll, buildTx, autoSlippageBps } from '../../src/routes.js';
import { TOKENS, OTHER, CHAIN_ID, SITE_SUFFIX, SITE_BUILDER_CODE, tokenInfo } from '../tokens.mjs';
import { ApiError, bad } from '../errors.mjs';
import { rpc } from '../rpc.mjs';
import { realImpact } from '../../src/impact.js';
import { find } from './launches.mjs';

export const MAX_IMPACT = 0.05;   // above this the caller must pass acceptHighImpact=true (the site asks for a tick box)

export function pair(side, token) {
  if (side !== 'buy' && side !== 'sell') throw bad('side must be "buy" or "sell" (buy = get $SVAG)');
  const sym = OTHER.find((s) => s.toLowerCase() === String(token || '').toLowerCase());
  if (!sym) throw bad(`token must be one of ${OTHER.join(', ')}`);
  return side === 'buy' ? { tin: TOKENS[sym], tout: TOKENS.SVAG } : { tin: TOKENS.SVAG, tout: TOKENS[sym] };
}
export function amountIn(amount, t) {
  const v = String(amount ?? '').trim();
  if (!/^\d+(\.\d+)?$/.test(v) || Number(v) <= 0) throw bad('amount must be a positive decimal number, in units of the token you pay (e.g. "0.01")');
  if ((v.split('.')[1] || '').length > t.dec) throw bad(`amount has more than ${t.dec} decimals`);   // viem would round silently
  let w; try { w = parseUnits(v, t.dec); } catch (e) { throw bad('amount is not valid'); }
  if (w <= 0n) throw bad('amount is too small');
  if (w > 10n ** 40n) throw bad('amount is too large');
  return w;
}
export function slippage(s, impact) {
  if (s == null || s === '' || s === 'auto') return autoSlippageBps(impact);
  const n = Number(s);
  if (!Number.isInteger(n) || n < 10 || n > 500) throw bad('slippageBps must be an integer from 10 to 500, or omitted for auto');
  return n;
}
export function address(a, name = 'from') {
  if (!a || !isAddress(String(a), { strict: false })) throw bad(`${name} must be a 0x address`);
  return getAddress(String(a));
}
const fmt = (v, t) => formatUnits(v, t.dec);
const minOut = (out, bps) => out * BigInt(10000 - bps) / 10000n;

function routeView(q, tout, bps) {
  return { source: q.src, router: q.router, amountOut: fmt(q.out, tout), amountOutWei: q.out.toString(), minAmountOut: fmt(minOut(q.out, bps), tout),
    gasUsd: q.gasUsd, ...(q.path?.length ? { via: q.path } : {}) };
}

// 25.12: any token launched through @svag_bot, against its paired asset (default), ETH or USDC: same as the token page
export async function launchedPair(args) {
  const { l, d } = await find(args.address), q = d.launch?.quote || {}, qa = String(q.address || '').toLowerCase(), same = (t) => t.addr.toLowerCase() === qa;
  if (args.side !== 'buy' && args.side !== 'sell') throw bad('side must be "buy" or "sell" (buy = get the launched token)');
  const known = Object.values(TOKENS).find(same), quoteT = !qa || /^0x0+$/.test(qa) ? TOKENS.ETH : known || { sym: q.symbol || 'TOKEN', addr: getAddress(qa), dec: q.decimals || 18 };
  const other = args.with === 'ETH' ? TOKENS.ETH : args.with === 'USDC' ? TOKENS.USDC : quoteT, tok = { sym: l.symbol, addr: getAddress(l.token), dec: d.token?.decimals || 18 }, buy = args.side === 'buy';
  const [tin, tout] = buy ? [other, tok] : [tok, other], m = d.market_data || {};
  // aggregators have no USD price for a brand-new token: count the impact from the pool price
  const fix = (x, amt) => {
    const a = Number(formatUnits(amt, tin.dec)), b = Number(formatUnits(x.out, tout.dec)), usd = other === quoteT ? +m.quote_price?.usd : other === TOKENS.USDC ? 1 : buy ? x.inUsd / a : x.outUsd / b;
    x.impact = realImpact(x.impact, { tok: +m.price?.usd, quote: usd }, buy, a, b);
  };
  return { tin, tout, fix };
}
export const launchedQuote = async (args) => quote(args, await launchedPair(args));
export const launchedSwap = async (args, opts) => swap(args, opts, await launchedPair(args));

export async function quote(args, p = null) {
  const { tin, tout, fix } = p || pair(args.side, args.token);
  const amt = amountIn(args.amount, tin);
  const from = args.from ? address(args.from) : undefined;
  let qs;
  try { qs = await quoteAll(tin, tout, amt, slippage(args.slippageBps, 0.01), from); }
  catch (e) { throw new ApiError(502, 'no_route', e.message === 'quote failed safety checks' ? 'quote failed safety checks' : 'no route right now, try again'); }
  fix?.(qs[0], amt);
  const bps = slippage(args.slippageBps, qs[0].impact);
  return { chainId: CHAIN_ID, side: args.side, tokenIn: tokenInfo(tin), tokenOut: tokenInfo(tout), amountIn: fmt(amt, tin), amountInWei: amt.toString(),
    slippageBps: bps, slippageMode: args.slippageBps == null || args.slippageBps === '' ? 'auto' : 'fixed', priceImpactPct: +(qs[0].impact * 100).toFixed(3),
    best: routeView(qs[0], tout, bps), routes: qs.map((q) => routeView(q, tout, bps)),
    note: 'Indicative. Call swap for an executable, verified transaction (quotes move fast).' };
}

const withSuffix = (data) => data + SITE_SUFFIX.slice(2);

// → { approval?, tx, ... } — unsigned, verified, simulated when possible
export async function swap(args, { client = rpc() } = {}, p = null) {
  const { tin, tout, fix } = p || pair(args.side, args.token);
  const amt = amountIn(args.amount, tin);
  const from = address(args.from);
  let quotes;
  try { quotes = await quoteAll(tin, tout, amt, slippage(args.slippageBps, 0.01), from); }
  catch (e) { throw new ApiError(502, 'no_route', 'no route right now, try again'); }
  fix?.(quotes[0], amt);
  const impact = quotes[0].impact, bps = slippage(args.slippageBps, impact);
  if (impact > MAX_IMPACT && !(args.acceptHighImpact === true || args.acceptHighImpact === 'true'))
    throw new ApiError(422, 'high_price_impact', `price impact is ${(impact * 100).toFixed(2)}% (> 5%). Trade a smaller amount, or pass acceptHighImpact=true.`, { priceImpactPct: +(impact * 100).toFixed(3) });
  let built = null, q = null, why = '';
  for (const cand of quotes) {            // best first; a failed or unverifiable build falls back to the next route (as on the site)
    try { built = await buildTx(cand, tin, tout, amt, bps, from); q = cand; break; } catch (e) { why = e.message; }
  }
  if (!built) throw new ApiError(502, 'build_failed', /safety check|aborted/.test(why) ? 'route failed safety checks — re-quote' : 'could not build a route right now, try again');

  const tx = { chainId: CHAIN_ID, from, to: built.to, data: withSuffix(built.data), value: built.value.toString() };
  let approval = null, allowance = null;
  if (!tin.native) {
    try { allowance = await client.readContract({ address: tin.addr, abi: erc20Abi, functionName: 'allowance', args: [from, built.to] }); } catch (e) { allowance = null; }
    if (allowance == null || allowance < amt) {
      approval = { chainId: CHAIN_ID, from, to: tin.addr, value: '0', spender: built.to, amountWei: amt.toString(),
        data: withSuffix(encodeFunctionData({ abi: erc20Abi, functionName: 'approve', args: [built.to, amt] })),
        note: allowance == null ? 'could not read your allowance; approve first unless you already approved this router' : `approve exactly ${fmt(amt, tin)} ${tin.sym} for the router, then send the swap` };
    }
  }
  // simulate the exact tx (calldata incl. suffix) from the caller's address — a swap that would revert is never returned
  let simulation = 'skipped', gas = null;
  if (!approval) {
    try {
      await client.call({ account: from, to: tx.to, data: tx.data, value: built.value });
      simulation = 'ok';
      try { const est = await client.estimateGas({ account: from, to: tx.to, data: tx.data, value: built.value }); gas = (est * 13n / 10n).toString(); } catch (e) {}
    } catch (e) {
      const m = String(e.shortMessage || e.message || '');
      if (/revert|insufficient|exceeds balance|execution/i.test(m))
        throw new ApiError(422, 'would_revert', 'this swap would fail from your address right now (check balance / allowance, or re-quote): ' + m.split('\n')[0].slice(0, 160));
      simulation = 'unavailable';
    }
  } else simulation = 'skipped: approve first, then call swap again';
  return { chainId: CHAIN_ID, side: args.side, tokenIn: tokenInfo(tin), tokenOut: tokenInfo(tout), amountIn: fmt(amt, tin), amountInWei: amt.toString(),
    source: q.src, expectedOut: fmt(built.out, tout), expectedOutWei: built.out.toString(), minAmountOut: fmt(minOut(built.out, bps), tout), slippageBps: bps,
    priceImpactPct: +(impact * 100).toFixed(3), approval, tx: { ...tx, ...(gas ? { gas } : {}) }, simulation,
    builderCode: { code: SITE_BUILDER_CODE, dataSuffix: SITE_SUFFIX, appended: true },
    expiresInSec: 600,
    howTo: [approval ? 'send `approval`, wait for it to confirm, then call swap again (fresh route)' : null,
      'sign and send `tx` from `from` on Base (chain 8453). `tx.data` already ends with the svagbot Builder Code — send it as is.',
      'smart wallets: send `tx` as one call (to, data, value); keep the data as is. Use a generous gas limit — the ANTc pools need extra gas headroom.',
      p ? null : 'stocks (ANTc) arrive in your wallet about a minute after the trade; trades made through svagbot get 50% more stocks.'].filter(Boolean) };
}
