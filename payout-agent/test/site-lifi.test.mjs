// LI.FI as a site route (02.12): the swap zone now uses KyberSwap + LI.FI. A site trade through the LI.FI Diamond must be
// recognised exactly like a Kyber one (router + bc_ofkgcsgc), for EOAs and smart wallets; a LI.FI trade WITHOUT our code
// (e.g. made on another LI.FI front-end) is not a site trade. Calldata = the GenericSwapFacetV3 shape live quotes return
// (encoded with the site's own LIFI_ABI), sent through the site's real send path. Offline.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { encodeFunctionData, concatHex } from 'viem';
import { siteCheck, SITE_ROUTERS, SITE_SUFFIX } from '../lib/site.mjs';
import { LIFI_ABI, LIFI_DIAMOND } from '../../swap-app/src/verify.js';
import { sendRaw } from '../../swap-app/src/wallet.js';
import { smartWallet, eoaWallet, bundleTx } from '../../swap-app/test/spec-wallet.mjs';

const TRADER = '0x4c91D3BEd372C11795b9Ce9a9017dFE447Bf050a', OTHER = '0x2222222222222222222222222222222222222222';
const USDC = '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913', SVAG = '0xb200000000000000000000c6BFaaf26aAd50f901';
const FEE_FWD = '0xDe2b920506EE931a6A2ABDF566526220214FBbAE', DEX = '0xC87De04e2EC1F4282dFF2933A2D58199f688fC3d';
const step = (callTo, a, b, amt, dep) => ({ callTo, approveTo: callTo, sendingAssetId: a, receivingAssetId: b, fromAmount: amt, callData: '0x3f0bde25' + '00'.repeat(64), requiresDeposit: dep });
const lifiData = (receiver) => encodeFunctionData({ abi: LIFI_ABI, functionName: 'swapTokensMultipleV3ERC20ToERC20',
  args: ['0x' + '12'.repeat(32), 'svagbot', '0x0000000000000000000000000000000000000000', receiver, 1000n,
    [step(FEE_FWD, USDC, USDC, 5000000n, true), step(DEX, USDC, SVAG, 4987500n, false)]] });

test('LI.FI Diamond is a pinned site router (Kyber and OpenOcean kept)', () => {
  assert.ok(SITE_ROUTERS.includes(LIFI_DIAMOND.toLowerCase()));
  assert.equal(SITE_ROUTERS.length, 3);
});
test('EOA via LI.FI: Diamond + our code at the end = site; no code = not site', async () => {
  const { sent, wallet } = eoaWallet(TRADER);
  await sendRaw({ to: LIFI_DIAMOND, data: lifiData(TRADER) }, wallet, { smart: false });
  assert.deepEqual(siteCheck({ to: LIFI_DIAMOND, input: sent[0].data }), { site: true, why: 'router+code', codes: ['bc_ofkgcsgc'] });
  assert.equal(siteCheck({ to: LIFI_DIAMOND, input: lifiData(TRADER) }).why, 'router-no-code');
});
test('smart wallet via LI.FI (wallet_sendCalls dataSuffix → end of userOp callData) = site, only for the trader', async () => {
  const sw = smartWallet(TRADER);
  await sendRaw({ to: LIFI_DIAMOND, data: lifiData(TRADER) }, sw.wallet);
  assert.ok(sw.userOps[0].callData.toLowerCase().endsWith(SITE_SUFFIX));
  const tx = bundleTx(sw.userOps);
  assert.equal(siteCheck(tx, { trader: TRADER }).site, true);
  assert.equal(siteCheck(tx, { trader: OTHER }).site, false);
});
test('smart wallet via LI.FI, old format (suffix inside the inner call) = site', () => {
  const execBatch = [{ type: 'function', name: 'executeBatch', stateMutability: 'payable', outputs: [], inputs: [{ name: 'calls', type: 'tuple[]', components: [{ name: 'target', type: 'address' }, { name: 'value', type: 'uint256' }, { name: 'data', type: 'bytes' }] }] }];
  const cd = encodeFunctionData({ abi: execBatch, functionName: 'executeBatch', args: [[{ target: LIFI_DIAMOND, value: 0n, data: concatHex([lifiData(TRADER), '0x' + SITE_SUFFIX]) }]] });
  const op = { sender: TRADER, nonce: 0n, initCode: '0x', callData: cd, callGasLimit: 1n, verificationGasLimit: 1n, preVerificationGas: 1n, maxFeePerGas: 1n, maxPriorityFeePerGas: 1n, paymasterAndData: '0x', signature: '0x' };
  assert.equal(siteCheck(bundleTx([op]), { trader: TRADER }).site, true);
});
