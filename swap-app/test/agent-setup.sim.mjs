// Proves the setAgentWallet encoding + EIP-712 typed data with a THROWAWAY key (generated in memory, never stored):
// newWallet = throwaway address, signature by that key, call simulated (eth_simulateV1) from the real owner wallet.
// Nothing is signed by a real wallet, nothing is sent.  node test/agent-setup.sim.mjs
import { createPublicClient, http, parseAbi, encodeFunctionData, decodeFunctionResult } from 'viem';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import { base } from 'viem/chains';
import { REGISTRY, AGENT_ID, OWNER_HINT, registryAbi, typedData } from '../src/agent-setup-lib.js';

const c = createPublicClient({ chain: base, transport: http('https://mainnet.base.org') });
const tmp = privateKeyToAccount(generatePrivateKey());
const owner = await c.readContract({ address: REGISTRY, abi: registryAbi, functionName: 'ownerOf', args: [AGENT_ID] });
const deadline = BigInt(Math.floor(Date.now() / 1000) + 240);
const signature = await tmp.signTypedData(typedData({ agentId: AGENT_ID, newWallet: tmp.address, owner, deadline }));
const data = encodeFunctionData({ abi: registryAbi, functionName: 'setAgentWallet', args: [AGENT_ID, tmp.address, deadline, signature] });
const read = encodeFunctionData({ abi: registryAbi, functionName: 'getAgentWallet', args: [AGENT_ID] });
const r = await c.simulateCalls({ account: owner, calls: [{ to: REGISTRY, data }, { to: REGISTRY, data: read }] });
const after = decodeFunctionResult({ abi: registryAbi, functionName: 'getAgentWallet', data: r.results[1].data });
console.log({ owner, ownerIsHint: owner === OWNER_HINT, set: r.results[0].status, gas: r.results[0].gasUsed, err: r.results[0].error?.shortMessage, walletAfterInSim: after, expected: tmp.address });
// negative: a signature over a different owner must fail
const bad = await tmp.signTypedData(typedData({ agentId: AGENT_ID, newWallet: tmp.address, owner: tmp.address, deadline }));
const rb = await c.simulateCalls({ account: owner, calls: [{ to: REGISTRY, data: encodeFunctionData({ abi: registryAbi, functionName: 'setAgentWallet', args: [AGENT_ID, tmp.address, deadline, bad] }) }] });
console.log({ wrongOwnerSig: rb.results[0].status, reason: rb.results[0].error?.shortMessage?.slice(0, 80) });
process.exit(r.results[0].status === 'success' && after === tmp.address && rb.results[0].status !== 'success' ? 0 : 1);
