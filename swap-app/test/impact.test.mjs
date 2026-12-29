// SVAG USD from our pool (13.12.2026), offline: on-chain slot0 × ANTc USD, DexScreener fallback.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { svagPoolUsd } from '../src/routes.js';

test('svagPoolUsd = ANTc USD / (SVAG per ANTc from slot0), cached', async () => {
  let calls = 0;
  const sqrt = 15193762505663023879745920622506404871n;   // real slot0 on 13.12 → ~3.68M SVAG per ANTc
  const f = async (url) => { calls++; return { json: async () => String(url).includes('mainnet.base.org')
    ? { result: '0x' + sqrt.toString(16).padStart(64, '0') + '0'.repeat(192) }
    : { data: { attributes: { token_prices: { '0xb20000000000000000000016e38fd364d271ba28': '120' } } } } }; };
  const v = await svagPoolUsd(f);
  assert.ok(Math.abs(v - 120 / 3677659.35) / v < 1e-4, String(v));
  await svagPoolUsd(f); assert.equal(calls, 2, 'cached');
});
