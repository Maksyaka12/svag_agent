// WebSocket log stream for the pool's Swap events (eth_subscribe "logs", filtered by PoolManager + topic0 + poolId).
// Raw WebSocket (Node ≥ 22 global) so connection state is explicit:
//   • coveredFrom = first block from which this connection has delivered every matching log (null = no coverage)
//   • gen increments on every disconnect → a tick that started on an older gen must not trust the buffer
//   • verifiedTo = block number returned by the latest ping over THIS socket. Messages on one socket are ordered, so all
//     log notifications for blocks ≤ verifiedTo arrived before that reply. The worker trusts the buffer only up to it —
//     a half-open socket can never make the cursor skip blocks whose logs were lost.
// On open: subscribe, then read eth_blockNumber = B → coveredFrom = B + 1 (blocks ≤ B are backfilled by HTTP getLogs).
// Liveness: eth_blockNumber ping every PING_MS; no reply in 10 s → close → reconnect with backoff.
export function startLogStream({ url, address, topics, onLog, onState = () => {}, pingMs = 15000 }) {
  const st = { coveredFrom: null, verifiedTo: null, gen: 0, connected: false, stopped: false };
  let ws = null, subId = null, nextId = 10, pingTimer = null, backoff = 2000;
  const waiting = new Map(); // id → resolve
  const rpc = (method, params = []) => new Promise((resolve, reject) => {
    const id = nextId++;
    const t = setTimeout(() => { waiting.delete(id); reject(new Error(method + ' timeout')); }, 10000);
    waiting.set(id, (m) => { clearTimeout(t); m.error ? reject(new Error(m.error.message)) : resolve(m.result); });
    ws.send(JSON.stringify({ jsonrpc: '2.0', id, method, params }));
  });
  const drop = (why) => {
    if (st.coveredFrom !== null || st.connected) { st.gen++; onState({ event: 'down', why }); }
    st.coveredFrom = null; st.verifiedTo = null; st.connected = false; subId = null;
    clearInterval(pingTimer); pingTimer = null;
    for (const [, r] of waiting) r({ error: { message: 'socket closed' } }); waiting.clear();
  };
  function connect() {
    if (st.stopped) return;
    try { ws = new WebSocket(url); } catch (e) { return retry('connect: ' + e.message); }
    ws.onopen = async () => {
      try {
        subId = await rpc('eth_subscribe', ['logs', { address, topics }]);
        const b = BigInt(await rpc('eth_blockNumber'));
        st.connected = true; st.coveredFrom = b + 1n; st.verifiedTo = b; backoff = 2000;
        onState({ event: 'up', coveredFrom: st.coveredFrom });
        pingTimer = setInterval(() => rpc('eth_blockNumber').then((h) => { if (st.connected) st.verifiedTo = BigInt(h); })
          .catch(() => { drop('ping timeout'); try { ws.close(); } catch (e) {} }), pingMs);
      } catch (e) { try { ws.close(); } catch (_) {} }
    };
    ws.onmessage = (ev) => {
      let m; try { m = JSON.parse(typeof ev.data === 'string' ? ev.data : Buffer.from(ev.data).toString()); } catch (e) { return; }
      if (m.id !== undefined && waiting.has(m.id)) { const r = waiting.get(m.id); waiting.delete(m.id); r(m); return; }
      if (m.method === 'eth_subscription' && m.params?.subscription === subId) onLog(m.params.result);
    };
    ws.onerror = () => {}; // onclose follows
    ws.onclose = () => { drop('closed'); retry('closed'); };
  }
  function retry(why) {
    if (st.stopped) return;
    setTimeout(connect, backoff); backoff = Math.min(backoff * 2, 30000);
  }
  connect();
  return { state: st, _kill() { drop('test kill'); try { ws.close(); } catch (e) {} }, stop() { st.stopped = true; drop('stopped'); try { ws && ws.close(); } catch (e) {} } };
}
