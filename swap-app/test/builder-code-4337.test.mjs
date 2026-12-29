// Builder Code placement for EVERY wallet type (base-docs builder-codes/for-app-developers "Verify
// Attribution": the suffix must be the LAST bytes of the tx input (EOA) or of the UserOperation callData (ERC-4337)).
// Runs the real wallet.js sendRaw against mock wallets (test/spec-wallet.mjs) and decodes with ox Attribution.fromData.
//   node --test test/builder-code-4337.test.mjs     (offline)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Attribution } from 'ox/erc8021';
import { decodeFunctionData, encodeFunctionData, erc20Abi } from 'viem';
import { sendRaw, SITE_SUFFIX, isUnsupported } from '../src/wallet.js';
import { ROUTER_ABI } from '../src/verify.js';
import { KYBER_ROUTER } from '../src/routes.js';
import { eoaWallet, smartWallet, EXECUTE_BATCH_ABI } from './spec-wallet.mjs';

const ME = '0x1111111111111111111111111111111111111111';
const SUF = SITE_SUFFIX.slice(2).toLowerCase();
const endsWithSuffix = (hex) => hex.toLowerCase().endsWith(SUF);
const count = (hex) => hex.toLowerCase().split(SUF).length - 1;
// a router `swap` call shaped like a real Kyber build (selector + ABI args are what matter here)
const swapData = encodeFunctionData({ abi: erc20Abi, functionName: 'transfer', args: [ME, 1n] });

test('(a) EOA: suffix is the last bytes of the tx input, decodes to bc_ofkgcsgc, appended once', async () => {
  const { sent, wallet } = eoaWallet(ME);
  const r = await sendRaw({ to: KYBER_ROUTER, data: swapData, value: 5n, gas: 300000n }, wallet, { smart: false });
  assert.equal(r.viaCalls, false);
  const input = sent[0].data;
  assert.ok(endsWithSuffix(input)); assert.equal(count(input), 1);
  assert.deepEqual(Attribution.fromData(input).codes, ['bc_ofkgcsgc']);
  assert.equal(decodeFunctionData({ abi: erc20Abi, data: input }).functionName, 'transfer');   // call still parses
  assert.equal(BigInt(sent[0].gas), 300000n);
});

test('(b) smart wallet: wallet_sendCalls with the dataSuffix capability → suffix is the last bytes of the userOp callData', async () => {
  const sw = smartWallet(ME);
  const r = await sendRaw({ to: KYBER_ROUTER, data: swapData, value: 7n, gas: 300000n }, sw.wallet);   // kind base_account → smart
  assert.equal(r.viaCalls, true); assert.equal(r.hash, '0x' + 'ab'.repeat(32));
  assert.equal(sw.sentTx.length, 0, 'no eth_sendTransaction');
  const cd = sw.userOps[0].callData;
  assert.ok(endsWithSuffix(cd), 'suffix at the END of userOp.callData');
  assert.equal(count(cd), 1, 'appended exactly once (inner call carries no suffix)');
  assert.deepEqual(Attribution.fromData(cd).codes, ['bc_ofkgcsgc']);
  const inner = decodeFunctionData({ abi: EXECUTE_BATCH_ABI, data: cd }).args[0][1];
  assert.equal(inner.target, KYBER_ROUTER); assert.equal(inner.value, 7n); assert.equal(inner.data, swapData);   // the swap itself is untouched
  const all = decodeFunctionData({ abi: EXECUTE_BATCH_ABI, data: cd }).args[0];
  assert.equal(all.length, 2, 'gas floor first, then the swap (13.12)');
  assert.equal(all[0].target.toLowerCase(), '0xb3d1decacf97c1b6892c84b4f1d927ec150a7220'); assert.equal(all[0].value, 0n);
  assert.equal(BigInt(all[0].data), 300000n * 85n / 100n, 'floor = swap gas x0.85');
});

test('(b1) gas floor only before router swaps: an approval goes alone', async () => {
  const sw = smartWallet(ME);
  await sendRaw({ to: '0xb20000000000000000000016e38FD364d271Ba28', data: '0x095ea7b3' + '00'.repeat(64), value: 0n }, sw.wallet);
  assert.equal(decodeFunctionData({ abi: EXECUTE_BATCH_ABI, data: sw.userOps[0].callData }).args[0].length, 1);
});

test('(b2) smart wallet adds its own code next to ours → Base still decodes bc_ofkgcsgc', async () => {
  const sw = smartWallet(ME, { mode: 'walletCode' });
  await sendRaw({ to: KYBER_ROUTER, data: swapData }, sw.wallet);
  const cd = sw.userOps[0].callData;
  assert.ok(endsWithSuffix(cd));
  assert.ok(Attribution.fromData(cd).codes.includes('bc_ofkgcsgc'));
});

test('(c) wallet without the capability (5700) → falls back to today: suffix appended to the calldata, one prompt', async () => {
  const sw = smartWallet(ME, { mode: 'noCapability' });
  const r = await sendRaw({ to: KYBER_ROUTER, data: swapData, gas: 300000n }, sw.wallet);
  assert.equal(r.viaCalls, false);
  assert.equal(sw.userOps.length, 0); assert.equal(sw.sentTx.length, 1);
  assert.ok(endsWithSuffix(sw.sentTx[0].data)); assert.equal(sw.sentTx[0].gas, undefined);   // smart → gas left to the wallet
});

test('(c2) wallet without wallet_sendCalls at all (-32601) → same fallback', async () => {
  const { sent, wallet } = eoaWallet(ME, 'coinbase_wallet');   // smart kind, but provider only knows eth_sendTransaction
  const r = await sendRaw({ to: KYBER_ROUTER, data: swapData }, wallet);
  assert.equal(r.viaCalls, false); assert.ok(endsWithSuffix(sent[0].data));
});

test('(d) user rejects in the wallet → error, NO second prompt', async () => {
  const sw = smartWallet(ME, { mode: 'reject' });
  await assert.rejects(sendRaw({ to: KYBER_ROUTER, data: swapData }, sw.wallet));
  assert.equal(sw.sentTx.length, 0);
});

test('(e) userOp fails onchain → "transaction reverted" (callsStatus, not the outer receipt)', async () => {
  const sw = smartWallet(ME, { mode: 'revert' });
  await assert.rejects(sendRaw({ to: KYBER_ROUTER, data: swapData }, sw.wallet), /reverted/);
});

test('approve from a smart wallet goes the same way (suffix at the end of the userOp)', async () => {
  const sw = smartWallet(ME, { kind: 'coinbase_wallet' });
  await sendRaw({ to: '0xb20000000000000000000016e38FD364d271Ba28', data: encodeFunctionData({ abi: erc20Abi, functionName: 'approve', args: [KYBER_ROUTER, 5n] }) }, sw.wallet);
  assert.deepEqual(Attribution.fromData(sw.userOps[0].callData).codes, ['bc_ofkgcsgc']);
});

test('isUnsupported: only capability/method errors fall back, never a user rejection', () => {
  assert.equal(isUnsupported({ code: 5700 }), true);
  assert.equal(isUnsupported({ code: -32601 }), true);
  assert.equal(isUnsupported({ message: 'wallet_sendCalls is not supported' }), true);
  assert.equal(isUnsupported({ code: 4001, message: 'not supported' }), false);
  assert.equal(isUnsupported({ message: 'x', cause: { code: 4001 } }), false);
  assert.equal(isUnsupported({ message: 'insufficient funds' }), false);
  assert.equal(isUnsupported(null), false);
});

test('smart wallet revert is flagged smartRevert (swap zone retries once on it)', async () => {
  const w = smartWallet('0x4c91D3BEd372C11795b9Ce9a9017dFE447Bf050a', { mode: 'revert' });
  await assert.rejects(sendRaw({ to: KYBER_ROUTER, data: swapData }, w.wallet),
    (e) => e.message === 'transaction reverted' && e.smartRevert === true);
});

test('(b3) smart swap without a simulated gas → no floor, plain swap', async () => {
  const sw = smartWallet(ME);
  await sendRaw({ to: KYBER_ROUTER, data: swapData, value: 1n }, sw.wallet);
  assert.equal(decodeFunctionData({ abi: EXECUTE_BATCH_ABI, data: sw.userOps[0].callData }).args[0].length, 1);
});
