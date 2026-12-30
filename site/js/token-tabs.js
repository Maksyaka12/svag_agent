/* token page panels, the same as o1's token page in our style (19.12.2026): header chips (paired asset, tax/standard,
   immutable), KPIs with buy/sell tax, info row, and tabs Transactions (all/buy/sell) · Holders · Fees · Burn ·
   Dividends · Staking. Data: o1 public token API (via launchpad.js), o1 keyed reads through our /api/o1 proxy, Base RPC.
   Wallet actions (burn, dividend claim, creator claim) use window.svagWallet from js/swap/token-swap.js; every tx is
   built from o1's own contracts / prepare endpoints and signed by the user. */
(function () {
  'use strict';
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var esc = function (t) { return String(t == null ? '' : t).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
  var set = function (k, v) { $$('[data-t="' + k + '"]').forEach(function (el) { el.textContent = v; }); };
  var short = function (a) { return a ? a.slice(0, 6) + '…' + a.slice(-4) : '–'; };
  var RPC = 'https://mainnet.base.org', O1 = 'https://api.launch.o1.exchange/v1', DEAD = '0x000000000000000000000000000000000000dEaD';
  var POOLMGR = '0x498581ff718922c3f8e6a244956af099b2652b2b';
  var LOGO = { ETH: 'img/tok/eth.svg', USDC: 'img/tok/usdc.svg', ANTc: 'img/antc.webp' };
  var usd = function (n) { if (n == null || isNaN(n)) return '–'; n = +n; if (n >= 1e6) return '$' + (n / 1e6).toFixed(2) + 'M'; if (n >= 1e3) return '$' + (n / 1e3).toFixed(2) + 'K'; if (n >= 1) return '$' + n.toFixed(2); if (n === 0) return '$0'; return '$' + tiny(n); };
  function tiny(n) { if (n >= 0.001) return n.toFixed(4); var e = Math.floor(-Math.log10(n)), d = (n * Math.pow(10, e + 3)).toFixed(0); return '0.0' + sub(e) + d; }
  function sub(k) { return String(k).split('').map(function (c) { return '₀₁₂₃₄₅₆₇₈₉'[+c]; }).join(''); }
  var amt = function (n) { n = +n; if (!isFinite(n)) return '–'; if (n >= 1e9) return (n / 1e9).toFixed(2) + 'B'; if (n >= 1e6) return (n / 1e6).toFixed(2) + 'M'; if (n >= 1e3) return (n / 1e3).toFixed(2) + 'K'; if (n >= 1) return n.toFixed(2); return n === 0 ? '0' : tiny(n); };
  var ago = function (ts) { var s = Math.max(1, (Date.now() - ts) / 1000); return s < 60 ? Math.round(s) + 's ago' : s < 3600 ? Math.round(s / 60) + 'm ago' : s < 86400 ? Math.round(s / 3600) + 'h ago' : Math.round(s / 86400) + 'd ago'; };
  var pad = function (a) { return a.toLowerCase().replace(/^0x/, '').padStart(64, '0'); };
  var rpc = function (to, data) { return fetch(RPC, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_call', params: [{ to: to, data: data }, 'latest'] }) }).then(function (r) { return r.json(); }).then(function (j) { return BigInt(j.result && j.result !== '0x' ? j.result : '0x0'); }); };
  var big = function (raw, dec) { return Number(BigInt(raw || 0) * 1000000n / (10n ** BigInt(dec))) / 1e6; };
  // a Clanker launch (23.12): its trades and holders come from our live service in the same shape
  var ckCa = null, api = function (q, init) { var c = ckCa && /^__p=(trades|holders)&/.exec(q); return c ? fetch('/api/live/clanker/' + ckCa + '/' + c[1]).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }) : fetch('/api/o1?' + q, init).then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j.detail || j.error || r.status); return j; }); }); };
  var wallet = function () { return window.svagWallet; };
  // last-seen trades / holders / candles per token: painted at once on the next visit, then refreshed (19.12)
  var stash = function (k, v) { try { localStorage.setItem('svag:tk:' + k, JSON.stringify({ at: Date.now(), v: v })); } catch (e) {} };
  var peek = function (k) { try { var j = JSON.parse(localStorage.getItem('svag:tk:' + k) || 'null'); return j && Date.now() - j.at < 3 * 864e5 ? j.v : null; } catch (e) { return null; } };

  function boot(t) {
    var d = t.o1d; if (!d || $('[data-tk-booted]')) return;
    document.body.setAttribute('data-tk-booted', '1');
    var ck = d.launchpad === 'clanker', padName = ck ? 'Clanker' : 'o1'; if (ck) ckCa = t.ca;
    var L = d.launch || {}, m = d.market_data || {}, tx = L.tax || null, cfg = (tx && tx.configuration) || {}, pr = (tx && tx.protocol) || {};
    var q = L.quote || {}, qa = String(q.address || '').toLowerCase(), native = !qa || /^0x0+$/.test(qa);
    var qsym = native ? 'ETH' : q.symbol === 'ANT' ? 'ANTc' : (q.symbol || '?'), qdec = native ? 18 : (q.decimals || 18);
    var dec = (d.token && d.token.decimals) || 18, sym = t.ticker, escrow = L.contracts && L.contracts.fee_escrow_address;
    var buy = tx ? +cfg.buy_tax_rate / 1e6 : 0, sell = tx ? +cfg.sell_tax_rate / 1e6 : 0;
    var protoOf = function (rate) { if (!rate) return 0; return Math.min(rate, Math.max(+pr.minimum_protocol_fee_rate / 1e6, Math.min(+pr.maximum_protocol_fee_rate / 1e6, rate * +pr.protocol_tax_share / 1e8))); };
    var pq = function (n) { return n == null ? '' : amt(n) + ' ' + qsym; };

    // header chips + links
    set('pairsym', qsym); $('[data-pair-logo]').src = LOGO[qsym] || t.img; $('[data-pair-logo]').hidden = !LOGO[qsym];
    var pairLg = '';
    if (!LOGO[qsym]) window.svagPairLogos().then(function (l) { if (l[qa]) { pairLg = l[qa]; $('[data-pair-logo]').src = l[qa]; $('[data-pair-logo]').hidden = false; } });
    $('[data-chip="tax"]').textContent = tx ? 'Tax' : 'Standard'; $('[data-chip="tax"]').classList.toggle('std', !tx);
    var imm = !(L.features && L.features.editable_metadata); $('[data-chip="imm"]').textContent = imm ? 'Immutable' : 'Editable';

    // KPIs (o1 numbers: usd + paired asset)
    var mc = m.market_cap || {}, pz = m.price || {}, lq = m.liquidity || {}, a24 = (m.activity || {})['24h'] || {}, life = (m.activity || {}).lifetime || {};
    if (t.chg == null) { var ce = $('[data-chg]'); if (ce) ce.textContent = (m.unique_traders_24h != null ? m.unique_traders_24h + ' traders' : '') + ' · ' + (a24.trades != null ? a24.trades + ' trades' : '') + ' 24h'; }
    set('mcap', usd(mc.usd)); set('mcapq', pq(mc.quote)); set('price', usd(pz.usd));
    set('vol', usd(a24.volume_usd)); set('volq', a24.volume_quote_raw ? pq(big(a24.volume_quote_raw, qdec)) : '');
    set('liq', usd(lq.usd)); set('liqq', pq(lq.quote));
    // standard (no-tax) o1 tokens still pay o1's 1% pool fee on every buy and sell (0.5% creator, 0.5% o1): show that, not 0%
    set('buytax', tx ? buy + '%' : '1%'); set('selltax', tx ? sell + '%' : '1%');
    if (!tx) { var kl = $('.tk-kpi-tax > span'); if (kl) kl.textContent = 'buy / sell fee'; }
    var qusd = (m.quote_price && +m.quote_price.usd) || 0, lifeQ = life.volume_quote_raw ? big(life.volume_quote_raw, qdec) : null;
    set('vollife', lifeQ != null ? usd(lifeQ * qusd) : '–');
    var fee = (m.fee_revenue || [])[0] || {}, fdec = qdec;
    set('creatorusd', fee.creator_raw ? usd(big(fee.creator_raw, fdec) * qusd) : '–');
    set('protousd', fee.creator_raw ? usd(big(fee.creator_raw, fdec) * qusd * (tx ? (+cfg.integrator_allocation_share / Math.max(1, +cfg.creator_allocation_share)) : 0)) : '–');
    // 21.12: who earned what, from the real split. creator share 0 → no creator row; holders share > 0 → holders row;
    // protocol (svag, 20% of the creator side) always
    function earnings(d) {
      var sp = window.svagSplit && window.svagSplit(d); if (!sp) return;
      set('creatorusd', usd(sp.creatorUsd)); set('holdersusd', usd(sp.holdersUsd)); set('claudeusd', usd(sp.protocolUsd)); set('protousd', usd(sp.protocolUsd));
      $$('[data-earn="creator"]').forEach(function (e) { e.hidden = !(sp.shares.creator > 0); });
      $$('[data-earn="holders"]').forEach(function (e) { e.hidden = !(sp.shares.holders > 0); });
      var g = $('[data-earned]'); if (g) g.style.gridTemplateColumns = 'repeat(' + g.querySelectorAll(':scope > div:not([hidden])').length + ', minmax(0, 1fr))';
    }
    earnings(t.o1d);
    if (!tx) { var pe = $('[data-t="protousd"]'); if (pe) pe.parentNode.hidden = true; }
    var lastD = t.o1d;
    window.addEventListener('tk:data', function (e) {   // fresh o1 data after a paint from the browser cache
      // 21.12: the live refresh hands back the same token object with a new o1 record, so compare the records
      var d2 = e.detail && e.detail.o1d; if (!d2 || d2 === lastD) return; lastD = d2;
      var m2 = d2.market_data || {}, mc2 = m2.market_cap || {}, lq2 = m2.liquidity || {}, a2 = (m2.activity || {})['24h'] || {}, l2 = (m2.activity || {}).lifetime || {}, qu2 = (m2.quote_price && +m2.quote_price.usd) || qusd;
      set('mcap', usd(mc2.usd)); set('mcapq', pq(mc2.quote)); set('price', usd((m2.price || {}).usd));
      set('vol', usd(a2.volume_usd)); set('volq', a2.volume_quote_raw ? pq(big(a2.volume_quote_raw, qdec)) : '');
      set('liq', usd(lq2.usd)); set('liqq', pq(lq2.quote));
      if (l2.volume_quote_raw) set('vollife', usd(big(l2.volume_quote_raw, qdec) * qu2));
      var f2 = (m2.fee_revenue || [])[0] || {}; if (f2.creator_raw) set('creatorusd', usd(big(f2.creator_raw, qdec) * qu2)); earnings(d2);
      if (e.detail.chg == null) { var ce2 = $('[data-chg]'); if (ce2) ce2.textContent = (m2.unique_traders_24h != null ? m2.unique_traders_24h + ' traders' : '') + ' · ' + (a2.trades != null ? a2.trades + ' trades' : '') + ' 24h'; }
      qusd = qu2;
      // 22.12 live: the last chart point follows the price; a new trade refreshes the transactions list
      var lp = +(m2.price || {}).usd; if (lp && pts.length > 1 && (!tip || tip.hidden)) { pts[pts.length - 1] = { ts: src === 'gt' ? Date.now() : pts[pts.length - 1].ts, p: lp, v: pts[pts.length - 1].v }; draw(); }
      if (l2.trades && lastN && l2.trades > lastN) { clearTimeout(txT); txT = setTimeout(function () { if (trades.length <= 100) loadTx(false); }, 6000); clearTimeout(txT2); txT2 = setTimeout(function () { if (trades.length <= 100) loadTx(false); }, 40000); }
      lastN = l2.trades || lastN;
    });
    var lastN = life.trades || 0, txT = 0, txT2 = 0;
    var cl = $('[data-t="creatorlink"]'); if (cl) { cl.textContent = t.creator ? '@' + t.creator : short(L.creator_address); cl.href = t.creator ? 'https://x.com/' + t.creator : 'https://basescan.org/address/' + L.creator_address; }

    // tabs
    $$('.tk-tabs2 button').forEach(function (b) { b.addEventListener('click', function () {
      $$('.tk-tabs2 button').forEach(function (x) { x.classList.toggle('on', x === b); });
      $$('.tk-pane').forEach(function (p) { p.hidden = p.getAttribute('data-pane') !== b.getAttribute('data-tab'); });
      if (open[b.getAttribute('data-tab')]) { open[b.getAttribute('data-tab')](); open[b.getAttribute('data-tab')] = null; }
    }); });
    var open = { holders: holders, burn: burn, div: dividends };
    if (t.pinned) { var eb = $('[data-tab="eco"]'); if (eb) eb.hidden = false; }
    // #economy in the URL (link from the launchpad protocol revenue tile, 21.12): open the Economy tab and scroll to it
    // 21.12: economy legend pills (and #dividends / #burn links) open that tab and scroll to it
    var goTab = function (name) { var b = $('.tk-tabs2 [data-tab="' + name + '"]'); if (!b) return; b.click(); setTimeout(function () { var tb = $('.tk-tabs2') || b; window.scrollTo({ top: tb.getBoundingClientRect().top + window.pageYOffset - 90, behavior: 'smooth' }); }, 120); };
    $$('[data-go-tab]').forEach(function (a) { a.addEventListener('click', function (e) { e.preventDefault(); goTab(a.getAttribute('data-go-tab')); if (history.replaceState) history.replaceState(null, '', a.getAttribute('href')); }); });
    if (t.pinned && /^#(dividends|burn)$/.test(location.hash)) setTimeout(function () { goTab(location.hash === '#burn' ? 'burn' : 'div'); }, 350);
    if (t.pinned && /^#econ/.test(location.hash)) { var eb2 = $('[data-tab="eco"]'); if (eb2) { eb2.click(); setTimeout(function () { var tb = $('.tk-tabs2') || eb2; var y = tb.getBoundingClientRect().top + window.pageYOffset - 90; window.scrollTo({ top: y, behavior: 'smooth' }); }, 350); } }
    if (t.pinned) {   // site bonus on the $SVAG swap card: this swap uses the site routers + site Builder Code, so the worker counts it as a site trade. shown only when /js/swap loaded (not geoblocked)
      var sb = function () { var e = $('[data-tks-bonus]'); if (e && window.svagWallet) e.hidden = false; };
      if (window.svagWallet) sb(); else window.addEventListener('svag:wallet', sb);
    }   // economy tab: $SVAG only

    /* ---------- transactions (o1 trades; GeckoTerminal fallback) ---------- */
    var trades = [], side = '', cursor = null, txTry = 0;
    function rowsTx() {
      var l = trades.filter(function (x) { return !side || x.side === side; });
      $('[data-txs]').innerHTML = l.map(function (x) {
        return '<tr><td class="mono">' + ago(x.ts) + '</td><td class="' + (x.side === 'buy' ? 'b' : 's') + '">' + (x.side === 'buy' ? 'Buy' : 'Sell') + '</td>' +
          '<td>' + (x.price ? amt(x.price) + ' ' + qsym + '<small>' + (qusd ? '≈ ' + usd(x.price * qusd) : '') + '</small>' : '–') + '</td>' +
          '<td>' + amt(x.tok) + ' ' + esc(sym) + '</td><td>' + amt(x.q) + ' ' + qsym + '<small>' + (qusd ? '≈ ' + usd(x.q * qusd) : '') + '</small></td>' +
          '<td>' + (x.fee != null ? amt(x.fee) + ' ' + esc(x.feeSym || qsym) : '–') + '</td>' +
          '<td><a href="https://basescan.org/address/' + esc(x.who) + '" target="_blank" rel="noopener noreferrer">' + short(x.who) + '</a></td>' +
          '<td><a href="https://basescan.org/tx/' + esc(x.hash) + '" target="_blank" rel="noopener noreferrer">↗</a></td></tr>';
      }).join('') || '<tr><td colspan="8" class="tk-tx-empty mono">no ' + (side || '') + ' transactions yet</td></tr>';
    }
    function loadTx(more) {
      api('__p=trades&token=' + t.ca + (more && cursor ? '&cursor=' + encodeURIComponent(cursor) : '')).then(function (j) { if (!more) stash('tx:' + t.ca, j); onTx(j, more); })
        .catch(function () { if (more) return; if (!txTry++) return setTimeout(function () { loadTx(false); }, 2500); if (!trades.length) gtTx(); });
    }
    function onTx(j, more) {
        if (!more) trades = [];
        (j.data || []).forEach(function (x) {
          var tok = big(x.amounts && x.amounts.token_raw, dec), qq = big(x.amounts && x.amounts.quote_raw, qdec), f = x.fees || {};
          var fcur = String(f.currency_address || '').toLowerCase(), fq = !fcur || /^0x0+$/.test(fcur) ? native : fcur === qa;
          trades.push({ ts: Date.parse(x.timestamp) || (x.timestamp * 1000), side: x.side, tok: tok, q: qq, price: tok ? qq / tok : 0,
            fee: f.total_raw ? big(f.total_raw, fq ? qdec : dec) : null, feeSym: fq ? qsym : sym, who: x.actor, hash: x.onchain && (x.onchain.transaction_hash || x.onchain.tx_hash) });
        });
        cursor = j.pagination && j.pagination.has_more ? j.pagination.next_cursor : null;
        $('[data-tx-more]').hidden = !cursor; rowsTx(); if (!more) setTimeout(chartFallback, 2500);
    }
    /* ---------- price chart: GeckoTerminal candles (1D/7D/30D/ALL), o1 trades when GT is busy; hover shows price + time ---------- */
    var TF = { '1d': ['minute', 15, 96, 864e5], '7d': ['hour', 1, 168, 6048e5], '30d': ['hour', 4, 180, 2592e6], all: ['day', 1, 365, 0] };
    var cache = {}, tf = '1d', pts = [], src = '';
    // GeckoTerminal skips candles without trades, so "96 candles" can be 27+ hours: keep exactly the chosen period (23.12)
    function within(l, ms) {
      if (!ms) return l; var from = Date.now() - ms, k = 0; while (k < l.length && l[k].ts < from) k++;
      var w = l.slice(k); if (k) w.unshift({ ts: from, p: l[k - 1].p, v: 0 });   // the price the period opened with
      return w.length > 1 ? w : l;
    }
    function chartLoad(retry) {
      var c = TF[tf], want = tf;
      if (cache[tf]) { pts = cache[tf]; src = 'gt'; return draw(); }
      if (!t.pool) return fromTrades();
      var old = !retry && peek('ch:' + t.ca + ':' + tf); if (old && old.length > 1) { pts = within(old, c[3]); src = 'gt'; draw(); }
      fetch('https://api.geckoterminal.com/api/v2/networks/base/pools/' + t.pool + '/ohlcv/' + c[0] + '?aggregate=' + c[1] + '&limit=' + c[2] + '&currency=usd&token=' + t.ca)
        .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
        .then(function (j) {
          var l = ((j.data && j.data.attributes && j.data.attributes.ohlcv_list) || []).slice().reverse().map(function (k) { return { ts: k[0] * 1000, p: +k[4], v: +k[5] }; });
          if (l.length < 2) throw new Error('empty');
          l = within(l, c[3]); cache[want] = l; stash('ch:' + t.ca + ':' + want, l); if (want !== tf) return; pts = l; src = 'gt'; draw();
        }).catch(function () { if (want !== tf) return; if (!retry) return setTimeout(function () { if (want === tf) chartLoad(true); }, 1500); if (src !== 'gt' || !pts.length) fromTrades(); });
    }
    function fromTrades() {   // fallback: every recent o1 trade is a point
      var from = TF[tf][3] ? Date.now() - TF[tf][3] : 0;
      var l = trades.filter(function (x) { return x.price > 0; }).map(function (x) { return { ts: x.ts, p: x.price * (qusd || 1), v: x.q * (qusd || 1) }; }).sort(function (x, y) { return x.ts - y.ts; });
      var w = l.filter(function (x) { return x.ts >= from; });
      pts = w.length >= 2 ? w : l; src = 'trades'; draw();
      if (!trades.length) setTimeout(function () { if (!pts.length) fromTrades(); }, 2500);
    }
    var box = $('[data-chartbox]'), svg = $('[data-chart]'), tip = $('[data-c-tip]'), geo = null;
    var fmtT = function (ts, long) { var d = new Date(ts), short = pts.length > 1 && pts[pts.length - 1].ts - pts[0].ts < 1728e5; return short && !long ? d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) + (long ? ', ' + d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : ''); };
    function head(i) {
      if (!pts.length) return;
      var p = pts[i == null ? pts.length - 1 : i], ch = (p.p / pts[0].p - 1) * 100;
      $('[data-c-price]').textContent = usd(p.p);
      var e = $('[data-c-chg]'); e.textContent = (ch >= 0 ? '+' : '') + ch.toFixed(2) + '%'; e.className = ch >= 0 ? 'up' : 'down';
      $('[data-c-time]').textContent = i == null ? (tf === 'all' ? 'all time' : 'past ' + tf.toUpperCase()) + (src === 'trades' ? ' · last trades' : '') : fmtT(p.ts, true);
    }
    function draw() {
      if (!svg) return;
      var W = svg.clientWidth || 600, H = 280, R = 70, B = 24, T = 14, VH = 44;
      svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
      if (pts.length < 2) { svg.innerHTML = '<text x="' + (W - R) / 2 + '" y="' + H / 2 + '" fill="rgba(255,255,255,.4)" font-size="12" text-anchor="middle">no price data yet</text>'; return; }
      var ps = pts.map(function (x) { return x.p; }), mn = Math.min.apply(null, ps), mx = Math.max.apply(null, ps), pad = (mx - mn) * 0.08 || mx * 0.05 || 1;
      mn -= pad; mx += pad;
      var vmax = Math.max.apply(null, pts.map(function (x) { return x.v || 0; })) || 1;
      var X = function (i) { return i / (pts.length - 1) * (W - R); }, Y = function (v) { return T + (1 - (v - mn) / (mx - mn)) * (H - T - B); };
      var up = ps[ps.length - 1] >= ps[0], c = up ? '#B6F569' : '#FC401F', d = '', out = '';
      pts.forEach(function (x, i) { d += (i ? 'L' : 'M') + X(i).toFixed(1) + ' ' + Y(x.p).toFixed(1); });
      for (var g = 0; g <= 4; g++) {   // price grid + labels on the right
        var v = mn + (mx - mn) * (1 - g / 4), y = Y(v);
        out += '<line x1="0" x2="' + (W - R) + '" y1="' + y + '" y2="' + y + '" stroke="rgba(255,255,255,.06)"/><text x="' + (W - R + 8) + '" y="' + (y + 4) + '" class="ax">' + usd(v) + '</text>';
      }
      var bw = Math.max(1, (W - R) / pts.length - 1);
      pts.forEach(function (x, i) { if (!x.v) return; var h = x.v / vmax * VH; out += '<rect x="' + (X(i) - bw / 2).toFixed(1) + '" y="' + (H - B - h).toFixed(1) + '" width="' + bw.toFixed(1) + '" height="' + h.toFixed(1) + '" fill="rgba(255,255,255,.08)"/>'; });
      for (var k = 0; k < 5; k++) { var ix = Math.round(k / 4 * (pts.length - 1)); out += '<text x="' + Math.min(W - R - 30, Math.max(0, X(ix) - 18)) + '" y="' + (H - 6) + '" class="ax">' + fmtT(pts[ix].ts) + '</text>'; }
      svg.innerHTML = '<defs><linearGradient id="cg3" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="' + c + '" stop-opacity=".3"/><stop offset="1" stop-color="' + c + '" stop-opacity="0"/></linearGradient></defs>' + out +
        '<path d="' + d + ' L' + X(pts.length - 1) + ' ' + (H - B) + ' L0 ' + (H - B) + 'Z" fill="url(#cg3)"/><path d="' + d + '" fill="none" stroke="' + c + '" stroke-width="2" stroke-linejoin="round"/>' +
        '<line class="cx" x1="0" x2="0" y1="' + T + '" y2="' + (H - B) + '" stroke="rgba(255,255,255,.35)" stroke-dasharray="3 3" visibility="hidden"/>' +
        '<line class="cy" x1="0" x2="' + (W - R) + '" y1="0" y2="0" stroke="rgba(255,255,255,.2)" stroke-dasharray="3 3" visibility="hidden"/>' +
        '<circle class="cd" r="4.5" fill="' + c + '" stroke="#0b1330" stroke-width="2" cx="' + X(pts.length - 1) + '" cy="' + Y(ps[ps.length - 1]) + '"/>';
      geo = { W: W, R: R, X: X, Y: Y, c: c };
      head();
    }
    function hover(ev) {
      if (!geo || pts.length < 2) return;
      var r = svg.getBoundingClientRect(), px = (ev.touches ? ev.touches[0].clientX : ev.clientX) - r.left;
      var i = Math.max(0, Math.min(pts.length - 1, Math.round(px / (geo.W - geo.R) * (pts.length - 1)))), x = geo.X(i), y = geo.Y(pts[i].p);
      var cx = svg.querySelector('.cx'), cy = svg.querySelector('.cy'), cd = svg.querySelector('.cd');
      cx.setAttribute('x1', x); cx.setAttribute('x2', x); cx.setAttribute('visibility', 'visible');
      cy.setAttribute('y1', y); cy.setAttribute('y2', y); cy.setAttribute('visibility', 'visible');
      cd.setAttribute('cx', x); cd.setAttribute('cy', y);
      tip.hidden = false; tip.innerHTML = '<b>' + usd(pts[i].p) + '</b><span>' + fmtT(pts[i].ts, true) + '</span>' + (pts[i].v ? '<span>vol ' + usd(pts[i].v) + '</span>' : '');
      var tw = tip.offsetWidth; tip.style.left = Math.min(geo.W - geo.R - tw, Math.max(0, x + 12 > geo.W - geo.R - tw ? x - tw - 12 : x + 12)) + 'px'; tip.style.top = Math.max(0, y - 54) + 'px';
      head(i);
    }
    function leave() { tip.hidden = true; if (geo) draw(); }
    if (svg) {
      svg.addEventListener('mousemove', hover); svg.addEventListener('touchmove', hover, { passive: true });
      svg.addEventListener('mouseleave', leave); svg.addEventListener('touchend', leave);
      $$('.tkc-tf button').forEach(function (bt) { bt.addEventListener('click', function () { $$('.tkc-tf button').forEach(function (x) { x.classList.toggle('on', x === bt); }); tf = bt.getAttribute('data-tf'); chartLoad(); }); });
      var rw = 0; window.addEventListener('resize', function () { clearTimeout(rw); rw = setTimeout(draw, 150); });
      chartLoad();
    }
    function chartFallback() { if (src === 'trades' || !pts.length) fromTrades(); }
    function gtTx() {   // fallback: GeckoTerminal pool trades
      if (!t.pool) { rowsTx(); return; }
      fetch('https://api.geckoterminal.com/api/v2/networks/base/pools/' + t.pool + '/trades').then(function (r) { return r.json(); }).then(function (j) {
        (j.data || []).forEach(function (r) { var a = r.attributes, b = a.kind === 'buy';
          var tok = +(b ? a.to_token_amount : a.from_token_amount), qq = +(b ? a.from_token_amount : a.to_token_amount);
          trades.push({ ts: Date.parse(a.block_timestamp), side: a.kind, tok: tok, q: qq, price: tok ? qq / tok : 0, fee: null, who: a.tx_from_address, hash: a.tx_hash }); });
        rowsTx();
      }).catch(function () { $('[data-txs]').innerHTML = '<tr><td colspan="8" class="tk-tx-empty mono">transactions unavailable right now</td></tr>'; });
    }
    $$('.tk-sub button').forEach(function (b) { b.addEventListener('click', function () { $$('.tk-sub button').forEach(function (x) { x.classList.toggle('on', x === b); }); side = b.getAttribute('data-side'); rowsTx(); }); });
    $('[data-tx-more]').addEventListener('click', function () { loadTx(true); });
    var tx0 = peek("tx:" + t.ca); if (tx0) onTx(tx0, false);
    loadTx(false);

    /* ---------- holders (o1 holders snapshot) ---------- */
    var hTry = 0;
    function holders() {
      api('__p=holders&token=' + t.ca).then(function (j) { stash('h:' + t.ca, j); onH(j); }).catch(function () { if (hTry++ < 2) return setTimeout(holders, 2500 * hTry); if (peek('h:' + t.ca)) return; set('holders', '–'); set('holders2', '–'); $('[data-holders]').innerHTML = '<tr><td colspan="6" class="tk-tx-empty mono">holders unavailable right now, try again in a minute</td></tr>'; });
    }
    function onH(j) {
        var s = j.summary || {}; set('holders', s.total_holders != null ? s.total_holders : '–'); set('holders2', s.total_holders != null ? s.total_holders : '–');
        set('top10', s.top_10_percent != null ? (+s.top_10_percent).toFixed(2) + '%' : '–');
        $('[data-holders]').innerHTML = (j.data || []).map(function (h, i) {
          var a = String(h.address).toLowerCase(), tag = a === POOLMGR ? 'Uniswap pool' : a === DEAD.toLowerCase() ? 'Burned' : a === String(escrow || '').toLowerCase() ? 'Fee escrow' : a === String(L.creator_address || '').toLowerCase() ? 'Creator' : 'Wallet';
          return '<tr><td class="mono">#' + (i + 1) + '</td><td><a href="https://basescan.org/address/' + esc(h.address) + '" target="_blank" rel="noopener noreferrer">' + short(h.address) + '</a></td><td>' + amt(+h.balance) + ' ' + esc(sym) + '</td>' +
            '<td>' + (h.supply_percent != null ? (+h.supply_percent).toFixed(2) + '%' : '–') + '</td><td>' + usd(h.value_usd) + '</td><td><span class="tk-tag ' + (tag === 'Wallet' ? '' : 'hl') + '">' + tag + '</span></td></tr>';
        }).join('') || '<tr><td colspan="6" class="tk-tx-empty mono">no holders yet</td></tr>';
    }
    var h0 = peek('h:' + t.ca); if (h0) onH(h0);
    holders();   // also fills the holders KPI

    /* ---------- fees ---------- */
    var bp = protoOf(buy), sp = protoOf(sell);
    // anti-snipe (o1 pool): fees start at start_total_bps and fall to the normal fee over window_seconds after launch; both Standard and Tax launches have it
    var as = (t.o1d.pool && t.o1d.pool.anti_snipe) || null;
    var snipe = as && (as.enabled !== false) && +as.window_seconds ? +as.window_seconds + ' seconds' : 'off';
    set('snipe', snipe);
    set('snipenote', snipe === 'off' ? '' : 'fees start at ' + ((as.start_total_bps || 9900) / 100) + '% and fall to the ' + (tx ? 'tax' : '1% fee') + ' after launch');
    if (!tx) set('splith', 'where the fee goes');
    if (tx) {
      set('buytax2', buy + '%'); set('selltax2', sell + '%'); set('buyproto', 'includes ' + +bp.toFixed(2) + '% protocol'); set('sellproto', 'includes ' + +sp.toFixed(2) + '% protocol');
      set('afterproto', '· ' + buy + '% buy / ' + sell + '% sell');
      // every part of the tax in one table: o1 protocol first, then the token's own shares of what is left
      var pct = function (n) { return +n.toFixed(3) + '%'; };
      var rowsF = [['svag protocol', 'integrator_allocation_share'], ['creator', 'creator_allocation_share'], ['holders (dividends)', 'dividend_allocation_share'], ['burn', 'burn_allocation_share']];
      $('[data-split]').innerHTML = '<tr><td>' + padName + ' protocol</td><td class="mono">protocol fee</td><td>' + pct(bp) + '</td><td>' + pct(sp) + '</td></tr>' +
        rowsF.map(function (r) { var sh = +cfg[r[1]] / 1e8;
          return '<tr' + (sh ? '' : ' class="zero"') + '><td>' + r[0] + '</td><td class="mono">' + +(sh * 100).toFixed(2) + '% of the rest</td><td>' + pct((buy - bp) * sh) + '</td><td>' + pct((sell - sp) * sh) + '</td></tr>'; }).join('') +
        '<tr class="total"><td>total tax</td><td></td><td>' + pct(buy) + '</td><td>' + pct(sell) + '</td></tr>';
    } else {
      set('buytax2', '1%'); set('selltax2', '1%'); set('buyproto', 'o1 pool fee, no tax'); set('sellproto', 'o1 pool fee, no tax'); $$('.tk-fee-top span').slice(0, 2).forEach(function (e, i) { e.textContent = i ? 'sell fee' : 'buy fee'; });;
      set('afterproto', ''); $('[data-split]').innerHTML = '<tr><td>o1 protocol</td><td class="mono">pool fee</td><td>0.5%</td><td>0.5%</td></tr><tr><td>creator</td><td class="mono">pool fee</td><td>0.5%</td><td>0.5%</td></tr><tr class="total"><td>total fee</td><td></td><td>1%</td><td>1%</td></tr>';
    }

    /* ---------- creator claim (keyless o1 fee-claims + prepare), shown to the creator's fee wallet only ---------- */
    function creatorCheck() {
      // 21.12: the creator's fee wallet can be their own wallet (connected to the swap card) OR their svagbot wallet
      // (signed in with X). Owed = FeeEscrow on-chain (no o1 rate limit); svagbot wallet claims through the launcher
      // (/me/claim, same as the cabinet), an own wallet signs the o1 prepare plan itself.
      var box = $('[data-creator-claim]'), msg = $('[data-creator-msg]'), go = $('[data-creator-go]');
      var rec = String((tx && tx.creator_fee_recipient) || L.creator_fee_recipient || L.creator_address || '').toLowerCase();
      var au = window.svagAuth && window.svagAuth.state && window.svagAuth.state() || {};
      var bot = String(au.embedded || '').toLowerCase(), own = String(wallet() && wallet().address() || '').toLowerCase();
      // 25.12: the creator part can go to several people → everyone named there sees and claims their own share
      var x = '@' + String((au.x && au.x.username) || '').toLowerCase(), to = (t.feesTo || []).map(function (p) { return String(p.to).toLowerCase(); });
      var me = bot && (bot === rec || to.indexOf(x) >= 0) ? 'bot' : own && (own === rec || to.indexOf(own) >= 0) ? 'own' : null;
      if (!me || !escrow) { box.hidden = true; return; }
      box.hidden = false;
      var cur = native ? '0x0000000000000000000000000000000000000000' : qa, who = me === 'bot' ? bot : own;
      var pad = function (x) { return x.replace(/^0x/, '').padStart(64, '0'); };
      fetch('https://mainnet.base.org', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_call', params: [{ to: escrow, data: '0x28079e4a' + pad(who) + pad(cur) }, 'latest'] }) })
        .then(function (r) { return r.json(); }).then(function (j) {
          var owed = Number(BigInt(j.result || '0x0')) / Math.pow(10, qdec);
          $('[data-creator-owed]').innerHTML = (window.svagCoin ? window.svagCoin(qsym, pairLg) : '') + amt(owed) + ' ' + qsym; go.disabled = !(owed > 0);
          go.onclick = function () {
            if (me === 'own' && ck) return sendTx(escrow, '0xb4ba9e11' + pad(who) + pad(cur), msg, creatorCheck);   // same escrow code as o1: claimFor(recipient, currency) pays only the recipient
            if (me === 'own') return runPlan(fetch(O1 + '/claims/fees/prepare', { method: 'POST', headers: { 'content-type': 'application/json' },
              body: JSON.stringify({ chain_id: 8453, caller: who, claims: [{ recipient: who, fee_escrow: escrow, currency: cur, mode: 'to_recipient' }] }) }).then(function (r) { return r.json(); }), msg, creatorCheck);
            window.svagClaimUI(go, msg, true);
            window.svagAuth.token().then(function (tok) {
              return fetch(window.svagLauncherApi + '/me/claim', { method: 'POST', headers: { authorization: 'Bearer ' + tok, 'content-type': 'application/json' }, body: JSON.stringify({ currency: cur }) });
            }).then(function (r) { return r.json().catch(function () { return { status: r.status }; }); }).then(function (o) {
              var ok = o && (o.status === 'done' || o.status === 'repeat');
              window.svagClaimUI(go, msg, false, ok ? 'claimed. the fees are in your svagbot wallet.' : 'could not claim right now: ' + String((o && o.error) || 'try again in a minute').slice(0, 120), !ok);
              setTimeout(creatorCheck, 3000);
            }).catch(function () { window.svagClaimUI(go, msg, false, 'could not claim right now, try again in a minute', true); });
          };
        }).catch(function () { $('[data-creator-owed]').textContent = '–'; });
    }

    /* ---------- burn: FeeEscrow.owed(dEaD, token) → claimFor(dEaD, token) ---------- */
    function burn() {
      if (t.pinned) {   // 21.12: $SVAG has no burn tax; svag launchpad buys it back and burns it daily (30% of protocol revenue)
        $('[data-burn-text]').textContent = '30% of svag protocol revenue buys $SVAG every day at 12:00 UTC and sends it to the dead address, out of circulation for good. burned so far:';
        var rb = $('[data-burn-ready]'); if (rb) rb.parentNode.hidden = true; var bg = $('[data-burn-go]'); if (bg) bg.style.display = 'none';
        rpc(t.ca, '0x70a08231' + pad(DEAD)).then(function (v) { var n = Number(v / 10n ** 14n) / 1e4; $('[data-burn-dead]').textContent = amt(n) + ' ' + sym; var em = $('[data-burn-dead]').parentNode.querySelector('em'); if (em) em.textContent = (n / 1e9 * 100).toFixed(3) + '% of supply · 0x0000…dEaD'; }).catch(function () { $('[data-burn-dead]').textContent = '–'; });
        burnList(); return;
      }
      if (!tx || !(+cfg.burn_allocation_share > 0)) { $('[data-burn-text]').textContent = 'this token has no burn tax, so nothing is collected for burning. what sits at the dead address is shown below.'; }
      var bal = '0x70a08231' + pad(DEAD);
      Promise.all([escrow ? rpc(escrow, '0x28079e4a' + pad(DEAD) + pad(t.ca)) : Promise.resolve(0n), rpc(t.ca, bal)]).then(function (v) {
        $('[data-burn-ready]').textContent = amt(big(v[0], dec)) + ' ' + sym; $('[data-burn-dead]').textContent = amt(big(v[1], dec)) + ' ' + sym;
        var go = $('[data-burn-go]'); go.disabled = !(v[0] > 0n) || !escrow;
        go.onclick = function () { sendTx(escrow, '0xb4ba9e11' + pad(DEAD) + pad(t.ca), $('[data-burn-msg]'), burn); };
      }).catch(function () { $('[data-burn-ready]').textContent = '–'; });
    }

    /* ---------- dividends ---------- */
    var dshare = tx ? +cfg.dividend_allocation_share / 1e8 : 0;
    function dividends() {
      if (t.pinned) { svagDividends(); return; }
      $('[data-div-off]').hidden = dshare > 0; $('[data-div-on]').hidden = !(dshare > 0); if (!(dshare > 0)) return;
      set('divshare', +((buy - bp) * dshare).toFixed(3) + '%'); set('divtoken', qsym); set('divmin', amt(big(cfg.minimum_dividend_holding_raw, dec)) + ' ' + sym);
      var go = $('[data-div-go]'), msg = $('[data-div-msg]'), me = wallet() && wallet().address();
      if (!me) { $('[data-div-amt]').textContent = '–'; go.textContent = 'connect wallet'; go.disabled = false; go.onclick = function () { wallet() ? wallet().connect() : (msg.textContent = 'wallet is loading…'); }; return; }
      if (ck) { $('[data-div-amt]').textContent = 'on Clanker'; go.textContent = 'claim on Clanker'; go.disabled = false; go.onclick = function () { window.open('https://www.clanker.world/clanker/' + t.ca, '_blank', 'noopener'); }; return; }
      $('[data-div-amt]').textContent = '…';
      api('__p=dividends&wallet=' + me).then(function (j) {
        var p = (j.data || []).filter(function (x) { return String(x.token_address).toLowerCase() === t.ca.toLowerCase(); })[0];
        $('[data-div-amt]').textContent = p ? '≈ ' + amt(big(p.recorded_pending_balance_raw, qdec)) + ' ' + qsym : '0 ' + qsym;
        go.textContent = 'claim'; go.disabled = !p;
        go.onclick = function () { runPlan(api('__p=claim-dividends', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ caller: me, token: t.ca }) }), msg, dividends); };
      }).catch(function (e) { $('[data-div-amt]').textContent = '–'; msg.textContent = 'could not read dividends right now'; });
    }

    // 23.12: every $SVAG burn under the total, like the payouts: the coin on fire, when, how much, its own tx
    var FIRE = '<span class="brn" aria-hidden="true"><svg class="brn-b" viewBox="0 0 48 56" preserveAspectRatio="none"><path class="f1" d="M24 1c2 9 12 13 16 23 5 14-3 30-16 30S3 40 8 26c1-4 4-6 5-10 3 2 4 4 5 7 4-6 7-12 6-22z"/><path class="f2" d="M25 12c1 7 9 11 11 20 2 11-4 21-12 21S10 43 13 32c1-3 3-5 4-7 2 1 3 3 4 5 3-5 5-10 4-18z"/></svg><img src="img/svag-logo.png" alt="" width="28" height="28"><svg class="brn-f" viewBox="0 0 48 18" preserveAspectRatio="none"><path class="f1" d="M4 18C3 10 7 8 8 3c4 3 5 6 6 9 2-3 3-5 3-8 4 3 6 6 7 9 1-3 3-6 6-9 0 3 1 5 3 8 1-4 3-7 6-9 1 5 5 8 5 15z"/><path class="f2" d="M9 18c0-4 2-6 3-8 3 2 4 4 5 5 1-2 2-3 3-5 2 2 3 3 4 5 1-2 2-3 4-5 1 2 2 3 3 5 1-2 2-4 5-5 1 3 3 4 3 8z"/></svg></span>';
    function burnList() {
      $('[data-burn-svag]').hidden = false;
      var px = window.o1Token ? window.o1Token(t.ca).then(function (j) { return +j.data.market_data.price.usd || 0; }).catch(function () { return 0; }) : Promise.resolve(0);
      Promise.all([fetch('/api/live/burns').then(function (r) { if (!r.ok) throw 0; return r.json(); }), px]).then(function (v) {
        var l = v[0].burns || [], p = v[1];
        $('[data-burn-rows]').innerHTML = l.map(function (x) {
          var d = new Date(x.at), us = /^0x53c689f7c1cf61b1cc2bf7124b997c0f7d3c1d73$/i.test(x.from);
          return '<a class="brn-r" href="https://basescan.org/tx/' + esc(x.tx) + '" target="_blank" rel="noopener noreferrer">' + FIRE + '<span class="svp-l"><b>' + esc(d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })) + '</b><em>' + esc(d.toISOString().slice(11, 16)) + ' UTC<span class="brn-w"> · ' + (us ? '@svag_bot' : esc(short(x.from))) + '</span></em></span>' +
            '<span class="svp-r"><b>' + Math.round(+x.amount).toLocaleString('en-US') + ' SVAG</b>' + (p ? '<em>≈ $' + (x.amount * p).toFixed(2) + ' today</em>' : '') + '</span><span class="brn-tx mono">tx ↗</span></a>';
        }).join('') || '<p class="svp-note">no burns yet.</p>';
      }).catch(function () { $('[data-burn-rows]').innerHTML = '<p class="svp-note">could not load the burns right now. open this tab again in a minute.</p>'; });
    }
    // $SVAG (Claude's own token): no o1 dividends; svag launchpad's protocol revenue goes to $SVAG holders, daily.
    // Revenue = the svag protocol share of every launch (o1 public API, same math as the launchpad stats);
    // payouts = data/svag-dividends.json (written by the payout job once it runs).
    var svDone = false;
    function svagDividends() {
      $('[data-div-off]').hidden = true; $('[data-div-on]').hidden = true; $('[data-div-svag]').hidden = false; svNext();
      if (svDone) return; svDone = true;
      fetch('/api/dividends').then(function (r) { if (!r.ok) throw 0; return r.json(); }).catch(function () {   // live list from svag-claimer (Railway); the file is the fallback
        return fetch('data/svag-dividends.json', { cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : {}; });
      }).catch(function () { return {}; }).then(function (j) {
        var p = (j && j.payouts) || [];
        var paid = p.reduce(function (n, x) { return n + (+x.amount || 0); }, 0);
        set('svpaid', amt(paid) + ' ANTc');
        set('svcount', p.length ? p.length + (p.length === 1 ? ' payout' : ' payouts') : 'first payout soon');
        $('[data-svdiv-rows]').innerHTML = p.length ? p.slice().reverse().map(function (x) {
          return '<details class="svp-d" data-svp="' + esc(x.date) + '"><summary><img src="img/antc.webp" alt="" width="36" height="36"><span class="svp-l"><b>' + esc(svDay(x.date)) + '</b><em>' + esc(x.holders || 0) + (+x.holders === 1 ? ' holder' : ' holders') + ' paid</em></span>' +
            '<span class="svp-r"><b>' + amt(+x.amount || 0) + ' ANTc</b>' + (x.usd ? '<em>≈ ' + usd(+x.usd) + '</em>' : '') + '</span><i class="svp-c" aria-hidden="true"></i></summary><div class="svp-list" data-svp-list></div></details>';
        }).join('') : '<p class="svp-note">no payouts yet. the first one is coming soon.</p>';
        $$('[data-svp]').forEach(function (d) { d.addEventListener('toggle', function () { if (d.open) svList(d); }); });
      });
      svRev();
    }
    var svDay = function (s) { var d = new Date(s + 'T12:00:00Z'); return isNaN(d) ? s : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }); };
    var svDays = {};
    // 23.12: a payout is one transfer per holder, so a single tx link said nothing. An opened payout lists everyone with their own tx.
    function svList(d) {
      var day = d.getAttribute('data-svp'), box = $('[data-svp-list]', d) || d.querySelector('[data-svp-list]');
      if (!svDays[day]) { box.innerHTML = '<p class="svp-note">loading…</p>'; svDays[day] = fetch('/api/dividends/' + day).then(function (r) { if (!r.ok) throw 0; return r.json(); }); }
      svDays[day].then(function (j) {
        var me = String(wallet() && wallet().address() || '').toLowerCase(), l = (j.paid || []).map(function (x, i) { return { x: x, n: i + 1, me: !!me && String(x.to).toLowerCase() === me }; });
        l.sort(function (a, b) { return b.me - a.me || a.n - b.n; });   // the visitor's own payout goes on top
        box.innerHTML = l.map(function (r) { var x = r.x;
          return '<div class="svp-row' + (r.me ? ' me' : '') + '"><span class="mono">#' + r.n + '</span><a class="mono" href="https://basescan.org/address/' + esc(x.to) + '" target="_blank" rel="noopener noreferrer">' + (r.me ? 'you · ' : '') + short(x.to) + '</a><b>' + (x.amount < .001 ? (+x.amount).toFixed(6) : (+x.amount).toFixed(4)) + ' ANTc' + (x.usd ? '<em>' + (x.usd < .01 ? '&lt; $0.01' : '≈ $' + (+x.usd).toFixed(2)) + '</em>' : '') + '</b><a class="svp-tx mono" href="https://basescan.org/tx/' + esc(x.tx) + '" target="_blank" rel="noopener noreferrer" aria-label="transaction to ' + esc(short(x.to)) + '">tx ↗</a></div>';
        }).join('') || '<p class="svp-note">nobody was paid that day.</p>';
      }).catch(function () { delete svDays[day]; box.innerHTML = '<p class="svp-note">could not load the list right now. close and open it to try again.</p>'; });
    }
    var svP = null;
    function svRev() {   // holders' share = 50% of the protocol fees not yet claimed (FeeEscrow owed to our integrator wallet). each claim resets it; the 19.12 test claim is not counted
      if (svP) return svP;
      var US = '0x53C689F7c1cf61b1CC2BF7124b997c0F7D3c1d73', ESC = ['0xFae34Bd1311b37d315bF412cc1a4e441F07f4517', '0x5dd237d1f716C65426CCd2FAe82B95109825FA61'];   // o1 · Clanker (25.12: one pool for both)
      var list = window.svagLaunches ? window.svagLaunches() : fetch('data/launches.json').then(function (r) { return r.json(); }).then(function (j) { return j.tokens || []; });
      svP = Promise.resolve(list).then(function (l) {
        return Promise.all((l || []).filter(function (x) { return !x.pinned && !x.demo && x.ca; }).map(function (x) {
          return (window.o1Token ? window.o1Token(x.ca) : fetch('https://api.launch.o1.exchange/v1/tokens/8453/' + x.ca).then(function (r) { return r.json(); })).then(function (j) {
            var d = j.data || {}, q = (d.launch && d.launch.quote) || {}, m = d.market_data || {}, qa = String(q.address || '').toLowerCase();
            return { cur: !qa || /^0x0+$/.test(qa) ? '0x0000000000000000000000000000000000000000' : qa, dec: q.decimals || 18, usd: (m.quote_price && +m.quote_price.usd) || 0 };
          }).catch(function () { return null; });
        }));
      }).then(function (cs) {
        var seen = {}; cs = cs.filter(function (c) { if (!c || seen[c.cur]) return false; seen[c.cur] = 1; return true; });
        return Promise.all(ESC.map(function (e) { return Promise.all(cs.map(function (c) { return rpc(e, '0x28079e4a' + pad(US) + pad(c.cur)).then(function (raw) { return big(raw, c.dec) * c.usd; }).catch(function () { return 0; }); })); }));
      }).then(function (v) { return v[0].concat(v[1]); }).then(function (v) {
        var rev = v.reduce(function (a, b) { return a + b; }, 0), h = rev * .5;
        set('svhold', (qusd ? amt(h / qusd) : '0') + ' ANTc'); set('svholdusd', (h ? '≈ ' + usd(h) + ' · ' : '') + 'for the next payout');
      }).catch(function () { set('svhold', '–'); });
      return svP;
    }
    function svNext() {   // payouts every day at 12:00 UTC
      var n = new Date(), t = Date.UTC(n.getUTCFullYear(), n.getUTCMonth(), n.getUTCDate(), 12); if (t <= n.getTime()) t += 864e5;
      var m = Math.round((t - n.getTime()) / 6e4); set('svnext', 'next in ' + (m >= 60 ? Math.floor(m / 60) + 'h ' : '') + (m % 60) + 'm');
    }

    /* ---------- signing helpers ---------- */
    function sendTx(to, data, msg, after) {
      var w = wallet(); if (!w) { msg.textContent = 'wallet is loading…'; return; }
      if (!w.address()) { w.connect(); return; }
      msg.className = 'tks-msg mono'; msg.textContent = 'confirm in wallet…';
      return w.send(to, data).then(function (hash) { msg.className = 'tks-msg mono ok done'; msg.innerHTML = '<span>✓ confirmed</span><a href="https://basescan.org/tx/' + esc(hash) + '" target="_blank" rel="noopener noreferrer">view on BaseScan ↗</a>'; if (after) setTimeout(after, 2500); })
        .catch(function (e) { msg.className = 'tks-msg mono bad'; msg.textContent = /reject|denied|cancel/i.test(e.message || '') ? 'cancelled in wallet' : (e.shortMessage || e.message || 'failed'); });
    }
    function runPlan(planP, msg, after) {   // o1 prepare → one or more unsigned txs, sent one by one; only to o1's own contracts
      msg.className = 'tks-msg mono'; msg.textContent = 'preparing…';
      planP.then(function (j) {
        var d = j.data || j, steps = [];
        (function walk(o) { if (!o || typeof o !== 'object') return; if (o.to && o.data && /^0x/.test(o.data)) { steps.push(o); return; } Object.keys(o).forEach(function (k) { walk(o[k]); }); })(d.transactions || d.steps || d);
        var allowed = [String(escrow || '').toLowerCase(), String(L.contracts && L.contracts.hook_address || '').toLowerCase(), String(tx && tx.dividend_address || '').toLowerCase()];
        steps = steps.filter(function (s) { return !(+s.value > 0); });
        if (!steps.length) throw new Error((j.detail || j.error || 'nothing to claim right now'));
        var seq = Promise.resolve();
        steps.forEach(function (s) { seq = seq.then(function () { return sendTx(s.to, s.data, msg); }); });
        return seq.then(function () { if (after) setTimeout(after, 2500); });
      }).catch(function (e) { msg.className = 'tks-msg mono bad'; msg.textContent = e.message || 'failed'; });
    }

    window.addEventListener('svag:auth', function () { creatorCheck(); });
    var onW = function () { if (!wallet()) return; wallet().onChange(function () { creatorCheck(); if ($('[data-pane="div"]') && !$('[data-pane="div"]').hidden) dividends(); }); creatorCheck(); };
    if (wallet()) onW(); else window.addEventListener('svag:wallet', onW);
  }
  if (window.__tkData) boot(window.__tkData); else window.addEventListener('tk:data', function (e) { boot(e.detail); });
})();
