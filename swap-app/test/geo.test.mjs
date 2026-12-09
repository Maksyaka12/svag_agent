// U.S. geoblock rules in apps/site/middleware.js (Vercel Routing Middleware). node --test test/geo.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// apps/site has no package.json ("type": "module"), so load the ESM file via a data: URL.
const src = readFileSync(new URL('../../site/middleware.js', import.meta.url), 'utf8');
const mw = await import('data:text/javascript;base64,' + Buffer.from(src).toString('base64'));
const { decide, overrideAllowed, resolveCountry, BLOCKED, config } = mw;

const req = (path, { country, cookie } = {}) => new Request('https://svagbot.com' + path, {
  headers: { ...(country != null ? { 'x-vercel-ip-country': country } : {}), ...(cookie ? { cookie } : {}) },
});
async function run(path, opts, env) {
  const prev = process.env.VERCEL_ENV;
  if (env === undefined) delete process.env.VERCEL_ENV; else process.env.VERCEL_ENV = env;
  try { return await mw.default(req(path, opts)); } finally { if (prev === undefined) delete process.env.VERCEL_ENV; else process.env.VERCEL_ENV = prev; }
}

test('US and every U.S. territory are blocked', () => {
  assert.deepEqual([...BLOCKED].sort(), ['AS', 'GU', 'MP', 'PR', 'UM', 'US', 'VI']);
  for (const c of BLOCKED) assert.deepEqual(decide(c), { country: c, blocked: true, reason: 'us' });
  assert.equal(decide('us').blocked, true);
  assert.equal(decide(' Pr ').blocked, true);
});

test('other countries are allowed', () => {
  for (const c of ['UA', 'DE', 'GB', 'CA', 'MX', 'JP', 'SG', 'BR']) assert.deepEqual(decide(c), { country: c, blocked: false, reason: 'ok' });
});

test('fail-closed: missing or garbage country = blocked (unknown)', () => {
  for (const c of [null, undefined, '', 'XXX', '1', 'U', '??']) assert.deepEqual(decide(c), { country: null, blocked: true, reason: 'unknown' });
});

test('override allowed only outside production; unknown env = production', () => {
  assert.equal(overrideAllowed('production'), false);
  assert.equal(overrideAllowed(undefined), false);
  assert.equal(overrideAllowed(''), false);
  assert.equal(overrideAllowed('preview'), true);
  assert.equal(overrideAllowed('development'), true);
});

test('production ignores ?region= and the svag_rg cookie', () => {
  assert.equal(resolveCountry(req('/api/site-status?region=US', { country: 'DE' }), 'production').country, 'DE');
  assert.equal(resolveCountry(req('/api/site-status?region=DE', { country: 'US' }), 'production').country, 'US');
  assert.equal(resolveCountry(req('/js/swap/swap.js', { country: 'US', cookie: 'svag_rg=DE' }), 'production').country, 'US');
  assert.equal(resolveCountry(req('/api/site-status?region=US', { country: 'DE' }), undefined).country, 'DE');
});

test('preview honours ?region= and the cookie', () => {
  assert.equal(resolveCountry(req('/api/site-status?region=US', { country: 'DE' }), 'preview').country, 'US');
  assert.equal(resolveCountry(req('/js/swap/x.js', { country: 'DE', cookie: 'a=1; svag_rg=PR' }), 'preview').country, 'PR');
  assert.equal(resolveCountry(req('/api/site-status?region=none', { country: 'DE' }), 'preview').country, '');
  assert.equal(resolveCountry(req('/api/site-status?region=clear', { country: 'DE', cookie: 'svag_rg=US' }), 'preview').country, 'DE');
});

test('middleware: /api/site-status JSON, no-store; production sets no cookie', async () => {
  let r = await run('/api/site-status?region=US', { country: 'UA' }, 'production');
  assert.equal(r.status, 200);
  assert.match(r.headers.get('cache-control'), /no-store/);
  assert.equal(r.headers.get('set-cookie'), null);
  assert.deepEqual(await r.json(), { country: 'UA', blocked: false, reason: 'ok' });

  r = await run('/api/site-status', { country: 'US' }, 'production');
  assert.deepEqual(await r.json(), { country: 'US', blocked: true, reason: 'us' });

  r = await run('/api/site-status', {}, 'production');
  assert.deepEqual(await r.json(), { country: null, blocked: true, reason: 'unknown' });

  r = await run('/api/site-status?region=US', { country: 'UA' }, 'preview');
  assert.deepEqual(await r.json(), { country: 'US', blocked: true, reason: 'us' });
  assert.match(r.headers.get('set-cookie'), /^svag_rg=US;/);
});

test('middleware: swap bundle is 451 for U.S. / unknown, passes through otherwise', async () => {
  for (const [opts, env, status] of [
    [{ country: 'US' }, 'production', 451], [{ country: 'VI' }, 'production', 451], [{}, 'production', 451],
    [{ country: 'UA' }, 'production', 200], [{ country: 'UA', cookie: 'svag_rg=US' }, 'production', 200],
    [{ country: 'UA', cookie: 'svag_rg=US' }, 'preview', 451],
  ]) {
    const r = await run('/js/swap/swap.js', opts, env);
    assert.equal(r.status, status, JSON.stringify({ opts, env }));
    if (status === 200) assert.equal(r.headers.get('x-middleware-next'), '1');
    else assert.match(r.headers.get('cache-control'), /no-store/);
  }
});

test('matcher covers the geo endpoint and the whole swap bundle only', () => {
  assert.deepEqual(config.matcher, ['/api/site-status', '/js/swap/:path*']);
});

test('neutral names: no "geo" in the endpoint, param or cookie; old names do nothing', async () => {
  assert.ok(!config.matcher.some(m => /geo/i.test(m)));
  // the old ?geo= param and svag_geo cookie are ignored even on preview
  assert.equal(resolveCountry(req('/api/site-status?geo=US', { country: 'PL' }), 'preview').country, 'PL');
  assert.equal(resolveCountry(req('/js/swap/x.js', { country: 'PL', cookie: 'svag_geo=US' }), 'preview').country, 'PL');
});

test('production ignores ?region= on both paths and never sets svag_rg', async () => {
  let r = await run('/api/site-status?region=US', { country: 'PL' }, 'production');
  assert.deepEqual(await r.json(), { country: 'PL', blocked: false, reason: 'ok' });
  assert.equal(r.headers.get('set-cookie'), null);
  r = await run('/js/swap/swap.js?region=US', { country: 'PL' }, 'production');
  assert.equal(r.status, 200);
  r = await run('/js/swap/swap.js?region=PL', { country: 'US' }, 'production');
  assert.equal(r.status, 451);
  r = await run('/js/swap/swap.js?region=PL', { country: 'US', cookie: 'svag_rg=PL' }, undefined);
  assert.equal(r.status, 451);
});

test('preview: ?region= sets/clears svag_rg', async () => {
  let r = await run('/api/site-status?region=US', { country: 'PL' }, 'preview');
  assert.match(r.headers.get('set-cookie'), /^svag_rg=US;/);
  r = await run('/api/site-status?region=clear', { country: 'PL', cookie: 'svag_rg=US' }, 'preview');
  assert.match(r.headers.get('set-cookie'), /^svag_rg=; .*Max-Age=0/);
  assert.deepEqual(await r.json(), { country: 'PL', blocked: false, reason: 'ok' });
});
