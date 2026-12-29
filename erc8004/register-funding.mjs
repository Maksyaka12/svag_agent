// ERC-8004: register the LAUNCH FUNDING agent (wallet 0xC295…dC8A, pays the gas of free Clanker launches) in the Base IdentityRegistry.
// Owner = the Claude agent wallet 0x53C6…1d73 (it sends both txs); agentWallet = the funding wallet (its EIP-712 signature).
//   node apps/wallet-tools/erc8004/register-funding.mjs          # dry run: checks + simulate register, nothing sent
//   node apps/wallet-tools/erc8004/register-funding.mjs --send   # tx 1 register, then tx 2 setAgentWallet
// Keys come from the root .env (WALLET_PRIVATE_KEY, CLANKER_GAS_PRIVATE_KEY) and are never printed.
import { encodeFunctionData, concatHex, parseAbi, decodeEventLog, formatEther } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { Attribution } from 'ox/erc8021';
import { account, wallet, pub } from '../o1-launcher/scripts/lib.mjs';

const REGISTRY = '0x8004A169FB4a3325136EB29fA0ceB6D2e539a432';
const AGENT = '0x53C689F7c1cf61b1CC2BF7124b997c0F7D3c1d73';
const FUNDING = '0xC2953fBd6307cdd55238057a5BEC3315FbbedC8A';
const URI = 'https://svagbot.com/launch-agent.json';
const SUFFIX = Attribution.toDataSuffix({ codes: ['bc_ofkgcsgc', 'bc_zbb142kp'] });
const abi = parseAbi([
  'function register(string agentURI) returns (uint256 agentId)',
  'event Registered(uint256 indexed agentId, string agentURI, address indexed owner)',
  'function ownerOf(uint256) view returns (address)',
  'function getAgentWallet(uint256) view returns (address)',
  'function setAgentWallet(uint256 agentId,address newWallet,uint256 deadline,bytes signature)',
]);
const SEND = process.argv.includes('--send');

const me = account().address;
if (me.toLowerCase() !== AGENT.toLowerCase()) throw new Error('agent key mismatch');
let pk = (process.env.CLANKER_GAS_PRIVATE_KEY || '').trim(); if (!pk) throw new Error('no CLANKER_GAS_PRIVATE_KEY in .env');
if (!pk.startsWith('0x')) pk = '0x' + pk;
const funding = privateKeyToAccount(pk);
if (funding.address.toLowerCase() !== FUNDING.toLowerCase()) throw new Error('funding key mismatch');

const card = await fetch(URI).then((r) => (r.ok ? r.json() : null)).catch(() => null);
const bal = await pub.getBalance({ address: me });
console.log('registry', REGISTRY, '· owner-to-be (sender)', me, '· agentWallet-to-be', FUNDING);
console.log('agent wallet ETH', formatEther(bal), '· card', URI, card ? 'LIVE' : 'NOT LIVE (deploy the site first)');

const data = concatHex([encodeFunctionData({ abi, functionName: 'register', args: [URI] }), SUFFIX]);
const sim = await pub.call({ account: me, to: REGISTRY, data });
const gas = await pub.estimateGas({ account: me, to: REGISTRY, data });
const gp = await pub.getGasPrice();
console.log('simulate register OK · agentId would be', BigInt(sim.data).toString(), '· gas', gas.toString(), '· ~cost', formatEther(gas * gp * 2n), 'ETH for both txs (est.)');
if (!SEND) { console.log('DRY RUN — nothing sent'); process.exit(0); }
if (!card) throw new Error('card not live — deploy the site first');

const h1 = await wallet().sendTransaction({ to: REGISTRY, data, gas: gas * 13n / 10n });
const rc1 = await pub.waitForTransactionReceipt({ hash: h1 });
console.log('tx1 register', `https://basescan.org/tx/${h1}`, rc1.status);
let id = null;
for (const l of rc1.logs) { try { const e = decodeEventLog({ abi, data: l.data, topics: l.topics }); if (e.eventName === 'Registered') id = e.args.agentId; } catch {} }
if (id === null) throw new Error('no Registered event');
console.log('REGISTERED agentId', id.toString(), 'owner', await pub.readContract({ address: REGISTRY, abi, functionName: 'ownerOf', args: [id] }));

const deadline = (await pub.getBlock()).timestamp + 270n;
const signature = await funding.signTypedData({
  domain: { name: 'ERC8004IdentityRegistry', version: '1', chainId: 8453, verifyingContract: REGISTRY },
  types: { AgentWalletSet: [{ name: 'agentId', type: 'uint256' }, { name: 'newWallet', type: 'address' }, { name: 'owner', type: 'address' }, { name: 'deadline', type: 'uint256' }] },
  primaryType: 'AgentWalletSet',
  message: { agentId: id, newWallet: FUNDING, owner: me, deadline },
});
const data2 = concatHex([encodeFunctionData({ abi, functionName: 'setAgentWallet', args: [id, FUNDING, deadline, signature] }), SUFFIX]);
const gas2 = await pub.estimateGas({ account: me, to: REGISTRY, data: data2 });
const h2 = await wallet().sendTransaction({ to: REGISTRY, data: data2, gas: gas2 * 13n / 10n });
const rc2 = await pub.waitForTransactionReceipt({ hash: h2 });
console.log('tx2 setAgentWallet', `https://basescan.org/tx/${h2}`, rc2.status);
console.log('agentWallet now', await pub.readContract({ address: REGISTRY, abi, functionName: 'getAgentWallet', args: [id] }));
