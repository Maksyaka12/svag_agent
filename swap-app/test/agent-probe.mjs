import { createPublicClient, http, parseAbi } from 'viem';
import { base } from 'viem/chains';
const c = createPublicClient({ chain: base, transport: http('https://mainnet.base.org') });
const R = '0x8004A169FB4a3325136EB29fA0ceB6D2e539a432';
const abi = parseAbi(['function ownerOf(uint256) view returns (address)', 'function getAgentWallet(uint256) view returns (address)',
  'function eip712Domain() view returns (bytes1, string, string, uint256, address, bytes32, uint256[])']);
for (const fn of ['ownerOf', 'getAgentWallet']) { try { console.log(fn, await c.readContract({ address: R, abi, functionName: fn, args: [1230283n] })); } catch (e) { console.log(fn, 'ERR', e.shortMessage); } }
try { console.log('domain', await c.readContract({ address: R, abi, functionName: 'eip712Domain' })); } catch (e) { console.log('domain ERR', e.shortMessage); }
