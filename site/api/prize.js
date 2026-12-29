// Same-origin read of the site prize draw (12.12.2026): GET /api/prize?tx=0x… | ?wallet=0x… | ?draw=1&tx=0x… (instant) → forwards to the payout
// worker's public read-only endpoint (Vercel env PRIZE_API_URL, e.g. https://<worker>.up.railway.app). No env → "off" (site stays silent).
// The draw itself happens in the worker (HMAC with a server secret); nothing the browser sends can change the answer.
function send(res, status, body) {
  res.statusCode = status;
  res.setHeader('content-type', 'application/json; charset=utf-8');
  res.setHeader('cache-control', 'no-store');
  res.end(JSON.stringify(body));
}

// GET /api/prize?winners=1 → public winners board for the leaderboard (22.12)
async function winners(res) {
  const base = process.env.PRIZE_API_URL;
  if (!base) return send(res, 200, { state: 'off' });
  try {
    const r = await fetch(base.replace(/\/$/, '') + '/prize/winners', { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(6000) });
    const j = await r.json().catch(() => null);
    if (!r.ok || !j || typeof j.state !== 'string') return send(res, 502, { state: 'error' });
    const list = (Array.isArray(j.winners) ? j.winners : []).map((w) => ({ wallet: w.wallet, usd: w.usd, wonAt: w.wonAt, winTx: w.winTx, status: w.status, sentTx: w.sentTx, sentAt: w.sentAt }));
    res.statusCode = 200;
    res.setHeader('content-type', 'application/json; charset=utf-8');
    res.setHeader('cache-control', 'public, max-age=0, s-maxage=30, stale-while-revalidate=120');
    return res.end(JSON.stringify({ state: j.state, winners: list }));
  } catch (e) { return send(res, 502, { state: 'error' }); }
}

module.exports = async function handler(req, res) {
  if (req.method !== 'GET') return send(res, 405, { state: 'bad' });
  const url = new URL(req.url, 'https://svagbot.com');
  if (url.searchParams.get('winners') === '1') return winners(res);
  const tx = url.searchParams.get('tx'), wallet = url.searchParams.get('wallet');
  const q = tx && /^0x[0-9a-fA-F]{64}$/.test(tx) ? 'tx=' + tx : wallet && /^0x[0-9a-fA-F]{40}$/.test(wallet) ? 'wallet=' + wallet : null;
  if (!q) return send(res, 400, { state: 'bad' });
  const draw = url.searchParams.get('draw') === '1' && q.startsWith('tx=');   // instant draw right after a swap
  const base = process.env.PRIZE_API_URL;
  if (!base) return send(res, 200, { state: 'off' });   // program not connected → the site shows nothing
  try {
    const r = await fetch(base.replace(/\/$/, '') + (draw ? '/prize/draw?' : '/prize?') + q, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(draw ? 12000 : 6000) });
    const j = await r.json().catch(() => null);
    if (!j || typeof j.state !== 'string') return send(res, 502, { state: 'error' });
    // pass only the fields the popup uses
    const out = { state: j.state };
    if (j.state === 'none' && j.small) out.small = true;
    if (j.state === 'win') Object.assign(out, { wallet: j.wallet, usd: j.usd, wonAt: j.wonAt, expiresAt: j.expiresAt, claimed: !!j.claimed, expired: !!j.expired });
    return send(res, 200, out);
  } catch (e) { return send(res, 502, { state: 'error' }); }
};
