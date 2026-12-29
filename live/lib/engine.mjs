// Engine: launch list (launcher) + token records (o1, budgeted) + swaps (Base RPC) → one snapshot for every visitor.
import fs from 'node:fs'; import path from 'node:path'; import { EventEmitter } from 'node:events';
import { newRec, metaOf, parseSwap, addSwaps, prune, market, trim, sig, SWAP_TOPIC, DAY } from './market.mjs';
export const SVAG = '0xb200000000000000000000c6bfaaf26aad50f901', ZERO = '0x' + '0'.repeat(40), POOL_MANAGER = '0x498581ff718922c3f8e6a244956af099b2652b2b';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)), hex = (n) => '0x' + n.toString(16);

/** several RPCs, the first healthy one is used; an error moves on to the next */
export function makeRpc(urls, f = fetch) {
  let at = 0;
  const one = async (u, method, params) => {
    const r = await f(u, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }), signal: AbortSignal.timeout(8000) });
    const j = await r.json(); if (j.error || j.result == null) throw new Error(j.error?.message || 'empty RPC answer'); return j.result;
  };
  const cap = (u) => (/publicnode/.test(u) ? 45000 : 9000);   // blocks one eth_getLogs may cover
  const fit = async (u, method, params) => {   // a long range on a node with a smaller limit goes in parts
    if (method !== 'eth_getLogs') return one(u, method, params);
    const a = parseInt(params[0].fromBlock, 16), b = parseInt(params[0].toBlock, 16), out = [];
    for (let x = a; x <= b; x += cap(u)) out.push(...await one(u, method, [{ ...params[0], fromBlock: hex(x), toBlock: hex(Math.min(b, x + cap(u) - 1)) }])); return out;
  };
  const rpc = async (method, params) => { let err; for (let k = 0; k < urls.length + 1; k++) { if (k) await sleep(150 * k); try { return await fit(urls[at % urls.length], method, params); } catch (e) { err = e; at++; } } throw new Error('all RPCs failed: ' + err.message); };
  rpc.range = () => cap(urls[at % urls.length]);
  return rpc;
}

export function createEngine({ dir, rpc, getLaunches, getToken, getQuotes, log = () => {}, budget = 8000, reserve = 6000 }) {
  const ev = new EventEmitter(); ev.setMaxListeners(0);
  const st = { recs: {}, launches: [], cursor: 0, quotes: {}, day: '', calls: 0 };
  let remaining = Infinity, dirty = false, seen = 0, lastPoll = 0, sent = {}, seq = Date.now(), deep = 0;
  const file = dir && path.join(dir, 'live.json');
  try { Object.assign(st, JSON.parse(fs.readFileSync(file, 'utf8'))); log('restored', Object.keys(st.recs).length, 'tokens, block', st.cursor); } catch {}
  const save = () => { if (!file || !dirty) return; dirty = false; fs.writeFileSync(file + '.tmp', JSON.stringify(st)); fs.renameSync(file + '.tmp', file); };
  const watched = () => ev.listenerCount('patch') > 0 || Date.now() - seen < 60_000;

  /* ---------- launch list ---------- */
  async function launches() {
    const l = await getLaunches(); if (!Array.isArray(l) || (!l.length && st.launches.length)) return;   // an empty answer never wipes the list
    const old = new Set(st.launches.map((x) => x.token.toLowerCase())), text = JSON.stringify(l);
    if (text !== JSON.stringify(st.launches)) { st.launches = l; dirty = true; if (old.size) ev.emit('launches', l); }
    for (const x of [SVAG, ...l.map((y) => y.token.toLowerCase())]) st.recs[x] ??= newRec(x);
  }

  /* ---------- o1 records: only when something changed, inside a daily budget (the key is shared with launches) ---------- */
  const tries = {};
  function due(now) {
    const w = watched(), out = [], qSeen = new Set();
    for (const r of Object.values(st.recs)) {
      const t = tries[r.ca] || { at: 0, n: 0 };
      if (!r.o1) { if (now - t.at > Math.min(60_000, 3000 * 2 ** t.n)) out.push([0, r]); continue; }
      if (now - t.at < 45_000) continue;
      const lt = r.last?.t || 0, q = String(r.o1.launch.quote.address || '').toLowerCase();
      if (lt && r.o1At < lt + 75_000 && now > lt + 8000) out.push([1, r]);                                   // a trade o1 has not indexed yet
      else if (q && q !== ZERO && !qSeen.has(q) && now - (st.quotes[q]?.at || 0) > (w ? 60_000 : 900_000)) { qSeen.add(q); out.push([2, r]); }   // stock price of the pair
      else if (now - r.o1At > 1800_000) out.push([3, r]);
    }
    return out.sort((a, b) => a[0] - b[0]);
  }
  async function records(now = Date.now()) {
    const day = new Date(now).toISOString().slice(0, 10); if (st.day !== day) { st.day = day; st.calls = 0; remaining = Infinity; }
    for (const [prio, r] of due(now).slice(0, 12)) {
      if (prio && (st.calls >= budget || remaining < reserve)) break;   // launches come first
      const t = (tries[r.ca] ??= { at: 0, n: 0 }); t.at = Date.now(); t.n++; st.calls++;
      try {
        const a = await getToken(r.ca, st.launches.find((x) => x.token.toLowerCase() === r.ca)); if (a.remaining != null) remaining = a.remaining;
        if (a.data?.launch?.pool_id && a.data.pool) {
          r.o1 = a.data; r.o1At = Date.now(); t.n = 0; dirty = true;
          const q = String(a.data.launch.quote.address || '').toLowerCase(), u = +a.data.market_data?.quote_price?.usd;
          if (u && q && q !== ZERO) st.quotes[q] = { ...st.quotes[q], usd: u, at: Date.now() };
        }
      } catch (e) { log('o1', r.ca.slice(0, 10), e.message); }
      await sleep(80);
    }
  }
  async function quotes() { const add = await getQuotes([...new Set(Object.values(st.recs).filter((r) => r.o1).map((r) => String(r.o1.launch.quote.address || ZERO).toLowerCase()))]); for (const [k, v] of Object.entries(add || {})) st.quotes[k] = { ...st.quotes[k], ...v }; }

  /* ---------- swaps ---------- */
  const ready = () => Object.values(st.recs).filter((r) => r.o1);
  const byPool = (l) => new Map(l.map((r) => [r.o1.launch.pool_id.toLowerCase(), r]));
  async function logs(pools, from, to) { return rpc('eth_getLogs', [{ address: POOL_MANAGER, topics: [SWAP_TOPIC, pools], fromBlock: hex(from), toBlock: hex(to) }]); }
  async function history(rec, to) {   // whole life of a token, once; the 24 h list is filled by the same pass
    const m = metaOf(rec.o1), step = 9000 * 5, parts = [], now = Date.now(); for (let b = m.from; b <= to; b += step) parts.push([b, Math.min(b + step - 1, to)]);
    const all = []; let i = 0;
    await Promise.all([0, 1, 2, 3].map(async () => { while (i < parts.length) { const [a, b] = parts[i++]; const cut = rpc.range?.() || step; for (let x = a; x <= b; x += cut) all.push(...await logs([m.pool], x, Math.min(b, x + cut - 1))); } }));
    const f = newRec(rec.ca); addSwaps(f, all.map((l) => parseSwap(l, m, to, now)), now);
    addSwaps(f, rec.sw.filter((s) => s.b > to), now);   // swaps that came in while the scan was running
    Object.assign(rec, { full: true, n: f.n, q: f.q, sw: f.sw, prev: f.prev, first: f.first, last: f.last }); dirty = true;
  }
  let polling = false;
  async function poll() {
    if (polling) return; polling = true;
    try {
      const now = Date.now(); if (now - lastPoll < (watched() ? 1400 : 20_000)) return; lastPoll = now;
      const rs = ready(); if (!rs.length) return;
      const head = parseInt(await rpc('eth_blockNumber', []), 16); if (!st.cursor) st.cursor = head;
      // a node behind the load balancer can lag: every poll looks back 12 s, once a minute 5 min
      const back = now - deep > 60_000 ? 1500 : 60; if (back > 60) deep = now;
      const map = byPool(rs), pools = [...map.keys()];
      for (let a = Math.max(0, st.cursor - back); a <= head;) {
        const b = Math.min(head, a + (rpc.range?.() || 9000) - 1), got = await logs(pools, a, b), per = new Map();
        for (const l of got) { const r = map.get(l.topics[1].toLowerCase()); if (r) per.set(r, [...(per.get(r) || []), parseSwap(l, metaOf(r.o1), head, now)]); }
        for (const [r, sw] of per) if (addSwaps(r, sw.filter((s) => s.t > now - DAY + 600_000), now)) dirty = true;
        a = b + 1; st.cursor = Math.max(st.cursor, b);
      }
      for (const r of rs) if (!r.full) await history(r, st.cursor);
    } finally { polling = false; }
  }

  /* ---------- what visitors get ---------- */
  const q24 = (r) => { const q = st.quotes[String(r.o1.launch.quote.address || ZERO).toLowerCase()]; return q && { usd: q.usd, usd24: q.usd24 }; };
  const isReady = () => { const l = Object.values(st.recs); return l.length > 0 && l.filter((r) => r.o1).length >= l.length * 0.9 && l.every((r) => !r.o1 || r.full); };
  const m = (r) => market(r, q24(r));
  function snapshot() { seen = Date.now(); const tokens = {}; for (const r of ready()) if (r.full) tokens[r.ca] = { ...trim(r.o1), market_data: m(r) }; return { seq, at: Date.now(), launches: st.launches, tokens }; }
  function push() {
    const out = {}, fresh = {};
    for (const r of ready()) { if (!r.full) continue; if (prune(r)) dirty = true; const x = m(r), s = sig(x); if (sent[r.ca] === s) continue; if (sent[r.ca] === undefined) fresh[r.ca] = { ...trim(r.o1), market_data: x }; else out[r.ca] = x; sent[r.ca] = s; }
    if (Object.keys(out).length || Object.keys(fresh).length) { seq++; ev.emit('patch', { seq, at: Date.now(), market: out, tokens: fresh }); }
  }
  const loop = (name, fn, ms) => { let stop = false; (async () => { while (!stop) { try { await fn(); } catch (e) { log(name, e.message); } await sleep(typeof ms === 'function' ? ms() : ms); } })(); return () => { stop = true; }; };
  function start() {
    const s = [loop('launches', launches, () => (watched() ? 4000 : 20_000)), loop('o1', records, 1000), loop('swaps', poll, 300), loop('quotes', quotes, () => (watched() ? 10_000 : 60_000)), loop('push', async () => push(), 500), loop('save', async () => save(), 20_000)];
    return () => { s.forEach((f) => f()); dirty = true; save(); };
  }
  return { st, ev, start, launches, records, poll, quotes, push, snapshot, isReady, watched, save, status: () => ({ ready: isReady(), tokens: ready().length, cursor: st.cursor, o1_calls_today: st.calls, o1_left: remaining === Infinity ? null : remaining, viewers: ev.listenerCount('patch') }) };
}
