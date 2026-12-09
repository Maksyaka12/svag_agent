// ERC-8004: register the Claude agent (agent wallet 0x53C6…1d73) in the Base IdentityRegistry.
//   node apps/wallet-tools/erc8004/register.mjs            # dry run (simulate)
//   node apps/wallet-tools/erc8004/register.mjs --send     # send the tx
import { encodeFunctionData, concatHex, parseAbi, decodeEventLog } from 'viem';
import { Attribution } from 'ox/erc8021';
import { account, wallet, pub } from '../launch/scripts/lib.mjs';

const REGISTRY = '0x8004A169FB4a3325136EB29fA0ceB6D2e539a432'; // IdentityRegistry, Base mainnet (erc-8004/erc-8004-contracts)
const AGENT = '0x53C689F7c1cf61b1CC2BF7124b997c0F7D3c1d73';
const URI = 'https://svagbot.com/agent.json';
const SUFFIX = Attribution.toDataSuffix({ codes: ['bc_ofkgcsgc', 'bc_zbb142kp'] });
const abi = parseAbi([
  'function register(string agentURI) returns (uint256 agentId)',
  'event Registered(uint256 indexed agentId, string agentURI, address indexed owner)',
  'function balanceOf(address owner) view returns (uint256)',
]);

const me = account().address;
if (me.toLowerCase() !== AGENT.toLowerCase()) throw new Error(`key is ${me}, expected ${AGENT}`);
const code = await pub.getCode({ address: REGISTRY });
if (!code || code === '0x') throw new Error('no contract at registry address');
const already = await pub.readContract({ address: REGISTRY, abi, functionName: 'balanceOf', args: [me] });
console.log('registry', REGISTRY, '· agent', me, '· already registered NFTs:', already.toString());
if (already > 0n && !process.argv.includes('--force')) { console.log('already registered — stop (use --force to register again)'); process.exit(0); }

const data = concatHex([encodeFunctionData({ abi, functionName: 'register', args: [URI] }), SUFFIX]);
const sim = await pub.call({ account: me, to: REGISTRY, data });
const gas = await pub.estimateGas({ account: me, to: REGISTRY, data });
console.log('simulate OK · agentId would be', BigInt(sim.data).toString(), '· gas', gas.toString(), '· uri', URI);
if (!process.argv.includes('--send')) { console.log('DRY RUN — nothing sent'); process.exit(0); }

const hash = await wallet().sendTransaction({ to: REGISTRY, data, gas: gas * 13n / 10n });
const rc = await pub.waitForTransactionReceipt({ hash });
console.log('tx', `https://basescan.org/tx/${hash}`, rc.status);
for (const l of rc.logs) { try { const e = decodeEventLog({ abi, data: l.data, topics: l.topics }); if (e.eventName === 'Registered') console.log('REGISTERED agentId', e.args.agentId.toString(), 'owner', e.args.owner); } catch {} }
