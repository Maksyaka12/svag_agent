// S1 test against LIVE KyberSwap /route/build responses (read-only API calls; nothing signed or sent).
// node --test test/verify.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { verifyCalldata } from '../src/verify.js';

const K = 'https://aggregator-api.kyberswap.com/base/api/v1', H = { 'x-client-id': 'svagbot' };
const ME = '0x1111111111111111111111111111111111111111', OTHER = '0x2222222222222222222222222222222222222222';
const T = { ETH: '0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE', USDC: '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913',
  ANTc: '0xb20000000000000000000016e38FD364d271Ba28', SVAG: '0xb200000000000000000000c6BFaaf26aAd50f901' };

async function build(tin, tout, amt, { recipient = ME, slip = 100, extra = {}, routeQs = '' } = {}) {
  const r = await (await fetch(`${K}/routes?tokenIn=${tin}&tokenOut=${tout}&amountIn=${amt}${routeQs}`, { headers: H })).json();
  const b = await (await fetch(`${K}/route/build`, { method: 'POST', headers: { ...H, 'Content-Type': 'application/json' },
    body: JSON.stringify({ routeSummary: r.data.routeSummary, sender: ME, recipient, slippageTolerance: slip, deadline: Math.floor(Date.now() / 1000) + 1200, source: 'svagbot', ...extra }) })).json();
  if (b.code !== 0) throw new Error('build failed: ' + b.message);
  return { d: b.data, quoteOut: BigInt(r.data.routeSummary.amountOut) };
}
const ctx = (tin, tout, quoteOut, o = {}) => ({ tokenIn: tin, tokenOut: tout, native: tin === T.ETH, account: ME, quoteOut, slippageBps: 100, ...o });

const cases = [['ETH→SVAG', T.ETH, T.SVAG, 5000000000000000n], ['USDC→SVAG', T.USDC, T.SVAG, 10000000n], ['SVAG→ANTc', T.SVAG, T.ANTc, 100000n * 10n ** 18n]];
for (const [name, tin, tout, amt] of cases) {
  test(`valid build passes: ${name}`, async () => {
    const { d, quoteOut } = await build(tin, tout, amt);
    const v = verifyCalldata(d, amt, ctx(tin, tout, quoteOut));
    assert.equal(v.dstReceiver.toLowerCase(), ME);
  });
}

test('rejects: recipient is someone else', async () => {
  const { d, quoteOut } = await build(T.USDC, T.SVAG, 10000000n, { recipient: OTHER });
  assert.throws(() => verifyCalldata(d, 10000000n, ctx(T.USDC, T.SVAG, quoteOut)), /recipient is not your wallet/);
});
test('rejects: tokens differ from the UI', async () => {
  const { d, quoteOut } = await build(T.USDC, T.SVAG, 10000000n);
  assert.throws(() => verifyCalldata(d, 10000000n, ctx(T.ETH, T.SVAG, quoteOut)), /token in mismatch/);
  assert.throws(() => verifyCalldata(d, 10000000n, ctx(T.USDC, T.ANTc, quoteOut)), /token out mismatch/);
});
test('rejects: amount in differs', async () => {
  const { d, quoteOut } = await build(T.USDC, T.SVAG, 10000000n);
  assert.throws(() => verifyCalldata(d, 9000000n, ctx(T.USDC, T.SVAG, quoteOut)), /amount in mismatch/);
});
test('rejects: min return looser than the user slippage', async () => {
  const { d, quoteOut } = await build(T.USDC, T.SVAG, 10000000n, { slip: 500 }); // API built with 5%
  assert.throws(() => verifyCalldata(d, 10000000n, ctx(T.USDC, T.SVAG, quoteOut, { slippageBps: 100 })), /min return below/);
});
test('rejects: a fee receiver hidden in the calldata', async () => {
  const { d, quoteOut } = await build(T.USDC, T.SVAG, 10000000n, { routeQs: `&feeAmount=100&chargeFeeBy=currency_in&isInBps=true&feeReceiver=${OTHER}` });
  assert.throws(() => verifyCalldata(d, 10000000n, ctx(T.USDC, T.SVAG, quoteOut)), /fee receiver|spends more|amount in mismatch/);
});
test('rejects: ETH value mismatch / unknown function', async () => {
  const { d, quoteOut } = await build(T.ETH, T.SVAG, 5000000000000000n);
  assert.throws(() => verifyCalldata({ ...d, transactionValue: '1' }, 5000000000000000n, ctx(T.ETH, T.SVAG, quoteOut)), /ETH value mismatch/);
  assert.throws(() => verifyCalldata({ ...d, data: '0xdeadbeef' + d.data.slice(10) }, 5000000000000000n, ctx(T.ETH, T.SVAG, quoteOut)), /unknown router function/);
});

// ---- LI.FI (S1 for the second aggregator, live /v1/quote, read-only) ----
import { verifyLifi, LIFI_DIAMOND, LIFI_ABI } from '../src/verify.js';
import { encodeFunctionData } from 'viem';
const Z = '0x0000000000000000000000000000000000000000';
const lifiTok = (x) => (x === T.ETH ? Z : x);
// keyless li.quest is rate-limited per IP (429 "retry in 2 hours"): every live answer is cached under test/fixtures/lifi/
// and replayed when rate-limited; with no cached answer the test is SKIPPED (never counted as passed).
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs'; import { createHash } from 'node:crypto';   // 25.12: the whole query is the key (a cut name mixed up quotes that differ only in recipient or fee)
const LIFI_FX = new URL('./fixtures/lifi/', import.meta.url);
class RateLimited extends Error {}
async function lifi(tin, tout, amt, { to = ME, slip = 250, integrator = 'svagbot', extra = '' } = {}) {
  const qs = `fromChain=8453&toChain=8453&fromToken=${lifiTok(tin)}&toToken=${lifiTok(tout)}&fromAmount=${amt}&fromAddress=${ME}&toAddress=${to}&slippage=${slip / 10000}&integrator=${integrator}${extra}`;
  const file = new URL(createHash('sha256').update(qs).digest('hex').slice(0, 24) + '.json', LIFI_FX);
  const res = await fetch('https://li.quest/v1/quote?' + qs).catch(() => null);
  const j = res ? await res.json().catch(() => ({})) : {};
  if (j.transactionRequest) { mkdirSync(LIFI_FX, { recursive: true }); writeFileSync(file, JSON.stringify(j)); return j; }
  if ((!res || res.status === 429) && existsSync(file)) return JSON.parse(readFileSync(file, 'utf8'));
  if (!res || res.status === 429) throw new RateLimited('li.quest rate-limited and no cached answer');
  throw new Error('lifi: ' + JSON.stringify(j).slice(0, 200));
}
// wrap a LI.FI test: rate-limited with no cache → skip
const ltest = (name, fn) => test(name, async (t) => { try { await fn(t); } catch (e) { if (e instanceof RateLimited) return t.skip(e.message); throw e; } });
const lctx = (tin, tout, j, o = {}) => ({ tokenIn: tin, tokenOut: tout, native: tin === T.ETH, nativeOut: tout === T.ETH, account: ME, quoteOut: BigInt(j.estimate.toAmount), slippageBps: 250, ...o });
// re-encode a live tx with one field changed (to prove each check bites on real calldata)
function mutate(j, f) {
  const { decodeFunctionData } = require_viem;
  const d = decodeFunctionData({ abi: LIFI_ABI, data: j.transactionRequest.data });
  const args = [...d.args]; f(args);
  return { ...j, transactionRequest: { ...j.transactionRequest, data: encodeFunctionData({ abi: LIFI_ABI, functionName: d.functionName, args }) } };
}
import * as require_viem from 'viem';

for (const [name, tin, tout, amt] of [['ETH→SVAG', T.ETH, T.SVAG, 1000000000000000n], ['USDC→SVAG', T.USDC, T.SVAG, 5000000n], ['SVAG→ANTc', T.SVAG, T.ANTc, 100000n * 10n ** 18n], ['SVAG→ETH', T.SVAG, T.ETH, 100000n * 10n ** 18n]]) {
  ltest(`LI.FI: valid live quote passes (${name}), tx.to + approval = pinned Diamond`, async () => {
    const j = await lifi(tin, tout, amt);
    assert.equal(j.transactionRequest.to.toLowerCase(), LIFI_DIAMOND.toLowerCase());
    assert.equal(verifyLifi(j, amt, lctx(tin, tout, j)).dstReceiver.toLowerCase(), ME);
  });
}
ltest('LI.FI: rejects other recipient, wrong tokens, wrong amount, loose slippage, ETH value', async () => {
  const bad = await lifi(T.USDC, T.SVAG, 5000000n, { to: '0x8ba1f109551bd432803012645ac136ddd64dba72' });
  assert.throws(() => verifyLifi(bad, 5000000n, lctx(T.USDC, T.SVAG, bad)), /recipient is not your wallet/);
  const j = await lifi(T.USDC, T.SVAG, 5000000n);
  assert.throws(() => verifyLifi(j, 5000000n, lctx(T.ANTc, T.SVAG, j)), /token in mismatch/);
  assert.throws(() => verifyLifi(j, 5000000n, lctx(T.USDC, T.ANTc, j)), /token out mismatch/);
  assert.throws(() => verifyLifi(j, 4000000n, lctx(T.USDC, T.SVAG, j)), /amount in mismatch/);
  assert.throws(() => verifyLifi(j, 5000000n, lctx(T.USDC, T.SVAG, j, { native: true })), /function does not match/);
  const loose = await lifi(T.USDC, T.SVAG, 5000000n, { slip: 500 });
  assert.throws(() => verifyLifi(loose, 5000000n, lctx(T.USDC, T.SVAG, loose, { slippageBps: 100 })), /min return below/);
  const e = await lifi(T.ETH, T.SVAG, 1000000000000000n);
  assert.throws(() => verifyLifi({ ...e, transactionRequest: { ...e.transactionRequest, value: '0x1' } }, 1000000000000000n, lctx(T.ETH, T.SVAG, e)), /ETH value mismatch/);
});
ltest('LI.FI: rejects a non-pinned target / approval spender / unknown function / other integrator', async () => {
  const j = await lifi(T.USDC, T.SVAG, 5000000n), c = lctx(T.USDC, T.SVAG, j);
  assert.throws(() => verifyLifi({ ...j, transactionRequest: { ...j.transactionRequest, to: OTHER } }, 5000000n, c), /not the LI.FI Diamond/);
  assert.throws(() => verifyLifi({ ...j, estimate: { ...j.estimate, approvalAddress: OTHER } }, 5000000n, c), /approval spender/);
  assert.throws(() => verifyLifi({ ...j, transactionRequest: { ...j.transactionRequest, data: '0xdeadbeef' + j.transactionRequest.data.slice(10) } }, 5000000n, c), /unknown router function/);
  assert.throws(() => verifyLifi(mutate(j, (a) => { a[1] = 'someone'; }), 5000000n, c), /unexpected integrator/);
  verifyLifi(mutate(j, (a) => { a[1] = ''; }), 5000000n, c);          // LI.FI leaves the label empty since 12.2026
  verifyLifi(mutate(j, (a) => { a[1] = 'svagbot'; }), 5000000n, c);
  for (const r of ['', '0x', Z]) verifyLifi(mutate(j, (a) => { a[2] = r; }), 5000000n, c);
  assert.throws(() => verifyLifi(mutate(j, (a) => { a[2] = ME; }), 5000000n, c), /unexpected referrer/);
  assert.throws(() => verifyLifi(mutate(j, (a) => { a[3] = OTHER; }), 5000000n, c), /recipient is not your wallet/);
  assert.throws(() => verifyLifi(mutate(j, (a) => { a[4] = 1n; }), 5000000n, c), /min return below/);
});
ltest('LI.FI: an integrator fee on top of LI.FI 0.25% is rejected', async () => {
  const j = await lifi(T.USDC, T.SVAG, 5000000n, { extra: '&fee=0.01' }).catch(() => null);
  if (j) assert.throws(() => verifyLifi(j, 5000000n, lctx(T.USDC, T.SVAG, j)), /fee above|unexpected integrator|fee step/);
  // and the same check on a live fee-free quote with the fee step's output shrunk by 1%
  const k = await lifi(T.USDC, T.SVAG, 5000000n);
  assert.throws(() => verifyLifi(mutate(k, (a) => { const s = a[5].map((x) => ({ ...x })); s[1].fromAmount = 5000000n * 99n / 100n; a[5] = s; }), 5000000n, lctx(T.USDC, T.SVAG, k)), /fee above/);
});
// ---- security review 02.12 (F1 cross-asset deposit, F2 self-set floor) ----
import { buildTx } from '../src/routes.js';
const ANTC_ADDR = T.ANTc;
ltest('F1: a forged second deposit step (other token pulled from the user) is rejected', async () => {
  const j = await lifi(T.USDC, T.SVAG, 5000000n), c = lctx(T.USDC, T.SVAG, j);
  const evil = { callTo: '0xC87De04e2EC1F4282dFF2933A2D58199f688fC3d', approveTo: '0xC87De04e2EC1F4282dFF2933A2D58199f688fC3d',
    sendingAssetId: ANTC_ADDR, receivingAssetId: T.SVAG, fromAmount: 10n ** 16n, callData: '0x3f0bde25', requiresDeposit: true };
  assert.throws(() => verifyLifi(mutate(j, (a) => { a[5] = [...a[5], evil]; }), 5000000n, c), /spends more than amount in/);
  assert.throws(() => verifyLifi(mutate(j, (a) => { a[5] = [...a[5], { ...evil, requiresDeposit: false }]; }), 5000000n, c), /route assets do not chain/);
  assert.throws(() => verifyLifi(mutate(j, (a) => { a[5] = a[5].map((s, i) => (i === 0 ? { ...s, requiresDeposit: false } : s)); }), 5000000n, c), /does not deposit/);
  assert.throws(() => verifyLifi(mutate(j, (a) => { a[5] = a[5].map((s, i) => (i === 1 ? { ...s, callTo: T.USDC } : s)); }), 5000000n, c), /unexpected call target/);
});
ltest('F2: LI.FI build is held to the ranked quote and to Kyber\'s independent quote', async () => {
  const tin = { sym: 'USDC', addr: T.USDC, dec: 6 }, tout = { sym: 'SVAG', addr: T.SVAG, dec: 18 };
  const j = await lifi(T.USDC, T.SVAG, 5000000n), out = BigInt(j.estimate.toAmount);
  const ok = await buildTx({ src: 'LI.FI', out }, tin, tout, 5000000n, 250, ME);                // honest → passes
  assert.equal(ok.to.toLowerCase(), LIFI_DIAMOND.toLowerCase());
  await assert.rejects(buildTx({ src: 'LI.FI', out: out * 2n }, tin, tout, 5000000n, 250, ME), /route changed/);             // fresh far below the ranked quote
  await assert.rejects(buildTx({ src: 'LI.FI', out, refOut: out * 11n / 10n }, tin, tout, 5000000n, 250, ME), /min return below/);   // Kyber 10% better → rejected
  assert.ok(await buildTx({ src: 'LI.FI', out, refOut: out * 1005n / 1000n }, tin, tout, 5000000n, 250, ME));                        // Kyber 0.5% better → LI.FI still a valid fallback
});
