// Read-only reserve endpoint for the claimer (02.12): serves the stored guard evaluation, nothing else.
import test from 'node:test';
import assert from 'node:assert/strict';
import { reservePayload, startReserveServer } from '../lib/reserve-http.mjs';

const P = '0x8462EB544F39c498a85863fDA7752435E7fEec23';
const metaOf = (o) => (k) => (k in o ? o[k] : null);

test('payload: last guard evaluation, strings only; none yet → null', () => {
  assert.deepEqual(reservePayload(metaOf({ site_bonus_reserve: '30000000', site_bonus_threshold: '50000000', site_bonus: 'off', site_bonus_at: '2026-12-02T15:00:00.000Z' }), P),
    { reserve: '30000000', threshold: '50000000', on: false, at: '2026-12-02T15:00:00.000Z', payout: P });
  assert.equal(reservePayload(metaOf({}), P), null);
  assert.equal(reservePayload(metaOf({ site_bonus_reserve: '1' }), P), null);   // no timestamp → not served
});

test('server: GET /reserve 200 JSON; other paths/methods 404; empty → 503', async () => {
  const meta = { site_bonus_reserve: '-5', site_bonus_threshold: '50000000', site_bonus: 'on', site_bonus_at: '2026-12-02T15:00:00.000Z' };
  const s = startReserveServer({ port: 0, meta: (k) => meta[k] ?? null, payout: P });
  await new Promise((r) => s.once('listening', r));
  const u = `http://[::1]:${s.address().port}`;
  const r = await fetch(u + '/reserve'); assert.equal(r.status, 200); assert.equal((await r.json()).reserve, '-5');
  assert.equal((await fetch(u + '/')).status, 404);
  assert.equal((await fetch(u + '/reserve', { method: 'POST' })).status, 404);
  delete meta.site_bonus_at; assert.equal((await fetch(u + '/reserve')).status, 503);
  s.close();
});
