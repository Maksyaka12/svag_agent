// The same public feeds svagbot.com itself shows (one place that counts → site, bot and outside agents see the same
// numbers). Read-only, no keys: everything here is already public on the site. Short cache per instance; a feed that is
// down keeps its last good answer for 10 minutes, then the endpoint says 502 instead of guessing.
import { ApiError } from './errors.mjs';

export const SITE = 'https://svagbot.com';
const mem = new Map();
export async function getJson(url, ms = 9000) {
  const r = await fetch(url, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(ms) });
  if (!r.ok) throw Object.assign(new Error('HTTP ' + r.status), { status: r.status });
  return r.json();
}
export async function feed(path, ttl, { url = SITE + path, check = () => true, what = 'data' } = {}) {
  const c = mem.get(url), now = Date.now();
  if (c?.v !== undefined && now - c.at < ttl) return c.v;
  if (c?.p) return c.p;
  const p = (async () => {
    try { const v = await getJson(url).catch(async (e) => { if (e.status === 404) throw e; await new Promise((r) => setTimeout(r, 1200)); return getJson(url); }); if (!check(v)) throw new Error('unexpected answer'); mem.set(url, { at: Date.now(), v }); if (mem.size > 500) mem.delete(mem.keys().next().value); return v; }
    catch (e) {
      if (c?.v !== undefined && now - c.at < 600_000) { mem.set(url, { at: c.at, v: c.v }); return c.v; }
      mem.delete(url); if (e.status === 404) throw new ApiError(404, 'not_found', what + ' not found');
      throw new ApiError(502, 'upstream', what + ' is not answering right now, try again shortly');
    }
  })();
  mem.set(url, { ...(c || {}), p }); return p;
}
export const _resetFeeds = () => mem.clear();
export const live = () => feed('/api/live/state', 5000, { check: (j) => Array.isArray(j.launches) && j.tokens, what: 'launchpad data' });
export const rewardsFeed = () => feed('/api/dividends', 60_000, { check: (j) => Array.isArray(j.payouts), what: 'holder rewards' });
export const rewardsDay = (d) => feed('/api/dividends/' + d, 300_000, { check: (j) => Array.isArray(j.paid), what: 'the payout of ' + d });
export const burnsFeed = () => feed('/api/live/burns', 30_000, { check: (j) => Array.isArray(j.burns), what: 'burns' });
export const winnersFeed = () => feed('/api/prize?winners=1', 30_000, { check: (j) => j.state === 'ok' && Array.isArray(j.winners), what: 'the winners list' });
export const pairsFeed = () => feed('/data/pairs.json', 3600_000, { check: (j) => Array.isArray(j.pairs), what: 'the pairs list' });
