import test from 'node:test'; import assert from 'node:assert/strict';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts'; import { parseTransaction, recoverTransactionAddress, keccak256 } from 'viem';
import { makeGas } from '../lib/gas.mjs'; import { CLANKER_FACTORY, clankerToken } from '../lib/clanker.mjs'; import { INTEGRATOR } from '../lib/launch.mjs';
const ZERO = '0x' + '0'.repeat(40), ME = '0x' + '7'.padStart(40, '0'), ANT = '0xb20000000000000000000016e38fd364d271ba28', GW = '0x' + 'a'.repeat(40);
test('funding wallet signs only a zero-value call to the Clanker factory, with a cost cap and the next nonce', async () => {
  const key = generatePrivateKey(), me = privateKeyToAccount(key).address, raws = [];
  const node = (o = {}) => ({ getBalance: async () => 1n, estimateGas: async () => 2_300_000n, estimateFeesPerGas: async () => ({ maxFeePerGas: 7_000_000n, maxPriorityFeePerGas: 1_000_000n }), getTransactionCount: async () => 3, sendRawTransaction: async ({ serializedTransaction: r }) => { raws.push(r); }, ...o });
  const T = (over = {}) => ({ txs: [{ transaction: { to: CLANKER_FACTORY, data: '0x1234', value: '0', ...over } }] }), bad = async () => { throw new Error('timeout'); };
  assert.equal(makeGas({ key: '', clients: [] }), null); assert.throws(() => makeGas({ key, clients: [] }), /another wallet/);
  const g = makeGas({ key, clients: [node(), node({ sendRawTransaction: bad })], expect: me, log: () => {} });
  const [h] = await g.send(T()), t = parseTransaction(raws[0]);
  assert.equal(h, keccak256(raws[0])); assert.equal(await recoverTransactionAddress({ serializedTransaction: raws[0] }), me); assert.equal(t.nonce, 3); assert.equal(t.chainId, 8453); assert.equal(t.value ?? 0n, 0n);
  await g.send(T()); assert.equal(parseTransaction(raws[1]).nonce, 4);   // node still says 3
  await assert.rejects(g.send(T({ to: me })), /only a free/); await assert.rejects(g.send(T({ value: '1' })), /only a free/); await assert.rejects(g.send({ txs: [T().txs[0], T().txs[0]] }), /one transaction/); assert.equal(raws.length, 2);
  const mk = (o) => makeGas({ key, clients: [node(o)], expect: me, log: () => {} });
  await assert.rejects(mk({ estimateFeesPerGas: async () => ({ maxFeePerGas: 10n ** 9n, maxPriorityFeePerGas: 1n }) }).send(T()), /too expensive/);
  await assert.rejects(mk({ sendRawTransaction: async () => { throw new Error('insufficient funds for gas'); } }).send(T()), /insufficient/);
  assert.equal((await mk({ sendRawTransaction: bad }).send(T())).length, 1);   // unclear → hash is kept and waited for
});
test('token data: with a payer the person is the token admin', () => {
  const s = { name: 'A', symbol: 'A', imageUrl: 'i', creator: '0x' + '7'.padStart(40, '0'), devBuyWei: 0n };
  assert.equal(clankerToken({ ...s, payer: GW }).tokenAdmin, s.creator); assert.equal(clankerToken(s).tokenAdmin, undefined);
});
test('token config: our 0.2% never less, shares fit in 100%, creator keeps admin, fees go to the recipient', () => {
  for (let tax = 1; tax <= 10; tax += 0.5) for (const [holders, burn] of [[0, 0], [50, 30], [100, 0], [33, 67]]) {
    const t = clankerToken({ name: 'A', symbol: 'A', imageUrl: 'i', creator: ME, feeRecipient: '0x' + '9'.repeat(40), quote: ANT, taxPct: tax, holders, burn, devBuyWei: 0n });
    const cut = Math.min(1, Math.max(0.5, tax * 0.1)), ours = (tax - cut) * t.integrator.share / 100;
    assert.ok(ours >= 0.2 - 1e-9 && ours < 0.2011, tax + ': ' + ours); assert.ok(t.integrator.share + (t.burn || 0) + (t.dividends?.share || 0) <= 100 + 1e-9);
    assert.equal(t.integrator.address, INTEGRATOR); assert.deepEqual(t.rewards.recipients, [{ recipient: '0x' + '9'.repeat(40), admin: ME, bps: 10000 }]); assert.equal(t.metadataEditable, false);
  }
  const t = clankerToken({ name: 'A', symbol: 'A', imageUrl: 'i', creator: ME, quote: ZERO, devBuyWei: 1000000000000000n, xLink: 'https://x.com/a', postId: '2135789574156591611' });
  assert.equal(t.devBuy.ethAmount, '0.001000000000000000'); assert.deepEqual(t.metadata.socialMediaUrls, [{ platform: 'x', url: 'https://x.com/a' }]); assert.equal(t.context.messageId, '2135789574156591611');
});
test('a node that lags (block not found) → the next try goes to the other node; a lasting error comes back after 6 tries', async () => {
  const { withRetry } = await import('../lib/clanker.mjs'); const used = [], o = { waitMs: 1, log: () => {} };
  assert.equal(await withRetry(async (c) => { used.push(c); if (used.length < 4) throw new Error('block not found'); return 'ok'; }, ['a', 'b'], o), 'ok'); assert.deepEqual(used, ['a', 'b', 'a', 'b']);
  let n = 0; await assert.rejects(withRetry(async () => { n++; throw new Error('down'); }, ['a', 'b'], o), /down/); assert.equal(n, 6);
});
