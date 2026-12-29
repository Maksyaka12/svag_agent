// svag-live (22.12.2026): one source of launchpad numbers for every visitor of svagbot.com.
//   GET /state      everything at once (launch list + every token, o1-shaped)       GET /stream   the same live (SSE)
//   GET /img/0x….webp   our copy of the token picture                                GET /health
//   GET /burns      every $SVAG burn, newest first
// Read-only: no wallet, no secrets except the o1 read key. Prices, volumes and trades come from Base itself.
import http from 'node:http'; import zlib from 'node:zlib'; import fs from 'node:fs';
import sharp from 'sharp';
import { createEngine, makeRpc, ZERO } from './lib/engine.mjs'; import { makeImages, imgVer } from './lib/images.mjs'; import { makeBurns } from './lib/burns.mjs'; import { dayLeft } from './lib/limits.mjs'; import { makeClanker } from './lib/clanker.mjs';

const E = process.env, dir = E.STATE_DIR || './state'; fs.mkdirSync(dir, { recursive: true });
const log = (...a) => console.log(new Date().toISOString(), '[live]', ...a);
const get = async (u, h = {}) => { const r = await fetch(u, { headers: { accept: 'application/json', ...h }, signal: AbortSignal.timeout(10_000) }); if (!r.ok) throw Object.assign(new Error(new URL(u).host + ' ' + r.status), { r }); return r; };
const LAUNCHER = E.LAUNCHER_URL || 'https://svag-launcher-production.up.railway.app';
let gt = { at: 0, v: {} };   // 24 h change of non-ETH paired assets, every 5 min
const RPCS = [...(E.LIVE_RPC || '').split(',').map((s) => s.trim()).filter(Boolean), 'https://base-rpc.publicnode.com', 'https://gateway.tenderly.co/public/base', 'https://base.gateway.tenderly.co'];
// 23.12: tokens launched on Clanker get their record from Clanker's public index, in o1's shape (lib/clanker.mjs)
let px = {};
const clanker = makeClanker({ rpc: makeRpc(RPCS), getJson: async (u) => (await get(u)).json(), quoteUsd: async (a) => {
  if (a === ZERO || a === '0x4200000000000000000000000000000000000006') return engine.st.quotes[ZERO]?.usd || +(await (await get('https://api.exchange.coinbase.com/products/ETH-USD/stats')).json()).last;
  const q = engine.st.quotes[a]; if (q?.usd && Date.now() - q.at < 60_000) return q.usd;
  if (!px[a] || Date.now() - px[a].at > 60_000) px[a] = { at: Date.now(), v: +(await (await get('https://api.geckoterminal.com/api/v2/simple/networks/base/token_price/' + a)).json()).data.attributes.token_prices[a] };
  return px[a].v; } });
const EXTRA = JSON.parse(E.EXTRA_LAUNCHES || '[]');   // local preview only: launches the public list does not show yet
const burns = makeBurns({ dir, log, rpc: makeRpc(RPCS) });
const engine = createEngine({ dir, log, rpc: makeRpc(RPCS),
  budget: Number(E.O1_DAY_BUDGET) || 8000,
  getLaunches: async () => (await (await get(LAUNCHER + '/public/launches')).json()).launches.concat(EXTRA),
  getToken: async (ca, l) => { if (l?.launchpad === 'clanker') return { data: await clanker.record(ca, l.tx) }; const r = await get('https://api.launch.o1.exchange/v1/tokens/8453/' + ca, E.O1_API_KEY ? { 'x-api-key': E.O1_API_KEY } : {}); return { data: (await r.json()).data, remaining: dayLeft(r.headers) }; },
  getQuotes: async (list) => {
    const out = {}; const s = await (await get('https://api.exchange.coinbase.com/products/ETH-USD/stats')).json(); if (+s.last) out[ZERO] = { usd: +s.last, usd24: +s.open || +s.last, at: Date.now() };
    const rest = list.filter((a) => a !== ZERO);
    if (rest.length && Date.now() - gt.at > 300_000) { gt.at = Date.now(); for (const a of rest.slice(0, 10)) try { const j = await (await get(`https://api.geckoterminal.com/api/v2/networks/base/tokens/${a}?include=top_pools`)).json(); const pool = (j.included || []).find((x) => String(x.relationships?.base_token?.data?.id).toLowerCase() === 'base_' + a), c = +pool?.attributes?.price_change_percentage?.h24;   // only a pool priced in THIS asset (its other pools show the other token's change)
       if (Number.isFinite(c)) gt.v[a] = c; } catch (e) { log('quote 24h', e.message); } }
    for (const a of rest) if (gt.v[a] != null && engine.st.quotes[a]?.usd) out[a] = { usd24: engine.st.quotes[a].usd / (1 + gt.v[a] / 100) };
    return out;
  } });
const images = makeImages({ dir, log, resize: (b) => sharp(b).rotate().resize(640, 640, { fit: 'inside', withoutEnlargement: true }).webp({ quality: 84 }).toBuffer() });
// every record leaves with our own picture address (o1's address stays the source)
const own = (ca, d) => { const u = d.token?.image_url; return u ? { ...d, token: { ...d.token, image_url: `/api/live/img/${ca}.webp?v=${imgVer(u)}` } } : d; };
const ownAll = (t) => Object.fromEntries(Object.entries(t).map(([ca, d]) => [ca, own(ca, d)]));
const snapshot = () => { const s = engine.snapshot(); return { ...s, tokens: ownAll(s.tokens) }; };

const ORIGIN = /^https:\/\/(www\.)?svagbot\.com$|^http:\/\/(localhost|127\.0\.0\.1):\d+$|^https:\/\/svag-landing-[a-z0-9-]+\.vercel\.app$/;
let cache = { at: 0, gz: null }, streams = 0;
const json = (res, code, j, h = {}) => { res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...h }); res.end(JSON.stringify(j)); };
const server = http.createServer(async (req, res) => {
  const p = String(req.url).split('?')[0], o = req.headers.origin;
  if (o && ORIGIN.test(o)) { res.setHeader('access-control-allow-origin', o); res.setHeader('vary', 'Origin, Accept-Encoding'); }
  try {
    if (req.method !== 'GET' && req.method !== 'HEAD') return json(res, 405, { error: 'read only' });
    if (p === '/health') return json(res, 200, { ok: true, ...engine.status() });
    if (p === '/burns') return json(res, 200, burns.list(), { 'cache-control': 'no-cache', 'vercel-cdn-cache-control': 'max-age=20, stale-while-revalidate=120' });
    const cl = /^\/clanker\/(0x[0-9a-fA-F]{40})\/(trades|holders)$/.exec(p);   // token page lists; only tokens launched through @svag_bot
    if (cl) { const d = engine.snapshot().tokens[cl[1].toLowerCase()]; if (d?.launchpad !== 'clanker') return json(res, 404, { error: 'token not supported' });
      return json(res, 200, await clanker.list(cl[2], cl[1], d), { 'cache-control': 'no-cache', 'vercel-cdn-cache-control': 'max-age=10, stale-while-revalidate=60' }); }
    if (p === '/state') {
      if (!engine.isReady()) return json(res, 503, { error: 'starting' });
      if (Date.now() - cache.at > 400) cache = { at: Date.now(), gz: zlib.gzipSync(JSON.stringify(snapshot()), { level: 5 }) };
      const gz = /gzip/.test(req.headers['accept-encoding'] || ''), body = gz ? cache.gz : zlib.gunzipSync(cache.gz);
      res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-cache', 'vercel-cdn-cache-control': 'max-age=1, stale-while-revalidate=10', ...(gz ? { 'content-encoding': 'gzip' } : {}), 'content-length': body.length });
      return res.end(req.method === 'HEAD' ? undefined : body);
    }
    if (p === '/stream') {
      if (!engine.isReady()) return json(res, 503, { error: 'starting' }); if (streams >= 3000) return json(res, 503, { error: 'busy' });
      res.writeHead(200, { 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-store, no-transform', 'x-accel-buffering': 'no', connection: 'keep-alive' });
      const say = (type, data) => { if (res.writableLength > 2e6) return res.destroy(); res.write(`event: ${type}\ndata: ${data}\n\n`); };
      res.write('retry: 3000\n\n'); say('state', JSON.stringify(snapshot()));
      const patch = (x) => say('patch', JSON.stringify({ ...x, tokens: ownAll(x.tokens) })), launches = (l) => say('launches', JSON.stringify(l));
      const beat = setInterval(() => res.write(': ok\n\n'), 20_000); streams++; engine.ev.on('patch', patch); engine.ev.on('launches', launches);
      return res.on('close', () => { streams--; clearInterval(beat); engine.ev.off('patch', patch); engine.ev.off('launches', launches); });
    }
    const im = /^\/img\/(0x[0-9a-fA-F]{40})\.webp$/.exec(p);
    if (im) {
      const url = engine.st.recs[im[1].toLowerCase()]?.o1?.token?.image_url, b = url && await images.get(im[1], url);
      if (!b) return json(res, 404, { error: 'no picture yet' });
      res.writeHead(200, { 'content-type': 'image/webp', 'cache-control': 'public, max-age=31536000, immutable', 'x-content-type-options': 'nosniff', 'content-length': b.length }); return res.end(req.method === 'HEAD' ? undefined : b);
    }
    json(res, 404, { error: 'not found' });
  } catch (e) { log('error', p, e.message); if (!res.headersSent) json(res, 500, { error: 'server error' }); else res.destroy(); }
});
const stop = engine.start(), stopBurns = burns.start();
setInterval(async () => { for (const r of Object.values(engine.st.recs)) { const u = r.o1?.token?.image_url; if (u && !images.has(r.ca, u)) await images.get(r.ca, u); } }, 3000);   // pictures are ready before anyone asks
server.listen(Number(E.PORT || 8092), '::', () => log('up on :' + (E.PORT || 8092)));
for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => { stop(); stopBurns(); process.exit(0); });
