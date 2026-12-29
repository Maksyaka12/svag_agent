// $SVAG supply, read from the contract on Base. Max = everything ever minted, total = max minus the burn address,
// circulating = total minus what the team holds. /supply/{kind} is the short form for price trackers (CoinGecko
// asks every 30 min for { "result": "<number>" }). No number is better than a wrong one: chain down → last good value, or 502.
import { formatUnits, erc20Abi } from 'viem';
import { rpc } from '../rpc.mjs';
import { SVAG } from '../tokens.mjs';
import { ApiError } from '../errors.mjs';

export const DEAD = '0x000000000000000000000000000000000000dEaD';
const TEAM = ['0x4c91D3BEd372C11795b9Ce9a9017dFE447Bf050a', '0xDba8750852EE389cb2cf12E751996Fa3f2884783'];   // not shown in the answer
const TTL = 60_000, KEEP = 6 * 3600_000;
let cache = null;
async function readChain() {
  const c = rpc(), blockNumber = await c.getBlockNumber(), at = { address: SVAG, abi: erc20Abi, blockNumber };
  const [minted, burned, ...team] = await Promise.all([c.readContract({ ...at, functionName: 'totalSupply' }), ...[DEAD, ...TEAM].map((a) => c.readContract({ ...at, functionName: 'balanceOf', args: [a] }))]);
  return { block: Number(blockNumber), minted, burned, team: team.reduce((s, b) => s + b, 0n) };
}
export function compute({ minted, burned, team, block }, now = Date.now()) {
  const f = (v) => formatUnits(v, 18), total = minted - burned, circulating = total - team;
  if (minted <= 0n || circulating <= 0n) throw new Error('supply: impossible numbers');
  return { token: 'SVAG', address: SVAG, maxSupply: f(minted), burned: f(burned), totalSupply: f(total), teamHoldings: f(team), circulatingSupply: f(circulating), block, updatedAt: new Date(now).toISOString(),
    how: 'Read from the contract on Base. Total = max minus the SVAG at the burn address. Circulating = total minus the SVAG held by the team. Nothing is locked or vested.', burnAddress: `https://basescan.org/token/${SVAG}?a=${DEAD}` };
}
export async function supply(a = {}, { read = readChain, now = Date.now() } = {}) {
  if (cache && now - cache.at < TTL) return cache.data;
  try { cache = { at: now, data: compute(await read(), now) }; return cache.data; }
  catch (e) { if (cache && now - cache.at < KEEP) return { ...cache.data, stale: true }; throw new ApiError(502, 'upstream', 'could not read the supply from Base, try again shortly'); }
}
export const supplyOf = async (a, o) => { const s = await supply({}, o); return { result: { max: s.maxSupply, total: s.totalSupply, circulating: s.circulatingSupply, burned: s.burned }[a.kind] }; };
export const _resetSupply = () => { cache = null; };
