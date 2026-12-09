// Prints a fresh EIP-712 AgentWalletSet signature from the agent wallet (valid ~4.5 min) for the owner to submit
// via setAgentWallet on svagbot.com/agent-setup. The signature is not secret; the key is never printed.
import { parseAbi } from 'viem';
import { account, pub } from '../launch/scripts/lib.mjs';
const REGISTRY = '0x8004A169FB4a3325136EB29fA0ceB6D2e539a432', ID = 1230283n;
const owner = await pub.readContract({ address: REGISTRY, abi: parseAbi(['function ownerOf(uint256) view returns (address)']), functionName: 'ownerOf', args: [ID] });
const acct = account();
const now = (await pub.getBlock()).timestamp;
const deadline = now + 270n;
const signature = await acct.signTypedData({
  domain: { name: 'ERC8004IdentityRegistry', version: '1', chainId: 8453, verifyingContract: REGISTRY },
  types: { AgentWalletSet: [{ name: 'agentId', type: 'uint256' }, { name: 'newWallet', type: 'address' }, { name: 'owner', type: 'address' }, { name: 'deadline', type: 'uint256' }] },
  primaryType: 'AgentWalletSet',
  message: { agentId: ID, newWallet: acct.address, owner, deadline },
});
// self-check: simulate setAgentWallet as the owner
const abi = parseAbi(['function setAgentWallet(uint256 agentId,address newWallet,uint256 deadline,bytes signature)']);
let sim = 'ok'; try { await pub.simulateContract({ account: owner, address: REGISTRY, abi, functionName: 'setAgentWallet', args: [ID, acct.address, deadline, signature] }); } catch (e) { sim = 'FAIL: ' + (e.shortMessage || e.message); }
console.log(JSON.stringify({ agentId: ID.toString(), newWallet: acct.address, owner, deadline: deadline.toString(), expiresInSec: 270, signature, simulateAsOwner: sim }, null, 1));
