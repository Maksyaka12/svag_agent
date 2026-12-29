// Best-route layer: KyberSwap + LI.FI (both keyless), queried in parallel (Promise.allSettled + timeouts: one provider
// failing never blocks the swap); the highest amount out wins. Both pass our integrator name "svagbot" (Kyber
// source/x-client-id, LI.FI integrator) — no integrator fee (LI.FI keeps its own fixed 0.25%, already in its amount out).
// Every build is verified (S1) against the pinned router/Diamond + the user's tokens/amount/recipient/slippage before it can
// be simulated or signed. OpenOcean was removed 02.12 (Base Dashboard attributes aggregator swaps via Kyber/LI.FI only).
import { verifyCalldata, verifyLifi, LIFI_DIAMOND, LIFI_INTEGRATOR } from './verify.js';

// KyberSwap endpoint: the browser goes through our same-origin proxy (site/api/kyber.js keeps the API key server-side);
// server code (agent API / MCP) uses the keyed endpoint when KYBER_API_KEY is set, else the public one with our client id.
const IN_BROWSER = typeof window !== 'undefined';
const KYBER_KEY = !IN_BROWSER && typeof process !== 'undefined' && process.env ? process.env.KYBER_API_KEY : undefined;
export const KYBER_API = IN_BROWSER ? '/api/kyber' : KYBER_KEY ? 'https://api.kyberswap.com/swap/base/api/v1' : 'https://aggregator-api.kyberswap.com/base/api/v1';
export const KYBER_ROUTER = '0x6131B5fae19EA4f9D964eAc0408E4408b66337b5';
export const LIFI_API = 'https://li.quest/v1';
export { LIFI_DIAMOND };
// second pin of the Diamond (LI.FI deployments/base.json) — a changed constant in verify.js must fail loudly
if (LIFI_DIAMOND !== '0x1231DEB6f5749EF6cE6943a275A1D3E7486F4EaE') throw new Error('LI.FI Diamond pin mismatch');
// no longer used for swaps; kept pinned because the payout agent (payout-agent/lib/site.mjs) still recognises past
// OpenOcean site trades by this router
export const OO_ROUTER = '0x6352a56caadC4F1E25CD6c75970Fa768A3304e64';
const CLIENT_ID = 'svagbot', H = IN_BROWSER ? {} : KYBER_KEY ? { 'x-api-key': KYBER_KEY } : { 'x-client-id': CLIENT_ID };
const DUMMY = '0x000000000000000000000000000000000000dEaD';
export const REF_TOLERANCE_BPS = 100n;   // LI.FI may be at most 1% worse than Kyber's independent quote
// swap-zone tokens (USDC, ANTc, SVAG): never a valid LI.FI step target / spender
const KNOWN_TOKENS = ['0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913', '0xb20000000000000000000016e38FD364d271Ba28', '0xb200000000000000000000c6BFaaf26aAd50f901'];
const eq = (a, b) => !!a && !!b && a.toLowerCase() === b.toLowerCase();
const timeout = (ms) => AbortSignal.timeout(ms);

// Auto slippage for this pair: launch-time volatility (26.11: 1-min price range > 1% in 44% of active minutes,
// > 2% in 22%) + the trade's own price impact. 2.5% floor, 5% cap.
export const autoSlippageBps = (impact) => Math.min(500, Math.max(250, Math.round(150 + (impact || 0) * 15000)));

async function kyberQuote(tin, tout, amt, { gasInclude = true } = {}) {
  const j = await (await fetch(`${KYBER_API}/routes?tokenIn=${tin.addr}&tokenOut=${tout.addr}&amountIn=${amt}&gasInclude=${gasInclude}`, { headers: H, signal: timeout(8000) })).json();
  if (j.code !== 0 || !j.data?.routeSummary) throw new Error(j.message || 'no route');
  const r = j.data.routeSummary;
  if (!eq(j.data.routerAddress, KYBER_ROUTER) || !eq(r.tokenIn, tin.addr) || !eq(r.tokenOut, tout.addr) || BigInt(r.amountIn) !== amt) throw new Error('quote failed safety checks');
  return { src: 'KyberSwap', router: KYBER_ROUTER, out: BigInt(r.amountOut), gasUsd: r.gasUsd ? Number(r.gasUsd) : null,
    inUsd: Number(r.amountInUsd) || null, outUsd: Number(r.amountOutUsd) || null,
    impact: Math.max(0, 1 - Number(r.amountOutUsd) / Number(r.amountInUsd)) || 0,
    path: [...new Set(r.route.flat().map((h) => h.exchange))], rs: r };
}
// LI.FI /v1/quote returns quote + transactionRequest in one call; native ETH is 0x000…0 there.
const ZERO = '0x0000000000000000000000000000000000000000';
async function lifiFetch(tin, tout, amt, slippageBps, account) {
  const u = `${LIFI_API}/quote?fromChain=8453&toChain=8453&fromToken=${tin.native ? ZERO : tin.addr}&toToken=${tout.native ? ZERO : tout.addr}` +
    `&fromAmount=${amt}&fromAddress=${account || DUMMY}&toAddress=${account || DUMMY}&slippage=${slippageBps / 10000}&integrator=${LIFI_INTEGRATOR}`;
  const res = await fetch(u, { signal: timeout(8000) });
  const j = await res.json();
  if (!res.ok || !j.transactionRequest || !j.estimate) throw new Error(j.message || 'no route');
  const e = j.estimate, act = j.action || {};
  if (!eq(j.transactionRequest.to, LIFI_DIAMOND) || !eq(e.approvalAddress, LIFI_DIAMOND) || BigInt(act.fromAmount) !== amt ||
    !eq(act.fromToken?.address, tin.native ? ZERO : tin.addr) || !eq(act.toToken?.address, tout.native ? ZERO : tout.addr)) throw new Error('quote failed safety checks');
  return j;
}
async function lifiQuote(tin, tout, amt, slippageBps, account) {
  const j = await lifiFetch(tin, tout, amt, slippageBps, account), e = j.estimate;
  const inUsd = Number(e.fromAmountUSD), outUsd = Number(e.toAmountUSD);
  return { src: 'LI.FI', router: LIFI_DIAMOND, out: BigInt(e.toAmount), inUsd: inUsd || null, outUsd: outUsd || null, gasUsd: e.gasCosts?.length ? e.gasCosts.reduce((s, g) => s + Number(g.amountUSD || 0), 0) : null,
    impact: inUsd > 0 && outUsd > 0 ? Math.max(0, 1 - outUsd / inUsd) : 0, path: [], lifi: j };
}

// SVAG's USD price = live price in our main pool (Uniswap v4 StateView.getSlot0, read on chain) × ANTc's USD price.
// Aggregator / DexScreener SVAG prices lag the pool when it moves fast (13.12: "8.23%" and "6.73%" impact on $1–3 buys
// whose real cost was ~1–2.5%). Falls back to DexScreener if the chain read fails.
const SVAG_ADDR = '0xb200000000000000000000c6BFaaf26aAd50f901', ANTC_ADDR = '0xb20000000000000000000016e38FD364d271Ba28';
const MAIN_PAIR = '0xfc93768ac628364eaec1494d560f4749b20576165c18bdde9c61f623abdef66b';
const STATE_VIEW = '0xa3c0c9b65bad0b08107aa264b0f3db444b867a71', RPC = 'https://mainnet.base.org';
let svagPx = { at: 0, v: null }, antcPx = { at: 0, v: null };
async function poolSvagPerAntc(fetchImpl) {   // pool: currency0 = ANTc (8 dec), currency1 = SVAG (18 dec)
  const body = { jsonrpc: '2.0', id: 1, method: 'eth_call', params: [{ to: STATE_VIEW, data: '0xc815641c' + MAIN_PAIR.slice(2) }, 'latest'] };
  const j = await (await fetchImpl(RPC, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: timeout(5000) })).json();
  const sq = Number(BigInt('0x' + String(j.result).slice(2, 66))) / 2 ** 96;
  const v = sq * sq * 1e-10;
  if (!(v > 0) || !isFinite(v)) throw new Error('bad pool price');
  return v;
}
async function antcUsd(fetchImpl) {
  if (Date.now() - antcPx.at < 120_000 && antcPx.v) return antcPx.v;
  const j = await (await fetchImpl(`https://api.geckoterminal.com/api/v2/simple/networks/base/token_price/${ANTC_ADDR}`, { signal: timeout(5000) })).json();
  const v = Number(j?.data?.attributes?.token_prices?.[ANTC_ADDR.toLowerCase()]);
  if (!(v > 0)) throw new Error('no ANTc price');
  antcPx = { at: Date.now(), v }; return v;
}
export async function svagPoolUsd(fetchImpl = fetch) {
  if (Date.now() - svagPx.at < 15_000 && svagPx.v) return svagPx.v;
  try {
    const [per, usd] = await Promise.all([poolSvagPerAntc(fetchImpl), antcUsd(fetchImpl)]);
    svagPx = { at: Date.now(), v: usd / per }; return svagPx.v;
  } catch (e) {}
  try {
    const j = await (await fetchImpl(`https://api.dexscreener.com/latest/dex/pairs/base/${MAIN_PAIR}`, { signal: timeout(5000) })).json();
    const p = (j.pairs || [j.pair]).find((x) => x && eq(x.baseToken?.address, SVAG_ADDR));
    const v = Number(p?.priceUsd);
    if (v > 0) svagPx = { at: Date.now(), v };
  } catch (e) {}
  return svagPx.v;
}

/** Quotes from both aggregators, best (highest amount out) first. Failures are dropped. */
export async function quoteAll(tin, tout, amt, slippageBps, account) {
  const [rs, px] = await Promise.all([
    Promise.allSettled([kyberQuote(tin, tout, amt), lifiQuote(tin, tout, amt, slippageBps, account)]),
    svagPoolUsd().catch(() => null),
  ]);
  const ok = rs.filter((r) => r.status === 'fulfilled').map((r) => r.value).sort((a, b) => (b.out > a.out ? 1 : b.out < a.out ? -1 : 0));
  if (!ok.length) throw new Error(rs.some((r) => r.reason?.message === 'quote failed safety checks') ? 'quote failed safety checks' : 'no route');
  const k = ok.find((q) => q.src === 'KyberSwap');
  if (k) for (const q of ok) { q.impact = k.impact; if (q !== k) q.refOut = k.out; }   // independent reference for the LI.FI floor
  // SVAG side valued at our pool price, the other side at the aggregator's USD (ETH/USDC/ANTc are priced well);
  // impact = what this trade loses vs the market (pool fees included). Kyber's USD for the other side is shared by all.
  if (px) {
    const otherUsd = k ? (eq(tin.addr, SVAG_ADDR) ? null : k.inUsd) : null;
    for (const q of ok) {
      if (eq(tin.addr, SVAG_ADDR)) { q.inUsd = Number(amt) / 1e18 * px; if (k && k.outUsd && k.out > 0n) q.outUsd = k.outUsd * Number(q.out) / Number(k.out); }
      if (eq(tout.addr, SVAG_ADDR)) { if (otherUsd) q.inUsd = otherUsd; q.outUsd = Number(q.out) / 1e18 * px; }
      if (q.inUsd > 0 && q.outUsd > 0) q.impact = Math.max(0, 1 - q.outUsd / q.inUsd);
    }
  }
  return ok;
}

/** Fresh executable tx for a quote, S1-verified. → { src, to, data, value, out } */
export async function buildTx(q, tin, tout, amt, slippageBps, account) {
  const ctx = { tokenIn: tin.addr, tokenOut: tout.addr, native: !!tin.native, account, slippageBps };
  if (q.src === 'KyberSwap') {
    const res = await (await fetch(`${KYBER_API}/route/build`, { method: 'POST', headers: { ...H, 'Content-Type': 'application/json' }, signal: timeout(10000),
      body: JSON.stringify({ routeSummary: q.rs, sender: account, recipient: account, slippageTolerance: slippageBps, deadline: Math.floor(Date.now() / 1000) + 600, source: CLIENT_ID }) })).json();
    const d = res.data;
    if (res.code !== 0 || !d) throw new Error(res.message || 'build failed');
    if (!eq(d.routerAddress, KYBER_ROUTER) || BigInt(d.amountIn) !== amt) throw new Error('route changed — aborted');
    verifyCalldata(d, amt, { ...ctx, quoteOut: BigInt(q.rs.amountOut) });
    return { src: q.src, to: KYBER_ROUTER, data: d.data, value: tin.native ? amt : 0n, out: BigInt(d.amountOut) };
  }
  if (q.src !== 'LI.FI') throw new Error('unknown route source');
  const j = await lifiFetch(tin, tout, amt, slippageBps, account);   // quote + tx in one call → always fresh
  // security review F2: LI.FI's own estimate can't set its own floor alone. The fresh estimate must stay within 0.5% of
  // the quote that was ranked, and when Kyber also quoted, LI.FI's min out must be at least Kyber's out minus slippage
  // minus 1% (so LI.FI stays a fallback when the Kyber build fails, but a forged response can leak at most ~1% vs Kyber).
  const fresh = BigInt(j.estimate.toAmount);
  if (fresh * 10000n < q.out * 9950n) throw new Error('route changed — aborted');
  const ref = q.refOut ? q.refOut * (10000n - REF_TOLERANCE_BPS) / 10000n : 0n;
  const quoteOut = ref > fresh ? ref : fresh;
  verifyLifi(j, amt, { ...ctx, nativeOut: !!tout.native, quoteOut, knownTokens: KNOWN_TOKENS });
  return { src: q.src, to: LIFI_DIAMOND, data: j.transactionRequest.data, value: BigInt(j.transactionRequest.value || 0), out: BigInt(j.estimate.toAmount) };
}
