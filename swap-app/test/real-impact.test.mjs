import test from 'node:test'; import assert from 'node:assert/strict'; import { realImpact } from '../src/impact.js';
const px = { tok: 4.2e-6, quote: 1518 };
test('a new token without an aggregator price: impact from the pool price', () => { const i = realImpact(0.9999, px, true, 0.001, 355005); assert.ok(i > 0.01 && i < 0.03, String(i)); });
test('a really big trade keeps its big impact, both ways', () => { assert.ok(realImpact(0.8, px, true, 10, 5e8) > 0.8); assert.ok(realImpact(0.9, px, false, 5e8, 0.4) > 0.6); });
test('normal quotes and unknown prices are left alone', () => { assert.equal(realImpact(0.02, px, true, 1, 1), 0.02); assert.equal(realImpact(0.99, { tok: NaN, quote: 1 }, true, 1, 1), 0.99); });
