// 25.12: dev buy on Clanker for EVERY pair, stocks too. Clanker's SDK only knows ETH and USDC, but its on-chain buy
// contract takes any route of up to 4 hops through Uniswap v3, PancakeSwap v3 and Aerodrome pools. We find the pools on chain,
// try the whole launch + buy with each route on live Base (nothing signed) and keep the one that buys the most tokens.
import { encodeAbiParameters, parseAbi, parseAbiItem, decodeEventLog, encodeFunctionData } from 'viem';
import { TaxRWAERC20LaunchpadFactory_abi } from 'clanker-sdk/v5';

const ZERO = '0x0000000000000000000000000000000000000000', USDC = '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913';
const eq = (a, b) => String(a).toLowerCase() === String(b).toLowerCase();
const ROUTE = [{ type: 'tuple[]', components: [['swapType', 'uint8'], ['tokenIn', 'address'], ['tokenOut', 'address'], ['poolAddress', 'address'], ['fee', 'uint24'], ['tickSpacing', 'int24'], ['hooks', 'address'], ['hookData', 'bytes']].map(([name, type]) => ({ name, type })) }];
const ADAPTER = parseAbi(['function wrappedNative() view returns (address)', 'function uniswapV3Factory() view returns (address)', 'function pancakeV3Factory() view returns (address)', 'function aerodromeFactoryCount() view returns (uint256)', 'function aerodromeFactory(uint256) view returns (address)']);
const V3 = parseAbi(['function getPool(address,address,uint24) view returns (address)']), CL = parseAbi(['function getPool(address,address,int24) view returns (address)', 'function tickSpacings() view returns (int24[])']);
const POOL = parseAbi(['function liquidity() view returns (uint128)', 'function balanceOf(address) view returns (uint256)']), TRANSFER = parseAbiItem('event Transfer(address indexed from, address indexed to, uint256 value)');
const V3_FEES = [[100, 500, 3000, 10000], [100, 500, 2500, 10000]];   // Uniswap · PancakeSwap
/** an error the person can act on: the bot says it in plain words, nothing is retried and nothing is signed */
export const tell = (msg) => Object.assign(new Error(msg), { tell: msg });

/** KyberSwap's price for the same ETH → pair swap, only to compare with */
export async function fairOut(tokenOut, amountIn, fetchImpl = fetch) {
  const j = await (await fetchImpl(`https://aggregator-api.kyberswap.com/base/api/v1/routes?tokenIn=0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE&tokenOut=${tokenOut}&amountIn=${amountIn}`, { headers: { 'x-client-id': 'svagbot' }, signal: AbortSignal.timeout(10_000) })).json();
  return BigInt(j.data?.routeSummary?.amountOut || 0);
}
/** every pool the buy contract accepts between `mid` and the pair asset, deepest first (by how much `mid` is in it) */
export async function pools(pub, { adapter, mids, quote }) {
  const read = (address, abi, functionName, args = []) => ({ address, abi, functionName, args }), A = (f, a) => read(adapter, ADAPTER, f, a);
  const [uni, cake, n] = await pub.multicall({ contracts: [A('uniswapV3Factory'), A('pancakeV3Factory'), A('aerodromeFactoryCount')], allowFailure: false });
  const aero = await pub.multicall({ contracts: Array.from({ length: Number(n) }, (_, i) => A('aerodromeFactory', [BigInt(i)])), allowFailure: false });
  const spacings = await pub.multicall({ contracts: aero.map((f) => read(f, CL, 'tickSpacings')), allowFailure: false });
  const ask = mids.flatMap((mid) => [...[uni, cake].flatMap((f, k) => (eq(f, ZERO) ? [] : V3_FEES[k].map((fee) => ({ mid, type: 1, fee, tickSpacing: 0, call: read(f, V3, 'getPool', [mid, quote, fee]) })))),
    ...aero.flatMap((f, k) => spacings[k].map((t) => ({ mid, type: 4, fee: 0, tickSpacing: t, call: read(f, CL, 'getPool', [mid, quote, t]) })))]);
  const found = (await pub.multicall({ contracts: ask.map((a) => a.call) })).map((r, i) => ({ ...ask[i], pool: r.result })).filter((a) => a.pool && !eq(a.pool, ZERO));
  const info = await pub.multicall({ contracts: found.flatMap((a) => [read(a.pool, POOL, 'liquidity'), read(a.mid, POOL, 'balanceOf', [a.pool])]) });
  return found.map((a, i) => ({ ...a, liquidity: info[2 * i].result || 0n, depth: info[2 * i + 1].result || 0n })).filter((a) => a.liquidity > 0n && a.depth > 0n).sort((a, b) => (b.depth > a.depth ? 1 : -1));
}
/** the SDK's buildBuyRoute for any pair except ETH and USDC (it has its own for those). `note` receives what was chosen. */
export function anyPairRoute(pub, { factory, fair = fairOut, note = () => {}, minShare = 90n, stateOverrides } = {}) {
  return async ({ caller, token, hook, adapter, tickSpacing, launchParams, amountIn }) => {
    const quote = launchParams.quoteToken, weth = await pub.readContract({ address: adapter, abi: ADAPTER, functionName: 'wrappedNative' });
    const hop = (swapType, tokenIn, tokenOut, poolAddress, fee, spacing, hooks = ZERO) => ({ swapType, tokenIn, tokenOut, poolAddress, fee, tickSpacing: spacing, hooks, hookData: '0x' }), last = hop(2, quote, token, ZERO, 0, tickSpacing, hook);
    let routes;
    if (eq(quote, weth)) throw tell('a dev buy does not work with this pair on Clanker: launch without it, or pair with ETH');
    const all = await pools(pub, { adapter, mids: [weth, USDC], quote }), of = (m) => all.filter((p) => eq(p.mid, m)).slice(0, 3), leg = (p) => hop(p.type, p.mid, quote, p.pool, p.fee, p.tickSpacing);
    routes = of(weth).map((p) => ({ p, hops: [leg(p), last] }));
    if (of(USDC).length) {
      const uni = await pub.readContract({ address: adapter, abi: ADAPTER, functionName: 'uniswapV3Factory' }), stable = await pub.readContract({ address: uni, abi: V3, functionName: 'getPool', args: [weth, USDC, 500] });
      routes.push(...of(USDC).map((p) => ({ p, hops: [hop(1, weth, USDC, stable, 500, 0), leg(p), last] })));
    }
    const none = tell('no pool can turn ETH into this pair asset inside a Clanker launch right now: launch without a dev buy and buy after');
    if (!routes.length) throw none;
    const value = amountIn + await pub.readContract({ address: factory, abi: TaxRWAERC20LaunchpadFactory_abi, functionName: 'nativeLaunchFee' });
    const [expected, ...tried] = await Promise.all([fair(quote, amountIn).catch(() => 0n), ...routes.map(async (r) => {
      const routeData = encodeAbiParameters(ROUTE, [r.hops]), data = encodeFunctionData({ abi: TaxRWAERC20LaunchpadFactory_abi, functionName: 'createLaunchAndBuy', args: [launchParams, { fundingToken: ZERO, amountIn, minAmountOut: 1n, routeData }] });
      const [b] = await pub.simulateBlocks({ blocks: [{ calls: [{ account: caller, to: factory, data, value }], ...(stateOverrides ? { stateOverrides } : {}) }] }), c = b.calls[0];
      if (c.status !== 'success') return null;
      let got = 0n, out = 0n;   // the pair asset that came out of the outside pool · launch tokens bought
      for (const l of c.logs || []) { try { const { args } = decodeEventLog({ abi: [TRANSFER], topics: l.topics, data: l.data }); if (eq(l.address, quote) && eq(args.from, r.p.pool)) got += args.value; if (eq(l.address, token) && eq(args.to, caller)) out += args.value; } catch {} }
      return got && out ? { ...r, routeData, got, out } : null;
    })]);
    const best = tried.filter(Boolean).sort((a, b) => (b.out > a.out ? 1 : -1))[0];
    if (!best) throw none;
    if (!expected) throw new Error('no market price to compare the dev buy with');   // tried again, then reported
    // the pools the contract may use can be thin while the real liquidity is elsewhere: never let someone lose over 10% on that
    if (best.got * 100n < expected * minShare) throw tell('this dev buy would lose more than 10% on the way into the pair asset (thin pools): make it smaller, or launch without it and buy after');
    note({ pool: best.p.pool, hops: best.hops.length, got: best.got, expected, out: best.out, tried: routes.length });
    return best.routeData;
  };
}
