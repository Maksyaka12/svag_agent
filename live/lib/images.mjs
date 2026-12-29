// Own copies of token pictures. o1 keeps them on a public IPFS gateway that is slow and refuses busy visitors.
import fs from 'node:fs'; import path from 'node:path'; import { createHash } from 'node:crypto';
export const imgVer = (url) => createHash('sha1').update(String(url)).digest('hex').slice(0, 10);
export function makeImages({ dir, f = fetch, resize, log = () => {} }) {
  const d = path.join(dir, 'img'); fs.mkdirSync(d, { recursive: true });
  const busy = new Map(), fail = new Map();
  const file = (ca, url) => path.join(d, ca.toLowerCase() + '-' + imgVer(url) + '.webp');
  const has = (ca, url) => { try { return fs.statSync(file(ca, url)).size > 0; } catch { return false; } };
  async function grab(url) {
    const cid = /\/ipfs\/([A-Za-z0-9]+)/.exec(url)?.[1], from = [url, ...(cid ? ['https://gateway.pinata.cloud/ipfs/' + cid, 'https://ipfs.io/ipfs/' + cid] : [])]; let err;
    for (const u of from) try { const r = await f(u, { signal: AbortSignal.timeout(20_000) }); if (!r.ok) throw new Error(String(r.status)); const b = Buffer.from(await r.arrayBuffer()); if (!b.length || b.length > 15e6) throw new Error('size ' + b.length); return b; } catch (e) { err = e; }
    throw err;
  }
  async function get(ca, url) {   // → webp buffer or null
    if (!/^https:\/\//.test(url || '')) return null; const p = file(ca, url);
    if (has(ca, url)) return fs.promises.readFile(p);
    if (Date.now() - (fail.get(p) || 0) < 20_000) return null;
    if (!busy.has(p)) busy.set(p, (async () => { try { const out = await resize(await grab(url)); await fs.promises.writeFile(p + '.tmp', out); await fs.promises.rename(p + '.tmp', p); return out; } catch (e) { fail.set(p, Date.now()); log('image', ca.slice(0, 10), e.message); return null; } finally { busy.delete(p); } })());
    return busy.get(p);
  }
  return { get, has };
}
