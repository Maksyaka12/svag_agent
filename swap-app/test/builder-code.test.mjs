// Proof: every tx the site sends through a Privy-connected external wallet carries the site Builder Code.
// Runs the real wallet.js send path (sendRaw → viem → the wallet's EIP-1193 provider) against a mock provider that
// records eth_sendTransaction, then decodes the captured calldata with ox Attribution (ERC-8021).
//   node --test test/builder-code.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Attribution } from 'ox/erc8021';
import { decodeFunctionData, encodeFunctionData, erc20Abi } from 'viem';
import { sendRaw, SITE_SUFFIX } from '../src/wallet.js';
import { ROUTER_ABI } from '../src/verify.js';

const ME = '0x1111111111111111111111111111111111111111';
function mockWallet(kind) {
  const sent = [];
  return { sent, wallet: { address: ME, walletClientType: kind, chainId: 'eip155:8453', switchChain: async () => {},
    getEthereumProvider: async () => ({ request: async ({ method, params }) => {
      if (method === 'eth_chainId') return '0x2105';
      if (method === 'eth_sendTransaction') { sent.push(params[0]); return '0x' + 'ab'.repeat(32); }
      throw Object.assign(new Error('Method not found: ' + method), { code: -32601 });   // like a wallet without wallet_sendCalls → today's path
    } }) } };
}
const decode = (data) => Attribution.fromData(data);

test('external wallet: swap calldata from a live Kyber build ends with bc_ofkgcsgc and still decodes', async () => {
  const K = 'https://aggregator-api.kyberswap.com/base/api/v1', H = { 'x-client-id': 'svagbot' };
  const r = await (await fetch(`${K}/routes?tokenIn=0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE&tokenOut=0xb200000000000000000000c6BFaaf26aAd50f901&amountIn=1000000000000000`, { headers: H })).json();
  const b = await (await fetch(`${K}/route/build`, { method: 'POST', headers: { ...H, 'content-type': 'application/json' },
    body: JSON.stringify({ routeSummary: r.data.routeSummary, sender: ME, recipient: ME, slippageTolerance: 250, deadline: Math.floor(Date.now() / 1000) + 600, source: 'svagbot' }) })).json();
  const { sent, wallet } = mockWallet('rabby_wallet');
  await sendRaw({ to: b.data.routerAddress, data: b.data.data, value: 1000000000000000n, gas: 900000n }, wallet);
  const tx = sent[0];
  assert.ok(tx.data.toLowerCase().endsWith(SITE_SUFFIX.slice(2).toLowerCase()), 'suffix at the end');
  assert.deepEqual(decode(tx.data).codes, ['bc_ofkgcsgc']);
  assert.equal(decodeFunctionData({ abi: ROUTER_ABI, data: tx.data }).functionName, 'swap');  // router still parses it
  assert.equal(BigInt(tx.gas), 900000n);                                                      // gas buffer passed for EOAs
  console.log('  captured tx data tail:', tx.data.slice(-74), '→', JSON.stringify(decode(tx.data)));
});
test('external smart wallet (Base Account): suffix present, gas left to the wallet', async () => {
  const { sent, wallet } = mockWallet('base_account');
  await sendRaw({ to: '0xb20000000000000000000016e38FD364d271Ba28', data: encodeFunctionData({ abi: erc20Abi, functionName: 'approve', args: [ME, 5n] }), gas: 80000n }, wallet);
  assert.deepEqual(decode(sent[0].data).codes, ['bc_ofkgcsgc']);
  assert.equal(sent[0].gas, undefined);
});
test('external EOA wallet (MetaMask): approve tx carries the suffix', async () => {
  const { sent, wallet } = mockWallet('metamask');
  await sendRaw({ to: '0xb200000000000000000000c6BFaaf26aAd50f901', data: encodeFunctionData({ abi: erc20Abi, functionName: 'approve', args: [ME, 1n] }) }, wallet);
  assert.deepEqual(decode(sent[0].data).codes, ['bc_ofkgcsgc']);
  assert.equal(decodeFunctionData({ abi: erc20Abi, data: sent[0].data }).functionName, 'approve');
});
