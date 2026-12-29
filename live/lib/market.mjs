// Pure numbers: swaps of one pool → price, 24h / lifetime volume and trades, 24h change, in o1's own market_data shape.
// Checked 22.12.2026 against o1 on all 16 tokens: trades and volume (|quote leg| of the v4 Swap event) match exactly.
export const DAY = 86400_000;
export const SWAP_TOPIC = '0x40e9cecb9f5f1f1c5b9c97dec2917b7ee92e57ba5563708daca94dd84ad7112f';
const word = (h, i) => BigInt('0x' + h.slice(2 + 64 * i, 66 + 64 * i));
const abs = (v) => (v < 0n ? -v : v);

/** raw log → { id (pool), k (unique key), b, i, t (ms), q (|quote| raw, string), p (quote per token) } */
export function parseSwap(log, meta, nowBlock, now = Date.now()) {
  const b = parseInt(log.blockNumber, 16), i = parseInt(log.logIndex, 16);
  const t = log.blockTimestampMs ? parseInt(log.blockTimestampMs, 16) : log.blockTimestamp ? parseInt(log.blockTimestamp, 16) * 1000 : now - Math.max(0, nowBlock - b) * 200;   // Base: a block every 200 ms (Denim)
  const sp = Number(word(log.data, 2)) / 2 ** 96, r = sp * sp;
  return { k: log.transactionHash + ':' + i, b, i, t, q: String(abs(BigInt.asIntN(256, word(log.data, meta.token0 ? 1 : 0)))),
    p: (meta.token0 ? r : 1 / r) * 10 ** (meta.dec - meta.qdec) };
}

export const newRec = (ca) => ({ ca, o1: null, o1At: 0, full: false, n: 0, q: '0', sw: [], prev: null, first: null, last: null });
export const metaOf = (d) => ({ token0: !!d.pool.token_is_currency0, dec: d.token.decimals || 18, qdec: d.launch.quote.decimals || 18, pool: d.launch.pool_id.toLowerCase(),
  quote: String(d.launch.quote.address || '').toLowerCase(), from: d.launch.onchain.block_number });

/** add parsed swaps (any order, repeats are fine as long as they are from the last 24 h) → how many were new */
export function addSwaps(rec, list, now = Date.now()) {
  const seen = new Set(rec.sw.map((s) => s.k)); let added = 0, q = BigInt(rec.q);
  for (const s of list) {
    if (seen.has(s.k)) continue; seen.add(s.k); added++; rec.n++; q += BigInt(s.q); rec.sw.push(s);
  }
  if (added) {
    rec.q = String(q); rec.sw.sort((a, b) => a.b - b.b || a.i - b.i);
    const f = rec.sw[0], l = rec.sw.at(-1);
    if (!rec.first || f.b < rec.first.b) rec.first = { b: f.b, p: f.p };
    if (!rec.last || l.b > rec.last.b || (l.b === rec.last.b && l.i >= rec.last.i)) rec.last = { b: l.b, i: l.i, p: l.p, t: l.t };
  }
  prune(rec, now); return added;
}
export function prune(rec, now = Date.now()) {
  let n = 0; while (n < rec.sw.length && rec.sw[n].t < now - DAY) n++;
  if (n) { rec.prev = rec.sw[n - 1].p; rec.sw.splice(0, n); }
  return n;
}

import { feesOf } from './clanker.mjs';
/** o1-shaped market_data with live numbers. quote = { usd, usd24 } of the paired asset. */
export function market(rec, quote, now = Date.now()) {
  const d = rec.o1, m = d.market_data || {}, qd = 10 ** (d.launch.quote.decimals || 18), usd = quote?.usd || m.quote_price?.usd || 0;
  const px = rec.last?.p ?? m.price?.quote ?? 0;
  const capMul = m.price?.quote ? m.market_cap?.quote / m.price.quote : Number(d.token.total_supply_raw) / 10 ** (d.token.decimals || 18);
  const day = rec.sw.filter((s) => s.t >= now - DAY), dq = day.reduce((a, s) => a + BigInt(s.q), 0n);
  const life = m.activity?.lifetime || {}, trades = rec.full ? rec.n : Math.max(life.trades || 0, rec.n), vol = rec.full ? rec.q : (life.volume_quote_raw || rec.q);
  // fees: o1's own record, carried forward by the volume traded since that record
  const k = Number(life.volume_quote_raw) > 0 ? Math.max(1, Number(vol) / Number(life.volume_quote_raw)) : 1;
  const fee = (m.fee_revenue || []).slice(0, 1).map((f) => { const o = { currency_address: f.currency_address }; for (const x of ['creator_raw', 'referrer_raw', 'platform_raw', 'protocol_raw', 'dividend_redirect_raw']) if (f[x] != null) o[x] = k === 1 ? String(f[x]) : String(BigInt(Math.round(Number(f[x]) * k))); return o; });
  if (d.launchpad === 'clanker') fee.splice(0, 1, feesOf(d, vol));   // Clanker reports no fee totals: the launch's own split over the volume
  const old = rec.prev ?? rec.first?.p ?? px, usd24 = quote?.usd24 || usd;
  const chg = day.length || rec.prev != null ? (old && usd24 ? ((px * usd) / (old * usd24) - 1) * 100 : 0) : 0;
  return {
    price: { quote: px, usd: px * usd }, market_cap: { quote: px * capMul, usd: px * capMul * usd },
    liquidity: m.liquidity?.quote != null ? { quote: m.liquidity.quote, usd: m.liquidity.quote * usd } : null,
    activity: { '24h': { trades: day.length, volume_quote_raw: String(dq), volume_usd: Number(dq) / qd * usd }, lifetime: { trades, volume_quote_raw: String(vol) } },
    last_trade_at: rec.last ? new Date(rec.last.t || Date.parse(m.last_trade_at) || now).toISOString() : m.last_trade_at || null,
    unique_traders_24h: day.length ? Math.min(day.length, m.unique_traders_24h ?? day.length) || null : 0,
    fee_revenue: fee, quote_price: { usd }, change_24h: +chg.toFixed(2),
  };
}
/** the o1 record without the parts no page uses */
export function trim(d) {
  const { market_data, pool = {}, launch = {}, token = {}, ...rest } = d; const { seed, fees, onchain: _p, ...p } = pool; const { onchain: _l, creation_fee, ...l } = launch; const { contract_uri, ...t } = token;
  return { ...rest, token: t, launch: l, pool: p };
}
/** numbers the page shows: a new event goes out only when one of these changes */
export const sig = (m) => [m.price.usd.toPrecision(3), m.market_cap.usd.toPrecision(3), m.activity.lifetime.trades, m.activity.lifetime.volume_quote_raw, m.activity['24h'].trades, m.change_24h.toFixed(1), m.fee_revenue[0]?.creator_raw, m.fee_revenue[0]?.protocol_raw, m.liquidity?.quote].join('|');
