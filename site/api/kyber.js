// Same-origin KyberSwap proxy for the svagbot.com swap zone. The API key stays server-side (Vercel env KYBER_API_KEY);
// the browser calls /api/kyber/routes and /api/kyber/route/build (vercel.json rewrite → ?__p=...).
// Only the swap-zone pairs (ETH, USDC, ANTc, SVAG on Base) pass, so the key's rate limit can't be used for other tokens.
// Without the env var it falls back to the public aggregator endpoint with our client id (same as before).
const KEYED = 'https://api.kyberswap.com/swap/base/api/v1';
const PUBLIC = 'https://aggregator-api.kyberswap.com/base/api/v1';
const OK = new Set([
  '0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee', // ETH
  '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913', // USDC
  '0xb20000000000000000000016e38fd364d271ba28', // ANTc
  '0xb200000000000000000000c6bfaaf26aad50f901', // SVAG
]);
const ok = (a, b) => OK.has(String(a || '').toLowerCase()) && OK.has(String(b || '').toLowerCase()) && String(a).toLowerCase() !== String(b).toLowerCase();

async function readBody(req) {
  try { const b = req.body; if (b !== undefined) return typeof b === 'string' || Buffer.isBuffer(b) ? String(b) : JSON.stringify(b); } catch (e) { return ''; }
  const chunks = []; let n = 0;
  for await (const c of req) { n += c.length; if (n > 262144) return ''; chunks.push(c); }
  return Buffer.concat(chunks).toString('utf8');
}

function send(res, status, body) {
  res.statusCode = status;
  res.setHeader('content-type', 'application/json; charset=utf-8');
  res.setHeader('cache-control', 'no-store');
  res.end(typeof body === 'string' ? body : JSON.stringify(body));
}

module.exports = async function handler(req, res) {
  const url = new URL(req.url, 'https://svagbot.com');
  const p = url.searchParams.get('__p') || '';
  const key = process.env.KYBER_API_KEY;
  const base = key ? KEYED : PUBLIC;
  const headers = key ? { 'x-api-key': key } : { 'x-client-id': 'svagbot' };
  try {
    if (p === 'routes' && req.method === 'GET') {
      const q = url.searchParams;
      if (!ok(q.get('tokenIn'), q.get('tokenOut')) || !/^\d{1,78}$/.test(q.get('amountIn') || '')) return send(res, 400, { code: 400, message: 'pair not supported' });
      const up = new URLSearchParams({ tokenIn: q.get('tokenIn'), tokenOut: q.get('tokenOut'), amountIn: q.get('amountIn') });
      if (q.get('gasInclude')) up.set('gasInclude', q.get('gasInclude') === 'true' ? 'true' : 'false');
      const r = await fetch(`${base}/routes?${up}`, { headers, signal: AbortSignal.timeout(8000) });
      return send(res, r.status, await r.text());
    }
    if (p === 'route/build' && req.method === 'POST') {
      let j; try { j = JSON.parse(await readBody(req)); } catch (e) { return send(res, 400, { code: 400, message: 'bad body' }); }
      const rs = j && j.routeSummary;
      if (!rs || !ok(rs.tokenIn, rs.tokenOut)) return send(res, 400, { code: 400, message: 'pair not supported' });
      const r = await fetch(`${base}/route/build`, { method: 'POST', headers: { ...headers, 'content-type': 'application/json' },
        body: JSON.stringify(j), signal: AbortSignal.timeout(10000) });
      return send(res, r.status, await r.text());
    }
    return send(res, 404, { code: 404, message: 'not found' });
  } catch (e) {
    return send(res, 502, { code: 502, message: 'upstream unavailable' });
  }
};
