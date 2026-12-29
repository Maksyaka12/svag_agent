// Test helper: mock wallets driven through the REAL wallet.js send path (viem → EIP-1193 provider).
//  • eoaWallet: records eth_sendTransaction (tx.data = what lands in the tx input).
//  • smartWallet: behaves like a Coinbase Smart Wallet / Base Account implementing the base-docs
//    `specifications/builder-codes/for-wallet-developers` rules: wallet_sendCalls → userOp.callData =
//    executeBatch(calls) + capabilities.dataSuffix.value ("Append to userOp.callData (not the transaction-level calldata)"),
//    optionally with its own code prepended ("finalSuffix = walletSuffix + appSuffix") or with a capability-unaware reject.
import { encodeFunctionData, concatHex } from 'viem';
import { entryPoint06Abi, entryPoint06Address } from 'viem/account-abstraction';
import { Attribution } from 'ox/erc8021';

export const EXECUTE_BATCH_ABI = [{ type: 'function', name: 'executeBatch', stateMutability: 'payable', outputs: [],
  inputs: [{ name: 'calls', type: 'tuple[]', components: [{ name: 'target', type: 'address' }, { name: 'value', type: 'uint256' }, { name: 'data', type: 'bytes' }] }] }];
const HASH = '0x' + 'ab'.repeat(32);

export function eoaWallet(address, kind = 'metamask') {
  const sent = [];
  return { sent, wallet: { address, walletClientType: kind, chainId: 'eip155:8453', switchChain: async () => {},
    getEthereumProvider: async () => ({ request: async ({ method, params }) => {
      if (method === 'eth_chainId') return '0x2105';
      if (method === 'eth_sendTransaction') { sent.push(params[0]); return HASH; }
      throw Object.assign(new Error('Method not found: ' + method), { code: -32601 });
    } }) } };
}

// mode: 'spec' (appends capability suffix) | 'walletCode' (prepends its own code too) | 'noCapability' (5700 reject) |
//       'reject' (user rejects, 4001) | 'revert' (userOp fails onchain)
export function smartWallet(address, { kind = 'base_account', mode = 'spec', walletCode = 'cbwallet' } = {}) {
  const userOps = [], sentTx = [], requests = [];
  return { userOps, sentTx, requests, wallet: { address, walletClientType: kind, chainId: 'eip155:8453', switchChain: async () => {},
    getEthereumProvider: async () => ({ request: async ({ method, params }) => {
      requests.push(method);
      if (method === 'eth_chainId') return '0x2105';
      if (method === 'wallet_sendCalls') {
        const req = params[0], cap = req.capabilities && req.capabilities.dataSuffix;
        if (mode === 'reject') throw Object.assign(new Error('User rejected the request.'), { code: 4001 });
        if (mode === 'noCapability' && cap && !cap.optional) throw Object.assign(new Error('Unsupported non-optional capability: dataSuffix'), { code: 5700 });
        const calls = req.calls.map((c) => ({ target: c.to, value: BigInt(c.value || 0), data: c.data || '0x' }));
        let callData = encodeFunctionData({ abi: EXECUTE_BATCH_ABI, functionName: 'executeBatch', args: [calls] });
        if (cap && mode !== 'noCapability') {
          const suffix = mode === 'walletCode' ? concatHex([Attribution.toDataSuffix({ codes: [walletCode] }), cap.value]) : cap.value;
          callData = concatHex([callData, suffix]);
        }
        userOps.push({ sender: address, nonce: 0n, initCode: '0x', callData, callGasLimit: 1n, verificationGasLimit: 1n, preVerificationGas: 1n,
          maxFeePerGas: 1n, maxPriorityFeePerGas: 1n, paymasterAndData: '0x', signature: '0x' });
        return { id: '0x' + String(userOps.length).padStart(64, '0') };
      }
      if (method === 'wallet_getCallsStatus') return { version: '2.0.0', id: params[0], chainId: '0x2105', atomic: true,
        status: mode === 'revert' ? 500 : 200, receipts: [{ transactionHash: HASH, status: mode === 'revert' ? '0x0' : '0x1', blockHash: HASH, blockNumber: '0x1', gasUsed: '0x1', logs: [] }] };
      if (method === 'eth_sendTransaction') { sentTx.push(params[0]); return HASH; }
      throw Object.assign(new Error('Method not found: ' + method), { code: -32601 });
    } }) } };
}

// the bundler tx a userOp ends up in (EntryPoint v0.6 handleOps, like the owner's real tx 0x7a07…)
export const bundleTx = (ops, beneficiary = '0x000000000000000000000000000000000000dEaD') =>
  ({ to: entryPoint06Address, input: encodeFunctionData({ abi: entryPoint06Abi, functionName: 'handleOps', args: [ops, beneficiary] }) });
