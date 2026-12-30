// $SVAG live stats: GeckoTerminal pool API (the same source the site's chart uses), DexScreener as the fallback.
// Keyless, read-only, cached 30 s per instance (GeckoTerminal allows ~30 req/min).
import { SVAG, POOL_ID, TOKENS, tokenInfo } from '../tokens.mjs';
import { ApiError } from '../errors.mjs';
import { supply } from './supply.mjs';

const GT = `https://api.geckoterminal.com/api/v2/networks/base/pools/${POOL_ID}`;
const DS = `https://api.dexscreener.com/latest/dex/pairs/base/${POOL_ID}`;
const TTL = 30_000;
let cache = null;
const num = (v) => (v == null || v === '' || !isFinite(Number(v)) ? null : Number(v));

export function fromGecko(j) {
  const a = j?.data?.attributes; if (!a || !num(a.base_token_price_usd)) throw new Error('gecko: no price');
  const tx = a.transactions?.h24 || {};
  return { priceUsd: num(a.base_token_price_usd), priceAntc: num(a.base_token_price_quote_token), change24hPct: num(a.price_change_percentage?.h24),
    volume24hUsd: num(a.volume_usd?.h24), liquidityUsd: num(a.reserve_in_usd), fdvUsd: num(a.fdv_usd), marketCapUsd: num(a.market_cap_usd) ?? num(a.fdv_usd),
    txns24h: { buys: tx.buys ?? null, sells: tx.sells ?? null, buyers: tx.buyers ?? null, sellers: tx.sellers ?? null }, source: 'geckoterminal' };
}
export function fromDex(j) {
  const p = j?.pair || j?.pairs?.[0]; if (!p || !num(p.priceUsd)) throw new Error('dexscreener: no price');
  const tx = p.txns?.h24 || {};
  return { priceUsd: num(p.priceUsd), priceAntc: num(p.priceNative), change24hPct: num(p.priceChange?.h24), volume24hUsd: num(p.volume?.h24),
    liquidityUsd: num(p.liquidity?.usd), fdvUsd: num(p.fdv), marketCapUsd: num(p.marketCap) ?? num(p.fdv),
    txns24h: { buys: tx.buys ?? null, sells: tx.sells ?? null, buyers: null, sellers: null }, source: 'dexscreener' };
}
const getJson = async (u) => { const r = await fetch(u, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(6000) }); if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); };

export async function tokenStats({ now = Date.now() } = {}) {
  if (cache && now - cache.at < TTL) return cache.data;
  let s; const sup = await supply().catch(() => null);   // burned $SVAG is not in the total; chain down → null, never a wrong number
  try { s = fromGecko(await getJson(GT)); }
  catch (e) { try { s = fromDex(await getJson(DS)); } catch (e2) { if (cache) return { ...cache.data, stale: true }; throw new ApiError(502, 'upstream', 'price sources unavailable, try again shortly'); } }
  const data = { token: { ...tokenInfo(TOKENS.SVAG), name: 'Sovereign Agent', maxSupply: '1000000000', totalSupply: sup?.totalSupply ?? null, circulatingSupply: sup?.circulatingSupply ?? null }, chainId: 8453,
    pool: { id: POOL_ID, pair: 'SVAG/ANTc', type: 'Uniswap v4 (o1 hook)' }, ...s, updatedAt: new Date(now).toISOString(),
    links: { site: 'https://svagbot.com', coingecko: 'https://www.coingecko.com/en/coins/sovereign-agent', dexscreener: `https://dexscreener.com/base/${POOL_ID}`, o1: `https://launch.o1.exchange/token/${SVAG.toLowerCase()}?chain=8453`, basescan: `https://basescan.org/token/${SVAG}` } };
  cache = { at: now, data };
  return data;
}
export const _resetTokenCache = () => { cache = null; };
