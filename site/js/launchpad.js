/* svag launchpad: list + token page. Data: data/launches.json (preview) → later the launcher API.
   Live numbers for real tokens: GeckoTerminal public API (already allowed in the site CSP). */
(function () {
  'use strict';
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var GT = 'https://api.geckoterminal.com/api/v2/networks/base/';
  // GeckoTerminal free API is ~30 calls/min per visitor; on a refusal wait and retry twice so the page doesn't stay empty
  function gtFetch(url, n) { n = n == null ? 2 : n; return fetch(url).then(function (r) { if (!r.ok) throw new Error(r.status); return r; }).catch(function (e) { if (n <= 0) throw e; return new Promise(function (ok) { setTimeout(ok, 1200); }).then(function () { return gtFetch(url, n - 1); }); }); }

  // paired-asset chip with the asset's real logo (ETH, USDC, ANTc); other assets show the ticker only
  var PAIR_LOGO = { ETH: 'img/tok/eth.svg', WETH: 'img/tok/eth.svg', USDC: 'img/tok/usdc.svg', ANTc: 'img/antc.webp', ANT: 'img/antc.webp' };
  // every other pair (KO, NVDA…): the same logo files as the pair picker
  var pairsP = $('[data-lp-grid]') ? fetch('data/pairs.json').then(function (r) { return r.json(); }).then(function (j) { j.pairs.forEach(function (p) { if (p[3] && !PAIR_LOGO[p[0]]) PAIR_LOGO[p[0]] = 'img/pairs/' + p[3] + '.webp'; }); }).catch(function () {}) : null;
  function pairChip(p) { var l = PAIR_LOGO[p]; return '<i class="tile-pair mono">' + (l ? '<img src="' + l + '" alt="">' : '') + esc(p === 'ANT' ? 'ANTc' : p) + '</i>'; }
  function esc(t) { return String(t == null ? '' : t).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function usd(n) { if (n == null || isNaN(n)) return '–'; n = +n; return n >= 1e6 ? '$' + (n / 1e6).toFixed(2) + 'M' : n >= 1e3 ? '$' + (n / 1e3).toFixed(1) + 'K' : '$' + n.toFixed(n < 1 ? 4 : 0); }
  function ago(iso) { var s = (Date.now() - Date.parse(iso)) / 1000; return s < 3600 ? Math.max(1, Math.round(s / 60)) + 'm' : s < 86400 ? Math.round(s / 3600) + 'h' : Math.round(s / 86400) + 'd'; }
  function short(a) { return a.slice(0, 6) + '…' + a.slice(-4); }

  function live(t) {   // fills mcap / vol / chg / img for real tokens; demo tokens keep their sample numbers
    if (t.demo || (t.o1d && t.o1d.market_data && t.o1d.market_data.change_24h != null)) return Promise.resolve(t);   // 22.12: the live service already has the 24h change
    return gtFetch(GT + 'tokens/' + t.ca + '?include=top_pools', { headers: { accept: 'application/json' } }).then(function (r) { return r.ok ? r.json() : null; }).then(function (j) {
      if (!j || !j.data) return t;
      var a = j.data.attributes || {};
      if (!t.o1) { t.mcap = +(a.market_cap_usd || a.fdv_usd) || t.mcap; t.vol = +(a.volume_usd && a.volume_usd.h24) || 0; t.price = +a.price_usd || null; }
      if (a.image_url && /^https:\/\//.test(a.image_url) && !/missing/.test(a.image_url)) t.remoteImg = a.image_url;
      var p = (j.included || [])[0]; if (p && p.attributes) { t.chg = +(p.attributes.price_change_percentage && p.attributes.price_change_percentage.h24) || 0; t.pool = p.attributes.address; }
      return t;
    }).catch(function () { return t; });
  }
  var O1 = 'https://api.launch.o1.exchange/v1/tokens/8453/';
  function o1(t, fresh) {   // o1 launchpad API (public, CORS ok): price, mcap, liquidity, lifetime volume, fees, supply, image
    if (t.demo) return Promise.resolve(t);
    return (window.o1Token ? window.o1Token(t.ca, fresh) : fetch(O1 + t.ca).then(function (r) { return r.ok ? r.json() : null; })).then(function (j) {
      var d = j && j.data; if (!d) return t;
      var m = d.market_data || {}, q = (d.launch && d.launch.quote) || {}, qu = (m.quote_price && +m.quote_price.usd) || 0, dec = Math.pow(10, q.decimals || 18);
      var act = m.activity || {}, life = act.lifetime || {}, day = act['24h'] || {};
      var cfg = (d.launch && d.launch.tax && d.launch.tax.configuration) || {};
      var fee = (m.fee_revenue || [])[0] || {};
      t.o1 = d; t.quote = q.symbol || t.pair;
      if (m.change_24h != null) t.chg = m.change_24h;
      t.o1 = true; t.o1d = d; t.pad = d.launchpad || t.pad; if (!t.img || /^https:/.test(t.img)) t.img = (d.token && d.token.image_url) || 'img/svag-logo.png'; if (d.launch && d.launch.pool_id && !t.pool) t.pool = d.launch.pool_id; t.price = (m.price && +m.price.usd) || t.price; t.mcap = (m.market_cap && +m.market_cap.usd) || t.mcap;
      t.liq = (m.liquidity && +m.liquidity.usd) || null; t.vol = day.volume_usd != null ? +day.volume_usd : t.vol || 0;
      t.volLife = life.volume_quote_raw ? +life.volume_quote_raw / dec * qu : t.vol;
      t.trades = life.trades || day.trades || null; t.traders24 = m.unique_traders_24h || null;
      t.creatorUsd = fee.creator_raw ? +fee.creator_raw / dec * qu : 0;
      var cs = +cfg.creator_allocation_share || 0, is = +cfg.integrator_allocation_share || 0;
      t.claudeUsd = cs ? t.creatorUsd * is / cs : 0;   // old estimate (kept for tokens without a tax config)
      var sp = window.svagSplit && window.svagSplit(d);   // 21.12: real split (creator / holders / burn / svag protocol)
      t.split = sp; t.holdersUsd = sp ? sp.holdersUsd : 0; if (sp) { t.claudeUsd = sp.protocolUsd; t.burnUsd = sp.burnUsd; }
      t.tradesLife = +life.trades || 0;
      t.tax = cfg.buy_tax_rate ? +cfg.buy_tax_rate / 1e6 : null; t.taxCfg = cfg; t.protoCfg = (d.launch && d.launch.tax && d.launch.tax.protocol) || null;
      t.supply = d.token && d.token.total_supply_raw ? +d.token.total_supply_raw / Math.pow(10, d.token.decimals || 18) : null;
      t.createdAt = d.launch && d.launch.created_at; t.creatorAddr = d.launch && d.launch.creator_address;
      return t;
    }).catch(function () { return t; });
  }
  // last-seen token data in localStorage: pages paint at once from it, then refresh (19.12)
  var KS = 'svag:lp:v5';  // v5 23.12: launchpad (o1 / Clanker)  // v4 21.12: launch posts (BORN FROM) added;   // v2 20.12: $SVAG born-from post changed
  function stash(l) { try { localStorage.setItem(KS, JSON.stringify({ at: Date.now(), l: l })); } catch (e) {} return l; }
  function peek() { try { var j = JSON.parse(localStorage.getItem(KS) || 'null'); return j && Date.now() - j.at < 7 * 864e5 ? j.l : null; } catch (e) { return null; } }
  function load(fast, fresh) { return window.svagLaunches().then(function (tokens) { return Promise.all(tokens.map(function (t) { return o1(t, fresh).then(function (t) { return fast ? t : Promise.race([live(t), new Promise(function (ok) { setTimeout(function () { ok(t); }, 1500); })]); }); })); }).then(stash); }

  var CRYPTO = { ETH: 1, WETH: 1, USDC: 1, cbBTC: 1, USDT: 1 };
  function isStock(t) { return !!t.pair && !CRYPTO[t.pair]; }
  function tile(t, i) {
    var up = (t.chg || 0) >= 0, href = t.href || ('/token?ca=' + t.ca);
    var pad = window.svagPad[t.pad] ? t.pad : 'o1', lg = window.svagPadLg(pad);   // 23.12: where it was launched instead of "live"
    var badge = t.pinned ? '<i class="tile-real tile-pin tile-pad mono">' + lg + 'Claude' + "'" + 's token</i>' : t.demo ? '<i class="tile-demo mono">example</i>' : '<i class="tile-real tile-pad p-' + pad + '" title="launched on ' + window.svagPad[pad].name + '">' + lg + window.svagPad[pad].name + '</i>';
    return '<li class="tile reveal-up in' + (t.pinned ? ' is-pin' : '') + '" data-ca="' + esc(String(t.ca).toLowerCase()) + '" style="--d:' + (i * 50) + 'ms"><a href="' + esc(href) + '">' +
      '<div class="tile-img"><img data-tok="' + esc(t.ticker) + '" src="' + esc(t.img) + '" alt="" loading="lazy">' + badge + pairChip(t.pair || 'ETH') + '</div>' +
      '<div class="tile-body"><div class="tile-name"><b>' + esc(t.name) + '</b><span class="mono">$' + esc(t.ticker) + '</span></div>' +
      '<div class="tile-nums"><span><em class="mono">mcap</em><i class="tv" data-v="mcap">' + usd(t.mcap) + '</i></span><span><em class="mono">24h vol</em><i class="tv" data-v="vol">' + usd(t.vol) + '</i></span>' +
      '<span class="' + (up ? 'up' : 'down') + '" data-chgbox><em class="mono">24h</em><i class="tv" data-v="chg">' + (t.chg == null ? '–' : (up ? '+' : '') + t.chg.toFixed(1) + '%') + '</i></span></div>' +
      '<div class="tile-foot"><span class="tile-via ' + t.via + '">' + (t.via === 'x' ? 'via X post' : 'via chat') + '</span><span>@' + esc(t.creator) + ' · ' + ago(t.at) + '</span></div></div></a></li>';
  }

  /* ---------- list page: o1-like filters; $SVAG always first ---------- */
  if (window.svagImgFix) window.svagImgFix(document);
  var grid = $('[data-lp-grid]');
  if (grid) {
    var all = [], st = { kind: 'all', sort: 'trending', pad: '', asset: '', q: '' };
    var score = { trending: function (t) { return (t.vol || 0) * (1 + Math.max(t.chg || 0, 0) / 100); }, vol: function (t) { return t.vol || 0; },
      new: function (t) { return Date.parse(t.at) || 0; }, liq: function (t) { return t.liq || (t.mcap || 0) * 0.4; } };
    var draw = function () {
      var pin = all.filter(function (t) { return t.pinned && (!st.pad || (t.pad || 'o1') === st.pad); });
      var l = all.filter(function (t) {
        if (t.pinned) return false;
        if (st.kind === 'crypto' && isStock(t)) return false; if (st.kind === 'stocks' && !isStock(t)) return false;
        if (st.pad && (t.pad || 'o1') !== st.pad) return false; if (st.asset && t.pair !== st.asset) return false;
        if (!st.q) return true; return (t.name + ' ' + t.ticker + ' ' + t.creator + ' ' + t.ca).toLowerCase().indexOf(st.q) >= 0;
      });
      var sc = score[st.sort];
      l.sort(function (a, b) { return (a.demo ? 1 : 0) - (b.demo ? 1 : 0) || sc(b) - sc(a); });   // real launches before examples
      grid.innerHTML = pin.concat(l).map(tile).join(''); $('[data-lp-empty]').hidden = pin.length + l.length > 0;
    };
    var group = function (sel, key, attr) { $$(sel + ' button').forEach(function (b) { b.addEventListener('click', function () {
      $$(sel + ' button').forEach(function (x) { x.classList.toggle('on', x === b); }); st[key] = b.getAttribute(attr); draw(); }); }); };
    group('.lpf-tabs', 'kind', 'data-kind'); group('.lpf-sort', 'sort', 'data-sort');
    $$('.lpf-view button').forEach(function (b) { b.addEventListener('click', function () {
      $$('.lpf-view button').forEach(function (x) { x.classList.toggle('on', x === b); }); grid.setAttribute('data-view', b.getAttribute('data-view')); }); });
    // 23.12: own dropdowns (the browser's <select> list ignored our design): button + list, mouse, touch and keyboard
    var dds = [], dropdown = function (key, first, change) {
      var root = $('[data-dd="' + key + '"]'), name = root.getAttribute('data-dd-label'), items = [], val = '', sig = '';
      root.innerHTML = '<button type="button" class="dd-b" aria-haspopup="listbox" aria-expanded="false"></button><ul class="dd-l" role="listbox" hidden></ul>';
      var b = root.firstChild, ul = root.lastChild;
      var row = function (it) { return (it.lg || '') + '<span>' + esc(it.t) + '</span>'; };
      var cur = function () { return items.filter(function (i) { return i.v === val; })[0] || items[0]; };
      var paintB = function () { b.innerHTML = row(cur()); b.setAttribute('aria-label', name + ': ' + cur().t); b.classList.toggle('set', !!val);
        ul.innerHTML = items.map(function (i) { return '<li role="option" tabindex="-1" data-v="' + esc(i.v) + '" aria-selected="' + (i.v === val) + '">' + row(i) + '</li>'; }).join(''); };
      var open = function (on, back) { if (on) dds.forEach(function (f) { f(false); }); ul.hidden = !on; b.setAttribute('aria-expanded', String(on)); if (on) (ul.querySelector('[aria-selected="true"]') || ul.firstChild).focus({ preventScroll: true }); else if (back) b.focus(); };
      dds.push(open);
      var pick = function (li) { val = li.getAttribute('data-v'); paintB(); open(false, true); change(val); };
      b.addEventListener('click', function () { open(ul.hidden); });
      b.addEventListener('keydown', function (e) { if (e.key === 'ArrowDown') { e.preventDefault(); open(true); } });
      ul.addEventListener('click', function (e) { var li = e.target.closest('li'); if (li) pick(li); });
      ul.addEventListener('keydown', function (e) {
        var li = document.activeElement, to = e.key === 'ArrowDown' ? li.nextSibling : e.key === 'ArrowUp' ? li.previousSibling : null;
        if (to) to.focus(); if (/^Arrow/.test(e.key)) e.preventDefault();
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(li); } if (e.key === 'Escape') open(false, true); if (e.key === 'Tab') open(false);
      });
      document.addEventListener('click', function (e) { if (!ul.hidden && !root.contains(e.target)) open(false); });
      return function (l) { var n = JSON.stringify(l); if (n === sig) return; sig = n; items = [{ v: '', t: first }].concat(l); paintB(); if (!ul.hidden) open(true); };
    };
    var setPads = dropdown('pad', 'All launchpads', function (v) { st.pad = v; draw(); }), setAssets = dropdown('asset', 'All assets', function (v) { st.asset = v; draw(); });
    setPads(Object.keys(window.svagPad).map(function (k) { return { v: k, t: window.svagPad[k].name, lg: window.svagPadLg(k) }; })); setAssets([]);
    pairsP.then(function () { if (all.length) paint(all); });
    $('[data-lp-q]').addEventListener('input', function (e) { st.q = e.target.value.trim().toLowerCase(); draw(); });
    grid.innerHTML = '<li class="tile-skel"></li><li class="tile-skel"></li><li class="tile-skel"></li>';
    var lc = peek(); if (lc) paint(lc);
    // 24h % comes from GeckoTerminal (o1 has none): a failed or slow call must not wipe the last known value
    var lastChg;
    function keepChg(l) { if (!lastChg) { lastChg = {}; (peek() || []).forEach(function (t) { if (t.chg != null) lastChg[t.ca.toLowerCase()] = t.chg; }); } l.forEach(function (t) { var k = t.ca.toLowerCase(); if (t.chg != null) lastChg[k] = t.chg; else if (lastChg[k] != null) t.chg = lastChg[k]; }); }
    load().then(paint);
    // 21.12: live numbers like o1: every 15 s (tab visible) fresh o1 data, tiles + stats updated in place,
    // a changed value flashes green (up) or red (down)
    var flash = function (el, dir) { if (!el || !dir) return; el.classList.remove('tick-up', 'tick-down'); void el.offsetWidth; el.classList.add(dir > 0 ? 'tick-up' : 'tick-down'); };
    // 22.12: the live service tells the page when something changed; the timer is only for when it is down
    var tick = 0, L0 = window.svagLive || {};
    window.addEventListener('svag:live', function (e) { if (e.detail.list) load(true, true).then(paint); else update(true); });
    setInterval(function () { if (!document.hidden && !L0.ok) update(); }, 60000);
    function update(fast) {
      var withChg = tick++ % 4 === 3;   // GeckoTerminal at most once a minute (its free limit), o1 every 15 s
      var before = {}; (all || []).forEach(function (t) { before[t.ca.toLowerCase()] = { mcap: t.mcap, vol: t.vol, chg: t.chg }; });
      load(fast || !withChg, true).then(function (l) {
        if (l.length !== all.length) return paint(l);
        keepChg(l); all = l; stats(l);
        l.forEach(function (t) {
          var li = grid.querySelector('li[data-ca="' + t.ca.toLowerCase() + '"]'), b = before[t.ca.toLowerCase()] || {}; if (!li) return;
          var v = function (k) { return li.querySelector('[data-v="' + k + '"]'); };
          if (v('mcap') && usd(t.mcap) !== v('mcap').textContent) { v('mcap').textContent = usd(t.mcap); flash(v('mcap'), (t.mcap || 0) - (b.mcap || 0)); }
          if (v('vol') && usd(t.vol) !== v('vol').textContent) { v('vol').textContent = usd(t.vol); flash(v('vol'), (t.vol || 0) - (b.vol || 0)); }
          if (v('chg') && t.chg != null) { var up = t.chg >= 0, txt = (up ? '+' : '') + t.chg.toFixed(1) + '%'; if (txt !== v('chg').textContent) { v('chg').textContent = txt; var bx = li.querySelector('[data-chgbox]'); bx.classList.toggle('up', up); bx.classList.toggle('down', !up); flash(v('chg'), t.chg - (b.chg || 0)); } }
        });
      });
    }
    function paint(l) {
      keepChg(l); all = l; draw();
      var pairs = {}; l.forEach(function (t) { pairs[t.pair || 'ETH'] = 1; });
      setAssets(Object.keys(pairs).sort().map(function (p) { return { v: p, t: p, lg: PAIR_LOGO[p] ? '<img class="dd-i" src="' + PAIR_LOGO[p] + '" alt="">' : '<i class="dd-i">' + esc(p.charAt(0)) + '</i>' }; }));
      stats(l);
      if (l.some(function (t) { return t.demo; })) $('[data-lp-note]').textContent = 'tiles marked "example" are previews of how launches look. real launches come first.';
    }
    function stats(l) {
      // 22.12: a total is shown only when every token is in it. a half-loaded list used to show e.g. 83 trades of 1,600
      if (l.some(function (t) { return !t.demo && !t.pinned && t.volLife == null; })) return;
      var real = l.filter(function (t) { return !t.demo && !t.pinned; }), sum = function (k) { return real.reduce(function (n, t) { return n + (+t[k] || 0); }, 0); };
      $('[data-stat="count"]').textContent = real.length; $('[data-stat="vol"]').textContent = usd(sum('volLife'));
      $('[data-stat="creators"]').textContent = usd(sum('creatorUsd')); $('[data-stat="claude"]').textContent = usd(sum('claudeUsd'));
      var st = function (k, v) { var e = $('[data-stat="' + k + '"]'); if (e) e.textContent = v; };
      st('holders', usd(sum('holdersUsd'))); st('trades', Math.round(sum('tradesLife')).toLocaleString('en-US'));
      if (l.some(function (t) { return t.demo; })) $('[data-lp-note]').textContent = 'tiles marked "example" are previews of how launches look. real launches come first.';
    }
  }

  /* ---------- $SVAG card: price from o1, burned = balance of 0x…dEaD on Base ---------- */
  var svc = $('.svc');
  if (svc) {
    var SVAG = '0xb200000000000000000000c6BFaaf26aAd50f901', DEAD = '000000000000000000000000000000000000dead';
    var setS = function (k, v) { var el = $('[data-svag="' + k + '"]'); if (el) el.textContent = v; };
    var big = function (n) { return n >= 1e9 ? (n / 1e9).toFixed(2) + 'B' : n >= 1e6 ? (n / 1e6).toFixed(2) + 'M' : n >= 1e3 ? (n / 1e3).toFixed(1) + 'K' : n.toFixed(0); };
    var priceS = function () { return (window.o1Token ? window.o1Token(SVAG) : fetch(O1 + SVAG).then(function (r) { return r.json(); })).then(function (j) {
      var m = j.data.market_data, p = +m.price.usd;
      setS('price', '$' + p.toPrecision(3)); setS('mcap', usd(+m.market_cap.usd)); setS('vol', usd(+m.activity['24h'].volume_usd)); return p;
    }).catch(function () { return 0; }); }, px = priceS();
    window.addEventListener('svag:live', function (e) { if (e.detail.cas.indexOf(SVAG.toLowerCase()) >= 0) priceS(); });
    var burned = fetch('https://mainnet.base.org', { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_call', params: [{ to: SVAG, data: '0x70a08231000000000000000000000000' + DEAD }, 'latest'] }) })
      .then(function (r) { return r.json(); }).then(function (j) { return Number(BigInt(j.result) / 100000000000000n) / 1e4; }).catch(function () { return null; });
    Promise.all([px, burned]).then(function (v) {
      if (v[1] == null) return;
      setS('burned', big(v[1]) + ' SVAG'); setS('burnpct', (v[1] / 1e9 * 100).toFixed(3) + '%'); setS('burnusd', v[0] ? usd(v[1] * v[0]) : '–');
    });
  }

  /* ---------- home: latest launches ---------- */
  var mini = $('[data-lp-mini]');
  if (mini) load().then(function (l) { var me = (new URLSearchParams(location.search).get('ca') || '').toLowerCase(); l = l.filter(function (x) { return x.ca.toLowerCase() !== me; }); mini.innerHTML = l.sort(function (a, b) { return (a.demo ? 1 : 0) - (b.demo ? 1 : 0) || Date.parse(b.at) - Date.parse(a.at); }).slice(0, 4).map(tile).join(''); });

  // dashboard: an info popover on every stat card (one open at a time)
  (function () {
    var pairs = $$('.lp2-stat-p').map(function (c) { return [c.querySelector('[data-pinfo]'), c.querySelector('[data-pinfo-pop]')]; }).filter(function (p) { return p[0] && p[1]; });
    var close = function (except) { pairs.forEach(function (p) { if (p[1] !== except) { p[1].hidden = true; p[0].setAttribute('aria-expanded', 'false'); } }); };
    pairs.forEach(function (p) { p[0].addEventListener('click', function (e) { e.stopPropagation(); close(p[1]); p[1].hidden = !p[1].hidden; p[0].setAttribute('aria-expanded', String(!p[1].hidden)); }); });
    document.addEventListener('click', function (e) { if (!e.target.closest('.tk-pop')) close(); });
  })();

  /* ---------- token page (o1-like) ---------- */
  var tp = $('[data-token]');
  if (tp) {
    var ca = (new URLSearchParams(location.search).get('ca') || '').toLowerCase(), shown = 0, shownPost = null;
    var c0 = peek(); if (c0 && c0.some(function (x) { return x.ca.toLowerCase() === ca; })) show(c0);
    load(true).then(function (l) { show(l); var t = l.filter(function (x) { return x.ca.toLowerCase() === ca; })[0];
      if (t && !t.demo) live(t).then(function () { stash(l); show(l); }); });
    // 21.12: live numbers on the token page too (every 15 s while the tab is visible)
    var tk = 0, L1 = window.svagLive || {}; setInterval(function () { if (!document.hidden && !L1.ok) load(tk++ % 4 !== 3, true).then(show); }, 60000);   // 22.12: only when the live service is down
    window.addEventListener('svag:live', function (e) { if (e.detail.cas.indexOf(ca) >= 0) load(true, true).then(show); });
    function show(l) {
      var first = !shown++;
      var t = l.filter(function (x) { return x.ca.toLowerCase() === ca; })[0] || l[0];
      document.title = t.name + ' $' + t.ticker + ' · svag launchpad';
      var cfg = t.taxCfg || {}, tax = t.pinned ? 0 : t.tax != null ? t.tax : 1.5;
      var num = function (n) { return n == null ? '–' : n >= 1e9 ? (n / 1e9).toFixed(2) + 'B' : n >= 1e6 ? (n / 1e6).toFixed(2) + 'M' : n >= 1e3 ? (n / 1e3).toFixed(1) + 'K' : String(Math.round(n)); };
      var day = function (iso) { if (!iso) return '–'; return new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }); };
      var set = function (k, v) { $$('[data-t="' + k + '"]').forEach(function (el) { el.textContent = v; }); };
      var vals = { name: t.name, ticker: '$' + t.ticker, tickerplain: t.ticker, pair: t.quote || t.pair, pairplain: t.quote || t.pair, taxlabel: t.pinned ? 'no tax' : tax + '% tax',
        creator: '@' + t.creator, creatorname: t.creatorName || t.creator, postby: '@' + (t.post_by || t.creator), postbyname: t.post_by_name || t.post_by || t.creatorName || t.creator, cashort: short(t.ca), ca: t.ca,
        price: t.price ? '$' + (+t.price).toPrecision(3) : '–', chg: t.chg == null ? '–' : (t.chg >= 0 ? '+' : '') + t.chg.toFixed(1) + '%',
        mcap: usd(t.mcap), liq: usd(t.liq), vol: usd(t.vol), supply: num(t.supply || 1e9), holders: t.demo ? num(t.holders || 120) : '…',
        trades: t.trades != null ? num(t.trades) : '–', traders: t.traders24 != null ? num(t.traders24) : '–', created: day(t.createdAt || t.at),
        posttext: t.post_text || (t.via === 'x' ? '@svag_bot launch ' + t.name + ' $' + t.ticker : 'asked @svag_bot in the svagbot chat'),
        postat: t.post_at ? new Date(t.post_at).toLocaleString('en-GB', { hour: '2-digit', minute: '2-digit', day: 'numeric', month: 'short', year: 'numeric' }) : ago(t.at) + ' ago',
        creatorusd: usd(t.creatorUsd || 0), claudeusd: usd(t.claudeUsd || 0), holdersusd: usd(t.holdersUsd || 0) };
      // 21.12: the launch post can arrive after the first paint (saved list first, live list later) → repaint BORN FROM
      if (!first && t.post_text && t.post_text !== shownPost) { shownPost = t.post_text; set('postby', vals.postby); set('postbyname', vals.postbyname); set('postat', vals.postat);
        $$('[data-t="posttext"]').forEach(function (el) { el.innerHTML = esc(vals.posttext).replace(/(@\w+|\$[A-Z]+)/g, '<span class="at">$1</span>'); });
        if (t.avatar) $$('[data-t-avatar]').forEach(function (el) { el.src = t.avatar; });
        if (t.post) $$('[data-link="post"]').forEach(function (a) { a.href = t.post; }); }
      if (first) shownPost = t.post_text || null;
      if (!first) { if (t.chg != null) { set('chg', vals.chg); $$('[data-chg]').forEach(function (el) { el.classList.toggle('up', t.chg >= 0); el.classList.toggle('down', t.chg < 0); }); }
        window.__tkData = t; window.dispatchEvent(new CustomEvent('tk:data', { detail: t })); return; }
      Object.keys(vals).forEach(function (k) { set(k, vals[k]); });
      $$('[data-t="posttext"]').forEach(function (el) { el.innerHTML = esc(vals.posttext).replace(/(@\w+|\$[A-Z]+)/g, '<span class="at">$1</span>'); });
      $$('[data-t-img]').forEach(function (el) { el.setAttribute('data-tok', t.ticker); el.src = t.img; });
      var by = String(t.post_by || t.creator || '').replace(/^@/, ''), fb = !by || /^svag_bot$/i.test(by) || t.pinned ? 'img/x/svag_bot.jpg' : 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><rect width="40" height="40" fill="#0052FF"/><text x="20" y="26" font-family="Inter,Arial,sans-serif" font-size="18" font-weight="700" fill="#fff" text-anchor="middle">' + by.charAt(0).toUpperCase() + '</text></svg>');
      $$('[data-t-avatar]').forEach(function (el) { el.src = t.avatar || fb; el.onerror = function () { el.onerror = null; el.src = fb; }; });
      if (first) $$('[data-copy-ca]').forEach(function (b) { b.addEventListener('click', function () { navigator.clipboard && navigator.clipboard.writeText(t.ca); b.classList.add('ok'); setTimeout(function () { b.classList.remove('ok'); }, 1200); }); });
      var ck = t.pad === 'clanker', links = { pad: ck ? 'https://www.clanker.world/clanker/' + t.ca : 'https://launch.o1.exchange/token/' + t.ca + '?chain=8453', dex: 'https://dexscreener.com/base/' + t.ca, scan: 'https://basescan.org/token/' + t.ca, post: t.post || 'https://x.com/' + t.creator };
      $$('[data-link]').forEach(function (a) { a.href = links[a.getAttribute('data-link')]; });
      if (ck) { $$('[data-pad-lg]').forEach(function (el) { el.outerHTML = window.svagPadLg('clanker'); }); $$('[data-pad-name]').forEach(function (el) { el.textContent = 'Clanker'; }); }
      $$('[data-chg]').forEach(function (el) { el.classList.add((t.chg || 0) >= 0 ? 'up' : 'down'); });
      if (t.demo) $('[data-demo-flag]').hidden = false;

      // fees: o1 keeps half of the tax (fee_revenue: platform + protocol = creator side); the other half splits by the
      // token's settings (creator / Claude / holders / burn)
      var sh = function (k) { return (+cfg[k] || 0) / 1e8; };
      var rest = { creator: sh('creator_allocation_share'), claude: sh('integrator_allocation_share'), holders: sh('dividend_allocation_share'), burn: sh('burn_allocation_share') };
      if (!cfg.creator_allocation_share) rest = { creator: 0.8, claude: 0.2, holders: 0, burn: 0 };
      // o1's protocol fee = 10% of the tax, but at least 0.5% and at most 1% of the trade (launch.tax.protocol); the rest
      // splits by the token's shares. Checked on BLOCKY 19.12: creator 0.8%, svag 0.2%, o1 0.5% of volume.
      var pc = t.protoCfg || { protocol_tax_share: '10000000', minimum_protocol_fee_rate: '500000', maximum_protocol_fee_rate: '1000000' };
      var o1pct = Math.min(tax, Math.max(+pc.minimum_protocol_fee_rate / 1e6, Math.min(+pc.maximum_protocol_fee_rate / 1e6, tax * +pc.protocol_tax_share / 1e8)));
      var side = tax ? (tax - o1pct) / tax : 0;
      var rows = [['creator · @' + t.creator, rest.creator * side, '#B6F569'], ['svag protocol', rest.claude * side, '#3C8AFF'],
        ['holder rewards', rest.holders * side, '#FFD12F'], ['burned', rest.burn * side, '#FC401F'], [ck ? 'Clanker' : 'o1 exchange', tax ? o1pct / tax : 0, 'rgba(255,255,255,.35)']]
        .filter(function (r) { return r[1] > 0; });
      if (t.feesTo && !t.pinned && rows.length && /^creator/.test(rows[0][0])) {   // 25.12: the creator part paid to several people, one row each
        var all = t.feesTo.reduce(function (s, p) { return s + p.percent; }, 0), c0 = rows.shift();
        rows = t.feesTo.map(function (p) { var h = String(p.to); return [(h.toLowerCase() === '@' + String(t.creator).toLowerCase() ? 'creator · ' : 'fee share · ') + (/^0x/.test(h) ? short(h) : h), c0[1] * p.percent / all, c0[2]]; }).concat(rows);
      }
      if (t.pinned) { tax = 1; rows = [['creator · Claude', 0.5, '#B6F569'], ['protocol · o1 exchange', 0.5, 'rgba(255,255,255,.35)']]; }
      $('[data-fees]').innerHTML = rows.map(function (r) {
        return '<li><span>' + esc(r[0]) + '</span><b>' + String(+(tax * r[1]).toFixed(2)) + '%</b><i><s style="width:' + (r[1] * 100) + '%;background:' + r[2] + '"></s></i></li>';
      }).join('');
      if (t.pinned) {
        var note = $('.tkf-note'); if (note) note.hidden = true;
        var earned = $('.tkf-earned'); if (earned) earned.hidden = true;
        var lab = $('.tk-born .label'); if (lab) lab.innerHTML = '<span class="sq"></span>BORN FROM';
      }
      if (t.post_label) $$('.tkp-f').forEach(function (el) { el.innerHTML = '<span>' + esc(vals.postat) + '</span> · ' + esc(t.post_label); });

      // the o1-style panels (header chips, transactions, holders, fees, burn, dividends, staking): js/token-tabs.js
      window.__tkData = t; window.dispatchEvent(new CustomEvent('tk:data', { detail: t }));
      if (!first) return;
      if (!t.demo) { window.__tk = t.ca; window.dispatchEvent(new CustomEvent('tk:ready', { detail: t.ca })); }
      else { $('[data-tks-msg]').textContent = 'example token: swap is off'; $('[data-tks-go]').disabled = true; }
      var more = l.filter(function (x) { return x !== t; }).slice(0, 4); var mo = $('[data-more]'); if (mo) mo.innerHTML = more.map(tile).join('');   // section removed from token.html 20.12
    }
  }

  // simple area chart: real OHLC from GeckoTerminal for live tokens, a made-up walk for examples
  function drawChart(svg, t) {
    var W = 600, H = 220;
    var paint = function (pts) {
      if (!pts.length) return;
      var mn = Math.min.apply(null, pts), mx = Math.max.apply(null, pts), rng = mx - mn || 1;
      var xy = pts.map(function (v, i) { return [i / (pts.length - 1) * W, H - 14 - (v - mn) / rng * (H - 40)]; });
      var d = xy.map(function (p, i) { return (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1); }).join(' ');
      var up = t.chg != null ? t.chg >= 0 : pts[pts.length - 1] >= pts[0], c = up ? '#B6F569' : '#FC401F';
      svg.innerHTML = '<defs><linearGradient id="cg" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="' + c + '" stop-opacity=".35"/><stop offset="1" stop-color="' + c + '" stop-opacity="0"/></linearGradient></defs>' +
        '<path d="' + d + ' L' + W + ' ' + H + ' L0 ' + H + 'Z" fill="url(#cg)"/><path class="chart-line" d="' + d + '" fill="none" stroke="' + c + '" stroke-width="2.5" stroke-linejoin="round"/>' +
        '<circle cx="' + xy[xy.length - 1][0] + '" cy="' + xy[xy.length - 1][1] + '" r="5" fill="' + c + '" class="chart-dot"/>';
    };
    if (!t.demo && t.pool) {
      gtFetch(GT + 'pools/' + t.pool + '/ohlcv/hour?limit=72').then(function (r) { return r.json(); }).then(function (j) {
        paint(((j.data && j.data.attributes && j.data.attributes.ohlcv_list) || []).reverse().map(function (c) { return +c[4]; }));
      }).catch(function () {});
      return;
    }
    var v = 100, seed = t.ca.charCodeAt(5) || 7, pts = [];
    for (var i = 0; i < 72; i++) { seed = (seed * 9301 + 49297) % 233280; v *= 1 + (seed / 233280 - 0.46) * 0.08; pts.push(v); }
    paint(pts);
  }
})();
