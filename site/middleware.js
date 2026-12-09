// Vercel Routing Middleware (static site, no framework, no deps) — U.S. geoblock for the swap zone.
// Tokenized stocks are only available in eligible jurisdictions outside of the U.S., so trading on
// svagbot.com trading is off for U.S. visitors.
//   /api/site-status → { country, blocked, reason } (no-store) — the page asks this before loading the swap
//   /js/swap/*       → 451 for blocked or unverified visitors, so the trade UI can't load even if the page is edited
// Fail-closed: no country = blocked. Test override (?region=XX / cookie svag_rg) works ONLY outside production.

export const BLOCKED = ['US', 'PR', 'GU', 'VI', 'AS', 'MP', 'UM']; // U.S. + territories

export function normCountry(v) {
  const c = String(v == null ? '' : v).trim().toUpperCase();
  return /^[A-Z]{2}$/.test(c) ? c : '';
}

// { country, blocked, reason }: reason 'ok' | 'us' | 'unknown'
export function decide(country) {
  const c = normCountry(country);
  if (!c) return { country: null, blocked: true, reason: 'unknown' };
  if (BLOCKED.includes(c)) return { country: c, blocked: true, reason: 'us' };
  return { country: c, blocked: false, reason: 'ok' };
}

// Production (or unknown env) never accepts an override.
export function overrideAllowed(env) {
  return typeof env === 'string' && env !== '' && env !== 'production';
}

function cookie(req, name) {
  const m = (req.headers.get('cookie') || '').match(new RegExp('(?:^|;\\s*)' + name + '=([^;]*)'));
  return m ? decodeURIComponent(m[1]) : null;
}

// Returns { country, override } where override is the raw ?region value (to set/clear the cookie) or null.
export function resolveCountry(req, env) {
  const url = new URL(req.url);
  let country = req.headers.get('x-vercel-ip-country');
  let override = null;
  if (overrideAllowed(env)) {
    const q = url.searchParams.get('region');
    const ck = cookie(req, 'svag_rg');
    if (q != null) { override = q; country = q === 'clear' ? country : q; }
    else if (ck) country = ck;
    if (country === 'none') country = ''; // simulate a failed lookup
  }
  return { country, override };
}

const NO_STORE = 'no-store, max-age=0';

export default function middleware(req) {
  const env = typeof process !== 'undefined' && process.env ? process.env.VERCEL_ENV : undefined;
  const url = new URL(req.url);
  const { country, override } = resolveCountry(req, env);
  const d = decide(country);

  if (url.pathname === '/api/site-status') {
    const headers = { 'content-type': 'application/json; charset=utf-8', 'cache-control': NO_STORE };
    if (override != null) {
      headers['set-cookie'] = override === 'clear'
        ? 'svag_rg=; Path=/; Max-Age=0; Secure; SameSite=Lax'
        : 'svag_rg=' + encodeURIComponent(override) + '; Path=/; Max-Age=3600; Secure; SameSite=Lax';
    }
    return new Response(JSON.stringify(d), { status: 200, headers });
  }

  if (d.blocked) {
    return new Response('trading on svagbot.com isn\'t available in your region.\n', {
      status: 451,
      headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': NO_STORE },
    });
  }
  return new Response(null, { headers: { 'x-middleware-next': '1' } }); // continue to the static file
}

export const config = { matcher: ['/api/site-status', '/js/swap/:path*'] };
