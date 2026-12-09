// Vercel Node function entry (bundled by build-api.mjs into apps/site/api/v1.js, CommonJS, no runtime deps).
// vercel.json rewrites /api/v1/:path* → /api/v1?__p=:path* and /mcp → /api/v1?__p=__mcp.
import { handle } from './server.mjs';

async function readBody(req) {
  // Vercel may already have buffered/parsed the body (req.body getter); otherwise read the stream (max 64 KB)
  try { const b = req.body; if (b !== undefined) return typeof b === 'string' || Buffer.isBuffer(b) ? String(b) : JSON.stringify(b); } catch (e) { return '\u0000invalid'; }
  const chunks = []; let n = 0;
  for await (const c of req) { n += c.length; if (n > 65536) break; chunks.push(c); }
  return Buffer.concat(chunks).toString('utf8');
}

export default async function handler(req, res) {
  const host = req.headers['x-forwarded-host'] || req.headers.host || 'svagbot.com';
  const url = new URL(req.url, `https://${host}`);
  const path = url.searchParams.get('__p') ?? url.pathname.replace(/^\/api\/v1\/?/, '');
  const headers = new Headers();
  for (const [k, v] of Object.entries(req.headers)) if (v != null) headers.set(k, Array.isArray(v) ? v.join(', ') : String(v));
  const hasBody = req.method === 'POST';
  const request = new Request(url, { method: req.method, headers, body: hasBody ? await readBody(req) : undefined });
  const r = await handle(request, path === '__mcp' ? '__mcp' : path);
  res.statusCode = r.status;
  r.headers.forEach((v, k) => res.setHeader(k, v));
  res.end(r.body ? Buffer.from(await r.arrayBuffer()) : undefined);
}
