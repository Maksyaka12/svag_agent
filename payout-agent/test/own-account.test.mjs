// Trades sent straight to the trader's own smart account (EIP-7702) are credited to that account. Real mainnet trades, offline.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { decodeEventLog } from 'viem';
import { analyse, swapEvent, lc } from '../lib/core.mjs';
import { openDb } from '../lib/db.mjs';

const FX = JSON.parse(readFileSync(new URL('./fixtures/own-account.json', import.meta.url), 'utf8'));
const run = (f, type = f.type) => {
  const client = { getCode: async ({ address }) => (lc(address) === lc(f.tx.to) ? (type === 'eip7702' ? '0xef0100' + '11'.repeat(20) : '0x6001') : '0x'), readContract: async () => { throw new Error('reverted'); } };
  const l = f.log; return analyse(client, { ...l, logIndex: Number(l.logIndex), blockNumber: BigInt(l.blockNumber), args: decodeEventLog({ abi: [swapEvent], data: l.data, topics: l.topics }).args }, { logs: f.logs }, f.tx);
};
test('buy and sell through the trader\'s own EIP-7702 account are credited to that account', async () => {
  for (const f of FX.filter((x) => x.type === 'eip7702')) {
    const t = await run(f);
    assert.equal(t.status, 'ok'); assert.equal(lc(t.trader), lc(f.tx.to)); assert.equal(t.rebate, f.expect.rebate); assert.ok(BigInt(t.rebate) > 0n);
  }
});
test('the reward does not go to a side recipient of the same tx', async () => {
  const f = FX.find((x) => x.old); assert.notEqual(lc(f.old), lc(f.tx.to));
  assert.equal(lc((await run(f)).trader), lc(f.tx.to));
});
test('a plain contract the tx was sent to is still infrastructure', async () => {
  assert.equal((await run(FX.find((x) => x.type === 'contract'))).status, 'unresolved');
});
test('block rule: separate buys are paid; buy + sell, or two swaps in one tx, are not', () => {
  const T = '0x' + 'ab'.repeat(20), add = (db, key, side, tx) => db.addTrade({ key, block: 5, blockHash: '0x1', tx, side, antcLeg: '1000', feeOurs: '20', rebate: '10', trader: T, accountType: 'eoa', viaSite: false, status: 'ok' });
  const a = openDb(':memory:'); add(a, '1', 'buy', '0xa'); add(a, '2', 'buy', '0xb'); assert.equal(a.markSandwiches(0, 9), 0); assert.equal(a.pending().get(T), 20n);
  const b = openDb(':memory:'); add(b, '1', 'buy', '0xa'); add(b, '2', 'sell', '0xb'); assert.equal(b.markSandwiches(0, 9), 2);
  const c = openDb(':memory:'); add(c, '1', 'buy', '0xa'); add(c, '2', 'buy', '0xa'); assert.equal(c.markSandwiches(0, 9), 2);
});
