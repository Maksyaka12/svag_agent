// S1 (security review): decode the KyberSwap router calldata returned by /route/build and verify it BEFORE signing.
// MetaAggregationRouterV2.swap(SwapExecutionParams) — selector 0xe21fd0e9 (checked 26.11 against live build calldata).
// The router itself enforces that dstReceiver gets ≥ minReturnAmount, so checking these fields bounds what can happen.
import { decodeFunctionData, parseAbi } from 'viem';

export const SWAP_SELECTOR = '0xe21fd0e9';
export const ROUTER_ABI = [{ type: 'function', name: 'swap', stateMutability: 'payable', inputs: [{ name: 'execution', type: 'tuple', components: [
  { name: 'callTarget', type: 'address' }, { name: 'approveTarget', type: 'address' }, { name: 'targetData', type: 'bytes' },
  { name: 'desc', type: 'tuple', components: [
    { name: 'srcToken', type: 'address' }, { name: 'dstToken', type: 'address' }, { name: 'srcReceivers', type: 'address[]' },
    { name: 'srcAmounts', type: 'uint256[]' }, { name: 'feeReceivers', type: 'address[]' }, { name: 'feeAmounts', type: 'uint256[]' },
    { name: 'dstReceiver', type: 'address' }, { name: 'amount', type: 'uint256' }, { name: 'minReturnAmount', type: 'uint256' },
    { name: 'flags', type: 'uint256' }, { name: 'permit', type: 'bytes' }] },
  { name: 'clientData', type: 'bytes' }] }], outputs: [{ type: 'uint256' }] }];
export const MIN_RETURN_TOLERANCE_BPS = 5n; // rounding / build re-quote noise allowed below quote × (1 − slippage)

const eq = (a, b) => !!a && !!b && a.toLowerCase() === b.toLowerCase();

/**
 * @param d    /route/build `data` object ({ data, transactionValue, ... })
 * @param amt  amount in the user chose (bigint, base units)
 * @param ctx  { tokenIn, tokenOut, native (bool), account, quoteOut (bigint), slippageBps (number) }
 * @returns decoded { dstReceiver, minReturn } — throws if anything doesn't match
 */
export function verifyCalldata(d, amt, ctx) {
  const fail = (m) => { throw new Error('safety check failed: ' + m + ' — not signed'); };
  if (!d || typeof d.data !== 'string' || !d.data.toLowerCase().startsWith(SWAP_SELECTOR)) fail('unknown router function');
  let x;
  try { x = decodeFunctionData({ abi: ROUTER_ABI, data: d.data }).args[0].desc; } catch (e) { fail('calldata does not decode'); }
  if (!eq(x.srcToken, ctx.tokenIn)) fail('token in mismatch');
  if (!eq(x.dstToken, ctx.tokenOut)) fail('token out mismatch');
  if (!ctx.account || !eq(x.dstReceiver, ctx.account)) fail('recipient is not your wallet');
  if (x.amount !== amt) fail('amount in mismatch');
  if (x.srcAmounts.reduce((s, v) => s + v, 0n) > amt) fail('spends more than amount in');
  if (x.feeReceivers.length || x.feeAmounts.some((v) => v > 0n)) fail('unexpected fee receiver');
  if (!ctx.quoteOut) fail('no quote');
  const floor = ctx.quoteOut * BigInt(10000 - ctx.slippageBps) / 10000n * (10000n - MIN_RETURN_TOLERANCE_BPS) / 10000n;
  if (x.minReturnAmount < floor) fail('min return below your slippage — price moved, re-quote');
  if (x.minReturnAmount > ctx.quoteOut) fail('min return above quote');
  const value = BigInt(d.transactionValue || 0);
  if (ctx.native ? value !== amt : value !== 0n) fail('ETH value mismatch');
  return { dstReceiver: x.dstReceiver, minReturn: x.minReturnAmount };
}

// ---- LI.FI Diamond (Base 0x1231DEB6f5749EF6cE6943a275A1D3E7486F4EaE) ----
// Pinned from LI.FI's official deployments (github.com/lifinance/contracts deployments/base.json "LiFiDiamond";
// docs.li.fi/smart-contracts/deployments-contract-addresses), checked 02.12 — never taken from the API.
// Same-chain swaps use GenericSwapFacetV3: swapTokens{Single,Multiple}V3{ERC20ToERC20,ERC20ToNative,NativeToERC20}
// (bytes32 txId, string integrator, string referrer, address receiver, uint256 minAmountOut, SwapData | SwapData[]).
// The facet sends the output to `receiver` and reverts if it is below `minAmountOut`, so checking these fields bounds the
// outcome. Step 0 of a live route is LI.FI's own fee step (FeeForwarder, same asset in/out, 0.25% "LIFI Fixed Fee").
export const LIFI_DIAMOND = '0x1231DEB6f5749EF6cE6943a275A1D3E7486F4EaE';
export const LIFI_FEE_CONTRACTS = ['0xDe2b920506EE931a6A2ABDF566526220214FBbAE', '0x0A6d96E7f4D7b96CFE42185DF61E64d255c12DFf']; // FeeForwarder, FeeCollector (deployments/base.json)
export const LIFI_MAX_FEE_BPS = 25n;      // LI.FI's fixed service fee; we add NO integrator fee, so anything above is rejected
export const LIFI_INTEGRATOR = 'svagbot';
const SD = '(address callTo, address approveTo, address sendingAssetId, address receivingAssetId, uint256 fromAmount, bytes callData, bool requiresDeposit)';
const HEAD = 'bytes32 _transactionId, string _integrator, string _referrer, address _receiver, uint256 _minAmountOut';
export const LIFI_ABI = parseAbi([
  `function swapTokensMultipleV3ERC20ToERC20(${HEAD}, ${SD}[] _swapData)`, `function swapTokensMultipleV3ERC20ToNative(${HEAD}, ${SD}[] _swapData)`,
  `function swapTokensMultipleV3NativeToERC20(${HEAD}, ${SD}[] _swapData)`, `function swapTokensSingleV3ERC20ToERC20(${HEAD}, ${SD} _swapData)`,
  `function swapTokensSingleV3ERC20ToNative(${HEAD}, ${SD} _swapData)`, `function swapTokensSingleV3NativeToERC20(${HEAD}, ${SD} _swapData)`]);
const ZERO = '0x0000000000000000000000000000000000000000';
const lifiAsset = (t, native) => (native ? ZERO : t);

/**
 * S1 for a LI.FI /v1/quote response (quote + transactionRequest in one call).
 * @param q    the quote JSON ({ transactionRequest, estimate, action })
 * @param amt  amount in (bigint); ctx as verifyCalldata, plus nativeOut (bool)
 */
export function verifyLifi(q, amt, ctx) {
  const fail = (m) => { throw new Error('safety check failed: ' + m + ' — not signed'); };
  const tr = q && q.transactionRequest;
  if (!tr || typeof tr.data !== 'string') fail('no transaction');
  if (!eq(tr.to, LIFI_DIAMOND)) fail('not the LI.FI Diamond');
  if (!q.estimate || !eq(q.estimate.approvalAddress, LIFI_DIAMOND)) fail('approval spender is not the LI.FI Diamond');
  let d;
  try { d = decodeFunctionData({ abi: LIFI_ABI, data: tr.data }); } catch (e) { fail('unknown router function'); }
  const [, integrator, referrer, receiver, minOut, sd] = d.args;
  const steps = Array.isArray(sd) ? sd : [sd];
  const fn = d.functionName;
  if (ctx.native !== fn.endsWith('NativeToERC20') || !!ctx.nativeOut !== fn.endsWith('ERC20ToNative')) fail('function does not match the tokens');
  // 22.12.2026: LI.FI now leaves this label empty in the calldata. It is an event tag only (moves no funds; the fee check
  // below still rejects any integrator fee), so empty is fine; someone else's name is not.
  if (integrator !== LIFI_INTEGRATOR && integrator !== '') fail('unexpected integrator');
  if (referrer !== '' && referrer !== '0x' && !eq(referrer, ZERO)) fail('unexpected referrer');   // '0x' = LI.FI's empty value since 12.2026
  if (!ctx.account || !eq(receiver, ctx.account)) fail('recipient is not your wallet');
  if (!steps.length) fail('empty route');
  const tin = lifiAsset(ctx.tokenIn, ctx.native), tout = lifiAsset(ctx.tokenOut, ctx.nativeOut);
  if (!eq(steps[0].sendingAssetId, tin)) fail('token in mismatch');
  if (!eq(steps[steps.length - 1].receivingAssetId, tout)) fail('token out mismatch');
  if (steps[0].fromAmount !== amt) fail('amount in mismatch');
  // security review F1: the facet pulls fromAmount of sendingAssetId from the user for EVERY requiresDeposit step → only
  // step 0 may deposit (exactly amt of token in), and assets must chain step to step (no second asset pulled in)
  if (steps[0].requiresDeposit !== true) fail('route does not deposit your token');
  if (steps.slice(1).some((s) => s.requiresDeposit !== false)) fail('spends more than amount in');
  for (let i = 1; i < steps.length; i++) if (!eq(steps[i].sendingAssetId, steps[i - 1].receivingAssetId)) fail('route assets do not chain');
  const tokens = [ctx.tokenIn, ctx.tokenOut, ...(ctx.knownTokens || [])].filter((t) => t && !eq(t, ZERO));
  if (steps.some((s) => tokens.some((t) => eq(t, s.callTo) || eq(t, s.approveTo)))) fail('unexpected call target');
  // fee: only LI.FI's own fee contracts, only as the first step, same asset in/out, at most 0.25% of the amount
  steps.forEach((s, i) => { if (LIFI_FEE_CONTRACTS.some((f) => eq(f, s.callTo) || eq(f, s.approveTo)) && i !== 0) fail('unexpected fee step'); });
  if (LIFI_FEE_CONTRACTS.some((f) => eq(f, steps[0].callTo))) {
    if (!eq(steps[0].sendingAssetId, steps[0].receivingAssetId) || steps.length < 2) fail('unexpected fee step');
    if (steps[1].fromAmount * 10000n < amt * (10000n - LIFI_MAX_FEE_BPS)) fail('fee above LI.FI 0.25%');
  }
  if (steps.some((s) => eq(s.callTo, ctx.account) || eq(s.callTo, LIFI_DIAMOND))) fail('unexpected call target');
  if (!ctx.quoteOut) fail('no quote');
  const floor = ctx.quoteOut * BigInt(10000 - ctx.slippageBps) / 10000n * (10000n - MIN_RETURN_TOLERANCE_BPS) / 10000n;
  if (minOut < floor) fail('min return below your slippage — price moved, re-quote');
  if (minOut > ctx.quoteOut) fail('min return above quote');
  const value = BigInt(tr.value || 0);
  if (ctx.native ? value !== amt : value !== 0n) fail('ETH value mismatch');
  return { dstReceiver: receiver, minReturn: minOut };
}
