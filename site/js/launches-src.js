/* One token list for launchpad, token page, home and the svagbot cabinet (20.12.2026).
   data/launches.json = curated entries (pictures, posts, pinned $SVAG) + the live list from the launcher's public port
   (/api/launcher/public/launches, a Vercel rewrite to Railway). Every launch done by @svag_bot shows up without editing
   the file. Launcher not reachable (local dev, not deployed yet) → the file alone, as before. */
(function () {
  'use strict';
  var API = '/api/launcher';
  function iso(s) { s = String(s || ''); return /Z$|[+-]\d\d:?\d\d$/.test(s) ? s : s.replace(' ', 'T') + 'Z'; }   // sqlite UTC time → ISO
  function fromApi(l) {
    if (!l || !/^0x[0-9a-fA-F]{40}$/.test(String(l.token))) return null;
    return { ca: l.token, name: l.name || l.symbol, ticker: l.symbol, img: null, creator: l.username, via: 'x', pad: l.launchpad === 'clanker' ? 'clanker' : 'o1', at: iso(l.at),
      pair: l.quote === 'ANT' ? 'ANTc' : (l.quote || 'ETH'),   // o1 renamed ANTc → ANT; one name on the site
            feesTo: Array.isArray(l.fees_to) && l.fees_to.length ? l.fees_to : null,   // 25.12: [{ to: '@name' | 0x…, percent }], percent of the creator part; null = the creator alone
      post_id: l.post_id || null, post: l.post_id ? 'https://x.com/' + (l.post_by || l.username) + '/status/' + l.post_id : null, live: true,
      // 21.12: the real launch post (BORN FROM): words, author name, handle, avatar, time
      post_text: l.post_text || null, post_by: l.post_by || null, post_by_name: l.post_by_name || null, avatar: l.avatar || null, post_at: l.post_at || null };
  }
  /** part of the creator fees (0..1) that goes to this X account or address; the creator alone → 1 for them, 0 for others */
  window.svagShareOf = function (t, who) {
    var w = String(who || '').toLowerCase().replace(/^@/, ''), l = t.feesTo; if (!l) return String(t.creator || '').toLowerCase() === w ? 1 : 0;
    var sum = l.reduce(function (s, p) { return s + p.percent; }, 0);
    return sum ? l.reduce(function (s, p) { return s + (String(p.to).toLowerCase().replace(/^@/, '') === w ? p.percent : 0); }, 0) / sum : 0;
  };
  // o1 token data (20.12): the public o1 API first (per visitor IP: 2000/day, 60/min); on 429 / error → our keyed proxy
  // /api/o1?__p=token (O1_API_KEY server-side, cached 30 s). One request per token per page, shared by all scripts.
  /* Live numbers (22.12): one shared source, live on Railway. /api/live/state = everything in one request (CDN),
     then a live stream that sends only what changed (a trade shows up ~2 s after it lands on Base). Before, every browser
     asked o1 about every token and ran into its limits, so totals were short and late. Service down → the old way below. */
  var LIVE = '/api/live', STREAM = /^(localhost|127\.0\.0\.1)$/.test(location.hostname) ? LIVE + '/stream' : 'https://svag-live-production.up.railway.app/stream';
  var live = { ok: false, tokens: {}, launches: null, seq: 0 }, heard = 0, es = null, poll = null, bell = null, liveP = null;
  window.svagLive = live;
  function ring(cas, list) {   // one event per frame, with every token that changed
    bell = bell || { cas: {}, list: false }; cas.forEach(function (c) { bell.cas[c] = 1; }); bell.list = bell.list || !!list;
    if (bell.t) return; bell.t = setTimeout(function () { var b = bell; bell = null; window.dispatchEvent(new CustomEvent('svag:live', { detail: { cas: Object.keys(b.cas), list: b.list } })); }, 60);
  }
  function takeState(s) {
    if (!s || !s.tokens) return; heard = Date.now(); if (s.seq < live.seq) return; var list = live.launches && live.launches.length !== s.launches.length, ch = [];
    Object.keys(s.tokens).forEach(function (c) { if (!live.tokens[c] || JSON.stringify(live.tokens[c].market_data) !== JSON.stringify(s.tokens[c].market_data)) { live.tokens[c] = s.tokens[c]; ch.push(c); } });
    live.launches = s.launches; live.seq = s.seq; live.ok = true; if (list) cache = null; if (ch.length || list) ring(ch, list);
  }
  function getState() { return fetch(LIVE + '/state', { cache: 'no-cache' }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }).then(function (s) { takeState(s); return live.ok; }).catch(function () { if (live.ok && Date.now() - heard > 45000) { live.ok = false; live.tokens = {}; } return live.ok; }); }   // silent for 45 s → the old way until it is back
  function polling(on) { if (!on) { clearInterval(poll); poll = null; } else if (!poll) poll = setInterval(function () { if (!document.hidden) getState(); }, 5000); }
  function stream() {
    if (es || !window.EventSource) return polling(true);
    es = new EventSource(STREAM);
    es.addEventListener('state', function (e) { polling(false); takeState(JSON.parse(e.data)); });
    es.addEventListener('patch', function (e) {
      var p = JSON.parse(e.data), ch = []; live.seq = p.seq; heard = Date.now();
      Object.keys(p.tokens || {}).forEach(function (c) { live.tokens[c] = p.tokens[c]; ch.push(c); });
      Object.keys(p.market || {}).forEach(function (c) { if (live.tokens[c]) { live.tokens[c] = Object.assign({}, live.tokens[c], { market_data: p.market[c] }); ch.push(c); } });
      ring(ch, false);
    });
    es.addEventListener('launches', function (e) { live.launches = JSON.parse(e.data); cache = null; ring([], true); });
    es.onerror = function () { polling(true); if (es && es.readyState === 2) { es = null; setTimeout(function () { if (!document.hidden) stream(); }, 8000); } };   // the browser reconnects by itself; meanwhile ask every 5 s
  }
  function hang() { if (es) es.close(); es = null; polling(false); }
  window.svagLiveStart = function () {   // first call: the state, then the stream; true = the service answers
    if (!liveP) { liveP = getState(); liveP.then(stream);
      document.addEventListener('visibilitychange', function () { if (document.hidden) hang(); else { getState(); stream(); } }); }
    return liveP;
  };
  // own picture failed: try once more, then a clean letter tile instead of a black box
  window.svagImgFix = function (root) {
    root.addEventListener('error', function (e) {
      var i = e.target; if (!i || i.tagName !== 'IMG' || !i.hasAttribute('data-tok')) return; var n = +(i.getAttribute('data-try') || 0), src = i.getAttribute('src'); i.setAttribute('data-try', n + 1);
      if (n === 0 && !/^data:/.test(src)) return setTimeout(function () { i.src = src + (src.indexOf('?') < 0 ? '?' : '&') + 'r=1'; }, 1500);
      if (n <= 1) i.src = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 270 200"><rect width="270" height="200" fill="#0052FF"/><text x="135" y="122" font-family="Inter,Arial,sans-serif" font-size="64" font-weight="700" fill="#fff" text-anchor="middle">' + i.getAttribute('data-tok').replace(/[^A-Za-z0-9]/g, '').slice(0, 2).toUpperCase() + '</text></svg>');
    }, true);
  };
  var o1c = {};
  window.o1Token = function (ca, fresh) {   // fresh (21.12): skip the page cache, for the live refresh
    ca = String(ca || '').toLowerCase(); if (!/^0x[0-9a-f]{40}$/.test(ca)) return Promise.resolve(null);
    if (live.tokens[ca]) return Promise.resolve({ data: live.tokens[ca] });
    return window.svagLiveStart().then(function () { return live.tokens[ca] ? { data: live.tokens[ca] } : direct(ca, fresh); });
  };
  var direct = function (ca, fresh) {   // the old way: a token outside our list, or the live service is down
    if (o1c[ca] && !fresh) return o1c[ca];
    var ask = function () { return fetch('/api/o1?__p=token&token=' + ca).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; }); };
    var later = function (n) { return function (j) { return (j && j.data) || !n ? j : new Promise(function (ok) { setTimeout(ok, 1200 + Math.random() * 2500); }).then(ask).then(later(n - 1)); }; };   // o1 allows 20 requests a second: spread the retries
    var viaProxy = function () { return ask().then(later(3)); };
    return (o1c[ca] = fetch('https://api.launch.o1.exchange/v1/tokens/8453/' + ca).then(function (r) { return r.ok ? r.json() : viaProxy(); }, viaProxy)
      .then(function (j) { if (!j || !j.data) delete o1c[ca]; return j; }));
  };
  // where a token was launched (23.12): logo + name, used by cards, filters, token page and cabinet
  window.svagPad = { o1: { name: 'o1', img: '/img/brand/o1.png', cls: 'lg-o1' }, clanker: { name: 'Clanker', img: '/img/brand/clanker.svg', cls: 'lg-ck' } };
  window.svagPadLg = function (p) { var x = window.svagPad[p] || window.svagPad.o1; return '<span class="lg ' + x.cls + '"><img src="' + x.img + '" alt=""></span>'; };
  var cache = null;
  window.svagLaunches = function () {
    if (cache) return cache;
    var file = fetch('data/launches.json').then(function (r) { return r.json(); }).then(function (j) { return j.tokens || []; }).catch(function () { return []; });
    var list = window.svagLiveStart().then(function () { return live.launches || fetch(API + '/public/launches', { headers: { accept: 'application/json' } })
      .then(function (r) { return r.ok ? r.json() : null; }).then(function (j) { return (j && j.launches) || []; }).catch(function () { return []; }); });
    cache = Promise.all([file, list]).then(function (v) {
      var list = v[0].slice(), seen = {};
      list.forEach(function (t) { seen[String(t.ca).toLowerCase()] = true; });
      v[1].map(fromApi).forEach(function (t) { if (t && !seen[t.ca.toLowerCase()]) { seen[t.ca.toLowerCase()] = true; list.push(t); } });
      return list;
    });
    return cache;
  };
  window.svagLauncherApi = API;

  // coin logo next to an amount (21.12): ETH / ANTc / USDC files we host; any other asset → its o1 logo if given, else none
  var COIN = { ETH: '/img/tok/eth.svg', WETH: '/img/tok/eth.svg', USDC: '/img/tok/usdc.svg', ANTc: '/img/antc.webp', ANT: '/img/antc.webp' };
  // 31.12: logos of every pair (stocks and coins) by contract address, never by name: a fake "NVDA" must not get the real logo.
  // data/pair-logos.json is built by apps/tools/build-pairs.mjs. Resolves to { address: 'img/pairs/….webp' }, {} when it does not load.
  var plP = null;
  window.svagPairLogos = function () {
    return plP = plP || fetch('/data/pair-logos.json').then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }).then(function (j) {
      var o = {}; Object.keys(j.logos).forEach(function (a) { o[a] = '/img/pairs/' + j.logos[a] + '.webp'; }); return o;
    }).catch(function () { plP = null; return {}; });
  };
  window.svagCoin = function (sym, url) {
    var src = COIN[sym] || (/^(https:\/\/|\/img\/)/.test(url || '') ? url : '');
    return src ? '<img class="coin-i" src="' + src + '" alt="" width="18" height="18">' : '';
  };
  // claim in progress (21.12: a long silent wait looked frozen): spinner in the button + changing status lines
  window.svagClaimUI = function (btn, msg, on, text, bad) {
    clearInterval(btn._ci);
    if (on) {
      btn._was = btn._was || btn.innerHTML; btn.disabled = true; btn.classList.add('is-busy');
      btn.innerHTML = '<span class="spin" aria-hidden="true"></span>claiming';
      var steps = ['claiming your fees on Base…', 'sending the transaction…', 'waiting for Base to confirm…', 'almost there, this can take up to a minute…'], i = 0;
      if (msg) { msg.className = msg.className.replace(/\s*bad\b/, ''); msg.textContent = steps[0]; }
      btn._ci = setInterval(function () { i = Math.min(i + 1, steps.length - 1); if (msg) msg.textContent = steps[i]; }, 6000);
      return;
    }
    btn.classList.remove('is-busy'); if (btn._was) btn.innerHTML = btn._was; btn._was = null; btn.disabled = false;
    if (msg && text != null) { msg.textContent = text; msg.classList.toggle('bad', !!bad); }
  };

  /* Fee split of a launched token from its o1 record (21.12.2026). o1 reports only creator_raw and protocol_raw (o1's
     own cut). Every trade pays the tax; o1 takes p = clamp(tax × protocol_tax_share, min, max) of the volume, the rest
     (tax − p) is split by the launch config: creator / holders (dividends) / burn / svag protocol (integrator).
     So rest = protocol_raw × (tax − p) / p (checked against creator_raw on $BLOCKY: exact). Amounts in the paired
     asset; usd = amount × quote price. No tax config (standard / $SVAG) → null. */
  window.svagSplit = function (d) {
    var m = (d && d.market_data) || {}, tax = (d && d.launch && d.launch.tax) || {}, cfg = tax.configuration || {}, pr = tax.protocol || {};
    if (!cfg.buy_tax_rate) return null;
    var q = (d.launch && d.launch.quote) || {}, dec = Math.pow(10, q.decimals || 18), qu = (m.quote_price && +m.quote_price.usd) || 0;
    var f = (m.fee_revenue || [])[0] || {}, S = 1e8;
    var rate = (+cfg.buy_tax_rate + +(cfg.sell_tax_rate || cfg.buy_tax_rate)) / 2;
    var p = Math.min(+pr.maximum_protocol_fee_rate || Infinity, Math.max(+pr.minimum_protocol_fee_rate || 0, rate * (+pr.protocol_tax_share || 0) / S));
    var cs = +cfg.creator_allocation_share || 0;
    var rest = p > 0 && +f.protocol_raw ? +f.protocol_raw * (rate - p) / p : (cs ? +f.creator_raw * S / cs : 0);
    var redirect = +f.dividend_redirect_raw || 0;   // holders' share sent to o1 while nobody held enough to qualify
    var a = {
      creator: +f.creator_raw || 0,
      holders: Math.max(0, rest * (+cfg.dividend_allocation_share || 0) / S - redirect),
      burn: rest * (+cfg.burn_allocation_share || 0) / S,
      protocol: rest * (+cfg.integrator_allocation_share || 0) / S,
      o1: +f.protocol_raw || 0
    };
    var out = { quote: q.symbol || '', price: qu, shares: { creator: cs / S, holders: (+cfg.dividend_allocation_share || 0) / S, burn: (+cfg.burn_allocation_share || 0) / S, protocol: (+cfg.integrator_allocation_share || 0) / S } };
    Object.keys(a).forEach(function (k) { out[k] = a[k] / dec; out[k + 'Usd'] = a[k] / dec * qu; });
    return out;
  };
})();
