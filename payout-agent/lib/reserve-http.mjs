// Read-only reserve signal for the claimer's off-schedule refill. Opt-in: the worker starts it only
// when RESERVE_PORT is set (private network). GET /reserve → the last site-bonus
// guard evaluation already stored in the ledger meta (no RPC, no DB writes, no secrets). Never throws, never blocks a tick.
import http from 'node:http';

export function reservePayload(meta, payout) {
  const r = meta('site_bonus_reserve'), at = meta('site_bonus_at');
  if (r === null || r === undefined || !at) return null;
  return { reserve: String(r), threshold: String(meta('site_bonus_threshold') ?? ''), on: meta('site_bonus') === 'on', at: String(at), payout: payout || null };
}
export function reserveHandler(meta, payout) {
  return (req, res) => {
    try {
      if (req.method !== 'GET' || (req.url || '').split('?')[0] !== '/reserve') { res.writeHead(404); return res.end(); }
      const p = reservePayload(meta, payout);
      if (!p) { res.writeHead(503, { 'content-type': 'application/json' }); return res.end('{"error":"no guard evaluation yet"}'); }
      res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify(p));
    } catch (e) { try { res.writeHead(500); res.end(); } catch (_) {} }
  };
}
export function startReserveServer({ port, meta, payout, log = () => {} }) {
  try {
    const s = http.createServer(reserveHandler(meta, payout));
    s.on('error', (e) => log('reserve endpoint error (ignored):', e.message));
    s.listen(Number(port), '::', () => log(`reserve endpoint on :${port}/reserve (read-only)`));
    s.unref();
    return s;
  } catch (e) { log('reserve endpoint not started:', e.message); return null; }
}
