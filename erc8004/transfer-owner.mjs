// ERC-8004: move ownership of agentId 1230283 from the agent wallet to its owner wallet (ERC-721 owner).
// Afterwards the owner calls setAgentWallet(…) so agentWallet = the agent wallet again (transfer clears it).
//   node apps/wallet-tools/erc8004/transfer-owner.mjs          # dry run
//   node apps/wallet-tools/erc8004/transfer-owner.mjs --send
import { encodeFunctionData, concatHex, parseAbi } from 'viem';
import { Attribution } from 'ox/erc8021';
import { account, wallet, pub } from '../launch/scripts/lib.mjs';
const REGISTRY = '0x8004A169FB4a3325136EB29fA0ceB6D2e539a432', ID = 1230283n;
const AGENT = '0x53C689F7c1cf61b1CC2BF7124b997c0F7D3c1d73', OWNER = '0x4c91D3BEd372C11795b9Ce9a9017dFE447Bf050a';
const SUFFIX = Attribution.toDataSuffix({ codes: ['bc_ofkgcsgc', 'bc_zbb142kp'] });
const abi = parseAbi(['function transferFrom(address from,address to,uint256 tokenId)', 'function ownerOf(uint256) view returns (address)', 'function getAgentWallet(uint256) view returns (address)']);
const me = account().address; if (me.toLowerCase() !== AGENT.toLowerCase()) throw new Error('wrong key');
const own = await pub.readContract({ address: REGISTRY, abi, functionName: 'ownerOf', args: [ID] });
console.log('owner now', own);
if (own.toLowerCase() === OWNER.toLowerCase()) { console.log('already transferred'); process.exit(0); }
if (own.toLowerCase() !== AGENT.toLowerCase()) throw new Error('unexpected owner');
const data = concatHex([encodeFunctionData({ abi, functionName: 'transferFrom', args: [AGENT, OWNER, ID] }), SUFFIX]);
await pub.call({ account: me, to: REGISTRY, data }); const gas = await pub.estimateGas({ account: me, to: REGISTRY, data });
console.log('simulate OK · transferFrom', AGENT, '→', OWNER, '· gas', gas.toString());
if (!process.argv.includes('--send')) { console.log('DRY RUN'); process.exit(0); }
const hash = await wallet().sendTransaction({ to: REGISTRY, data, gas: gas * 13n / 10n });
const rc = await pub.waitForTransactionReceipt({ hash });
console.log('tx https://basescan.org/tx/' + hash, rc.status);
console.log('owner', await pub.readContract({ address: REGISTRY, abi, functionName: 'ownerOf', args: [ID] }), '· agentWallet', await pub.readContract({ address: REGISTRY, abi, functionName: 'getAgentWallet', args: [ID] }));
