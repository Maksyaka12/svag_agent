// 24.12.2026: the launch funding wallet. It pays the gas of Clanker launches made through @svag_bot, so a launch there is
// free for the person: this wallet sends the launch transaction, the person's svagbot wallet is written in the token as creator and
// fee recipient. It can do nothing else: one target (Clanker's factory), value 0, a gas cost cap. Key only in CLANKER_GAS_PRIVATE_KEY.
import { keccak256 } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { Attribution } from 'ox/erc8021';
import { CLANKER_FACTORY } from './clanker.mjs';

export const GAS_WALLET = '0xC2953fBd6307cdd55238057a5BEC3315FbbedC8A';
export const GAS_SUFFIX = Attribution.toDataSuffix({ codes: ['bc_ofkgcsgc', 'bc_m5oy643j'] });   // site + this wallet's own code
export const MAX_COST_WEI = 300000000000000n;    // one launch may never cost more than 0.0003 ETH (normal: ~0.000015)
export const LOW_WEI = 1000000000000000n;        // under 0.001 ETH → Telegram note (about 60 launches left)
const eq = (a, b) => String(a).toLowerCase() === String(b).toLowerCase();

/** null when the key is not set (then everyone pays their own gas, as before) */
export function makeGas({ key = process.env.CLANKER_GAS_PRIVATE_KEY, clients, expect = GAS_WALLET, log = console.log }) {
  if (!key) return null;
  const acc = privateKeyToAccount(key.trim());
  if (!eq(acc.address, expect)) throw new Error('CLANKER_GAS_PRIVATE_KEY is for another wallet');
  let next = 0;   // a public node can lag behind my own last transaction
  const any = async (fn) => { let err; for (const c of clients) { try { return await fn(c); } catch (e) { err = e; } } throw err; };
  const balance = () => any((c) => c.getBalance({ address: acc.address }));
  /** signs and broadcasts one launch. An error thrown here = nothing went out. */
  async function send(prepared) {
    if (prepared.txs.length !== 1) throw new Error('gas wallet: one transaction only');
    const t = prepared.txs[0].transaction;
    if (!eq(t.to, CLANKER_FACTORY) || BigInt(t.value || 0) !== 0n) throw new Error('gas wallet: only a free Clanker launch');
    const [est, fees, ...counts] = await Promise.all([any((c) => c.estimateGas({ account: acc.address, to: t.to, data: t.data, value: 0n })), any((c) => c.estimateFeesPerGas()),
      ...clients.map((c) => c.getTransactionCount({ address: acc.address, blockTag: 'pending' }).catch(() => -1))]);
    if (counts.every((n) => n < 0)) throw new Error('gas wallet: Base did not answer');
    const gas = est * 12n / 10n, nonce = Math.max(next, ...counts);
    if (gas * fees.maxFeePerGas > MAX_COST_WEI) throw new Error('gas wallet: gas is too expensive right now');
    const raw = await acc.signTransaction({ chainId: 8453, type: 'eip1559', to: t.to, data: t.data, value: 0n, gas, nonce, maxFeePerGas: fees.maxFeePerGas, maxPriorityFeePerGas: fees.maxPriorityFeePerGas });
    const hash = keccak256(raw), res = await Promise.allSettled(clients.map((c) => c.sendRawTransaction({ serializedTransaction: raw })));
    if (res.every((r) => r.status === 'rejected')) {
      const why = res.map((r) => String(r.reason?.details || r.reason?.shortMessage || r.reason?.message).slice(0, 120));
      // refused for a clear reason = not sent; anything else (timeout, "already known") may be on its way → wait for the receipt
      if (why.every((w) => /insufficient funds|nonce too low|underpriced|intrinsic gas|exceeds/i.test(w))) throw new Error('gas wallet: ' + why[0]);
      log('[launcher] gas wallet broadcast unclear: ' + why.join(' | '));
    }
    next = nonce + 1;
    return [hash];
  }
  return { address: acc.address, balance, send, forget: () => { next = 0; } };
}
