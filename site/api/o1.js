// Same-origin proxy to o1's keyed launchpad API for the token pages (19.12.2026). The key stays server-side
// (env O1_API_KEY). Only a few read routes + the dividend claim prepare pass, and only for tokens launched through
// @svag_bot (o1 integrator = agent wallet) or $SVAG itself. Everything else → 400.
//   GET  /api/o1?__p=token&token=0x…              → GET  /tokens/8453/{token}   (fallback when the public API says 429, 20.12)
//   GET  /api/o1?__p=holders&token=0x…            → GET  /tokens/8453/{token}/holders?limit=100
//   GET  /api/o1?__p=trades&token=0x…[&cursor=]   → GET  /tokens/8453/{token}/trades?limit=100
//   GET  /api/o1?__p=dividends&wallet=0x…         → GET  /wallets/{wallet}/dividends?chain_id=8453   (only our tokens kept)
//   POST /api/o1?__p=claim-dividends {caller, token}  → POST /claims/dividends/prepare (unsigned tx plan; user signs)
const API = 'https://api.launch.o1.exchange/v1';
const AGENT = '0x53c689f7c1cf61b1cc2bf7124b997c0f7d3c1d73', SVAG = '0xb200000000000000000000c6bfaaf26aad50f901';
const addr = (a) => /^0x[0-9a-fA-F]{40}$/.test(String(a || '')) ? String(a).toLowerCase() : null;

const ours = new Map();   // token → { ok, at }
async function isOurs(t) {
  if (t === SVAG) return true;
  const c = ours.get(t); if (c && Date.now() - c.at < 3600_000) return c.ok;
  let ok = false;
  try {
    const r = await o1('/tokens/8453/' + t, {}, 30_000);
    const d = r.status === 200 ? JSON.parse(r.body).data : null;
    ok = !!d && String(d.token && d.token.address).toLowerCase() === t && String(d.launch && d.launch.tax && d.launch.tax.integrator_fee_recipient).toLowerCase() === AGENT;
  } catch (e) { return false; }
  ours.set(t, { ok, at: Date.now() }); if (ours.size > 2000) ours.clear();
  return ok;
}

const cache = new Map();   // url → { at, status, body }
async function o1(path, init = {}, ttl = 0) {
  const key = process.env.O1_API_KEY;
  if (!key) return { status: 503, body: JSON.stringify({ error: 'not configured' }) };
  const c = ttl && cache.get(path);
  if (c && Date.now() - c.at < ttl) return c;
  const r = await fetch(API + path, { ...init, headers: { 'x-api-key': key, accept: 'application/json', ...(init.body ? { 'content-type': 'application/json' } : {}), ...(init.headers || {}) }, signal: AbortSignal.timeout(10000) });
  const out = { at: Date.now(), status: r.status, body: await r.text() };
  if (ttl && r.ok) { cache.set(path, out); if (cache.size > 500) cache.clear(); }
  return out;
}

async function readBody(req) {
  try { const b = req.body; if (b !== undefined) return typeof b === 'string' || Buffer.isBuffer(b) ? String(b) : JSON.stringify(b); } catch (e) { return ''; }
  const chunks = []; let n = 0;
  for await (const c of req) { n += c.length; if (n > 16384) return ''; chunks.push(c); }
  return Buffer.concat(chunks).toString('utf8');
}
function send(res, status, body) {
  res.statusCode = status;
  res.setHeader('content-type', 'application/json; charset=utf-8');
  res.setHeader('cache-control', 'no-store');
  res.end(typeof body === 'string' ? body : JSON.stringify(body));
}

module.exports = async function handler(req, res) {
  const url = new URL(req.url, 'https://svagbot.com'), q = url.searchParams, p = q.get('__p') || '';
  try {
    if (req.method === 'GET' && p === 'token') {
      const t = addr(q.get('token')); if (!t || !(await isOurs(t))) return send(res, 400, { error: 'token not supported' });
      const r = await o1('/tokens/8453/' + t, {}, 30_000);
      return send(res, r.status, r.body);
    }
    if (req.method === 'GET' && (p === 'holders' || p === 'trades')) {
      const t = addr(q.get('token')); if (!t || !(await isOurs(t))) return send(res, 400, { error: 'token not supported' });
      const cur = q.get('cursor'); if (cur && !/^[\w.=-]{1,400}$/.test(cur)) return send(res, 400, { error: 'bad cursor' });
      const r = await o1('/tokens/8453/' + t + '/' + p + '?limit=100' + (cur ? '&cursor=' + encodeURIComponent(cur) : ''), {}, p === 'holders' ? 60_000 : 15_000);
      return send(res, r.status, r.body);
    }
    if (req.method === 'GET' && p === 'dividends') {
      const w = addr(q.get('wallet')); if (!w) return send(res, 400, { error: 'bad wallet' });
      const r = await o1('/wallets/' + w + '/dividends?chain_id=8453&limit=50', {}, 30_000);
      if (r.status !== 200) return send(res, r.status, r.body);
      const j = JSON.parse(r.body), keep = [];
      for (const d of j.data || []) if (await isOurs(String(d.token_address || '').toLowerCase())) keep.push(d);
      return send(res, 200, { data: keep });
    }
    if (req.method === 'POST' && p === 'claim-dividends') {
      let b; try { b = JSON.parse(await readBody(req) || '{}'); } catch (e) { return send(res, 400, { error: 'bad body' }); }
      const caller = addr(b.caller), t = addr(b.token);
      if (!caller || !t || !(await isOurs(t))) return send(res, 400, { error: 'bad claim' });
      const r = await o1('/claims/dividends/prepare', { method: 'POST', headers: { 'Idempotency-Key': caller + '-' + t + '-' + Math.floor(Date.now() / 60000) },
        body: JSON.stringify({ chain_id: 8453, caller, claims: [{ token_address: t, holder: caller, operation: 'claim', unwrap_native: true }] }) });
      return send(res, r.status, r.body);
    }
    return send(res, 404, { error: 'not found' });
  } catch (e) { return send(res, 502, { error: 'upstream' }); }
};
