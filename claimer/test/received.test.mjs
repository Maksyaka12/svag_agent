// exact amounts from receipts
import test from 'node:test';
import assert from 'node:assert/strict';
import { encodeAbiParameters, pad } from 'viem';
import { received } from '../div-chain.mjs';

test('received() sums exact Transfer logs of one token to one address', () => {
  const T = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';
  const who = '0x53C689F7c1cf61b1CC2BF7124b997c0F7D3c1d73', tok = '0xb20000000000000000000016e38FD364d271Ba28';
  const log = (addr, to, v) => ({ address: addr, topics: [T, pad('0x01'), pad(to)], data: encodeAbiParameters([{ type: 'uint256' }], [v]), blockHash: '0x' + '0'.repeat(64), blockNumber: 1n, logIndex: 0, transactionHash: '0x' + '0'.repeat(64), transactionIndex: 0, removed: false });
  const rc = { logs: [log(tok, who, 5n), log(tok, who, 7n), log(tok, '0x0000000000000000000000000000000000000009', 100n), log('0x0000000000000000000000000000000000000abc', who, 1000n)] };
  assert.equal(received(rc, tok, who), 12n);
});
