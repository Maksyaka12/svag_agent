import test from 'node:test';
import assert from 'node:assert/strict';
import { receivedInReceipt } from '../lib-claimed.mjs';

const T = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';
const ANTC = '0xb20000000000000000000016e38FD364d271Ba28';
const ME = '0x53C689F7c1cf61b1CC2BF7124b997c0F7D3c1d73';
const pad = (a) => '0x' + '0'.repeat(24) + a.slice(2).toLowerCase();
const log = (token, from, to, amt) => ({ address: token, topics: [T, pad(from), pad(to)], data: '0x' + amt.toString(16).padStart(64, '0') });
const PM = '0x498581ff718922c3f8e6a244956af099b2652b2b';

test('counts ANTc delivered to the agent in the claim receipt (real claim 04.12: 1.65693421 ANTc)', () => {
  const rc = { logs: [log(ANTC.toLowerCase(), PM, ME.toLowerCase(), 165693421n)] };
  assert.equal(receivedInReceipt(rc, ANTC, ME), 165693421n);
});

test('ignores other tokens, other recipients, outgoing transfers and non-Transfer events', () => {
  const rc = { logs: [
    log('0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913', PM, ME, 999n),          // USDC to me
    log(ANTC, PM, '0x8462EB544F39c498a85863fDA7752435E7fEec23', 5n),         // ANTc to someone else
    log(ANTC, ME, PM, 7n),                                                   // ANTc out of the agent
    { address: ANTC, topics: ['0x' + '1'.repeat(64), pad(PM), pad(ME)], data: '0x10' },
    log(ANTC, PM, ME, 100n), log(ANTC, PM, ME, 23n),                         // two deliveries add up
  ] };
  assert.equal(receivedInReceipt(rc, ANTC, ME), 123n);
});

test('empty or missing logs → 0 (script then refuses to split)', () => {
  assert.equal(receivedInReceipt({ logs: [] }, ANTC, ME), 0n);
  assert.equal(receivedInReceipt(null, ANTC, ME), 0n);
});
