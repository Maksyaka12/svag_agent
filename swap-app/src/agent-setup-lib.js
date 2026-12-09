// ERC-8004 IdentityRegistry (Base) — setAgentWallet pieces shared by the hidden agent-setup page and its test.
import { parseAbi } from 'viem';
export const REGISTRY = '0x8004A169FB4a3325136EB29fA0ceB6D2e539a432';      // UUPS proxy, Base 8453
export const AGENT_ID = 1230283n;                                            // Claude agent
export const NEW_WALLET = '0x53C689F7c1cf61b1CC2BF7124b997c0F7D3c1d73';     // agent wallet (creator)
export const OWNER_HINT = '0x4c91D3BEd372C11795b9Ce9a9017dFE447Bf050a';     // expected owner (smart wallet) — the page trusts ownerOf, not this
export const registryAbi = parseAbi([
  'function ownerOf(uint256 tokenId) view returns (address)',
  'function getAgentWallet(uint256 agentId) view returns (address)',
  'function setAgentWallet(uint256 agentId, address newWallet, uint256 deadline, bytes signature)',
]);
// EIP-712 (checked 27.11 against eip712Domain(): name ERC8004IdentityRegistry, version 1, chainId 8453, verifyingContract = proxy)
export const typedData = ({ agentId, newWallet, owner, deadline }) => ({
  domain: { name: 'ERC8004IdentityRegistry', version: '1', chainId: 8453, verifyingContract: REGISTRY },
  types: { AgentWalletSet: [{ name: 'agentId', type: 'uint256' }, { name: 'newWallet', type: 'address' }, { name: 'owner', type: 'address' }, { name: 'deadline', type: 'uint256' }] },
  primaryType: 'AgentWalletSet',
  message: { agentId, newWallet, owner, deadline },
});
