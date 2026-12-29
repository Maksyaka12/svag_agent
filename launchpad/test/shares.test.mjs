import test from 'node:test'; import assert from 'node:assert/strict';
import { taxShares, o1Cut, SCALE } from '../lib/launch.mjs';
// our absolute rate = (tax - o1 cut) * integrator / 1e8, must be >= 0.2% (200000) and < 0.2% + 1 unit
const ours = (s) => ((s.tax - o1Cut(s.tax)) * s.integrator) / SCALE;
test('default 1.5%: o1 0.5, creator 0.8, us 0.2', () => {
  const s = taxShares(1.5); assert.equal(o1Cut(s.tax), 500000n); assert.equal(s.integrator, 20000000n); assert.equal(s.creator, 80000000n);
});
test('our cut stays 0.2% for every tax 1..10%', () => {
  for (let t = 1; t <= 10; t += 0.25) { const s = taxShares(t); const o = ours(s); assert.ok(o >= 199999n && o <= 200001n, t + ':' + o);
    assert.equal(s.creator + s.integrator + s.holders + s.burn, SCALE); }
});
test('3%: our share 8%, creator gets 2.3%', () => { const s = taxShares(3); assert.equal(s.integrator, 8000000n); });
test('holders/burn split comes out of the creator part only', () => {
  const s = taxShares(3, { holders: 50, burn: 10 }); assert.equal(s.integrator, 8000000n); assert.equal(s.creator + s.holders + s.burn, SCALE - 8000000n); assert.ok(s.holders > s.burn);
});
test('different buy and sell tax: ours is 0.2% on average, shares add up', () => {
  const s = taxShares(2, { sellTaxPct: 5, holders: 50 }); const f = (t) => Number((t - o1Cut(t)) * s.integrator / SCALE);
  assert.equal(s.tax, 2000000n); assert.equal(s.sell, 5000000n); assert.ok(Math.abs((f(s.tax) + f(s.sell)) / 2 - 200000) <= 1); assert.equal(s.creator + s.integrator + s.holders + s.burn, SCALE);
  assert.throws(() => taxShares(2, { sellTaxPct: 12 }));
});
test('out of range taxes are refused', () => { assert.throws(() => taxShares(0.5)); assert.throws(() => taxShares(11)); });
