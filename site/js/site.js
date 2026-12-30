/* $SVAG landing v2 — vanilla JS, no dependencies, no trackers, no wallet.
   The only network request is a read-only eth_blockNumber to Base's public RPC, made when the speed section is
   in view; if it fails the counter falls back to a local 5-blocks-per-second estimate. */
(function () {
  'use strict';
  var V2 = document.body.classList.contains('v2');   // v2 preview palette: Base blue + white
  var CA = '0xb200000000000000000000c6BFaaf26aAd50f901';
  var RM = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var FINE = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var clamp = function (v, a, b) { return Math.max(a, Math.min(b, v)); };

  /* ---------- robots: geometry from assets/style-refs/templates/build-robots.js (120×120 grid) ---------- */
  var r = function (x, y, w, h, c, extra) { return '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" rx=".35" class="' + c + '"' + (extra || '') + '/>'; };
  var BADGE = {
    x: ['#0A0B0D', '<path d="M-6.6 -7.2h4.1l3.3 4.6 3.9-4.6h2.2l-5.1 6 5.9 8.4h-4.1l-3.6-5-4.3 5h-2.2l5.5-6.4z" fill="#fff"/>'],
    chart: ['#23A457', '<path d="M-8 5.5 L-2.5 -0.5 L1 3 L7.5 -4" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/><path d="M3 -5.2 H8.6 V0.4" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>'],
    code: ['#7B6CFF', '<path d="M-3.2 -6.5 L-8.6 0 L-3.2 6.5 M3.2 -6.5 L8.6 0 L3.2 6.5" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>'],
    meme: ['#FF70A2', '<circle cx="-3.6" cy="-2.6" r="1.6" fill="#fff"/><circle cx="3.6" cy="-2.6" r="1.6" fill="#fff"/><path d="M-5.2 2.2 Q0 7.4 5.2 2.2" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round"/>'],
    shield: ['#0A0B0D', '<path d="M0 -9.5 L7.8 -6.6 V0.2 C7.8 5.2 4.4 8.4 0 10 C-4.4 8.4 -7.8 5.2 -7.8 0.2 V-6.6 Z" fill="#4AB379"/><path d="M-3.6 0.4 L-0.9 3.1 L4 -2.2" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>']
  };
  var uid = 0;
  function robot(boss, badge) {
    var id = 'lens' + (++uid);
    var s = '<svg viewBox="0 0 120 120" focusable="false" aria-hidden="true"><g class="r-all">' +
      '<g class="r-legs">' + r(25, 82, 8, 21, 'r-body') + r(41, 82, 8, 21, 'r-body') + r(71, 82, 8, 21, 'r-body') + r(87, 82, 8, 21, 'r-body') + '</g>' +
      '<g class="r-top">' +
        '<g class="r-ant">' + r(55.5, 17, 9, 8.5, 'r-body') + r(58.5, 25, 3, 7.5, 'r-body') + '</g>' +
        r(25, 32, 70, 53.4, 'r-body') + r(17, 49.5, 8.4, 18, 'r-body') + r(94.6, 49.5, 8.4, 18, 'r-body') +
        '<g class="r-face">' +
        '<g class="r-eyes">' + r(32, 48.5, 11.5, 11.5, 'r-feat') + r(76.5, 48.5, 11.5, 11.5, 'r-feat') + '</g>' +
        '<path class="r-feat" d="M40.85 66.5h2.8a.35.35 0 0 1 .35.35V70h5.15a.35.35 0 0 1 .35.35v8.3a.35.35 0 0 1-.35.35h-8.3a.35.35 0 0 1-.35-.35v-11.8a.35.35 0 0 1 .35-.35z"/>' +
        r(50.5, 70, 9, 9, 'r-feat') + r(60.5, 70, 9, 9, 'r-feat') + r(70.5, 70, 9, 9, 'r-feat') +
        (boss ? '<g class="r-shades"><clipPath id="' + id + '"><rect x="29" y="46" width="18.5" height="15.5"/><rect x="72.5" y="46" width="18.5" height="15.5"/></clipPath>' +
          r(19, 48, 82, 3.6, '') + r(29, 46, 18.5, 15.5, '') + r(72.5, 46, 18.5, 15.5, '') +
          '<rect class="gl" x="32" y="49.5" width="4.2" height="4.2"/><rect class="gl" x="75.5" y="49.5" width="4.2" height="4.2"/>' +
          '<g clip-path="url(#' + id + ')"><g transform="skewX(-24)"><rect class="sweep" x="40" y="44" width="5" height="20"/></g></g></g>' : '') +
        '</g>' +
      '</g>';
    if (badge && BADGE[badge]) {
      s += '<g transform="translate(99 23.5)"><g class="r-badge"><circle r="18.5" fill="#fff"/><circle r="16" fill="' + BADGE[badge][0] + '"/><g transform="scale(1.12)">' + BADGE[badge][1] + '</g></g></g>';
    }
    return s + '</g></svg>';
  }
  // one shared mascot symbol for the leaderboard rows (colour via --rb / --rf on the <use>)
  (function () {
    var m = robot(false).match(/<g class="r-all">[\s\S]*<\/g><\/svg>$/);
    if (!m) return;
    var sp = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    sp.setAttribute('aria-hidden', 'true'); sp.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden';
    sp.innerHTML = '<symbol id="px-bot" viewBox="0 0 120 120">' + m[0].replace(/<\/svg>$/, '') + '</symbol>';
    document.body.appendChild(sp);
  })();
  $$('[data-bot]').forEach(function (el) {
    var t = el.getAttribute('data-bot');
    el.innerHTML = robot(/\bboss\b/.test(t), el.getAttribute('data-badge'));
  });

  /* ---------- contract ticket: address in 4-char chunks (display only; copy uses data-copy) ---------- */
  $$('.ticket-addr').forEach(function (el) {
    var a = el.getAttribute('data-addr'), parts = ['0x'];
    for (var i = 2; i < a.length; i += 4) parts.push(a.slice(i, i + 4));
    el.innerHTML = parts.map(function (p, i) { return '<b' + (i && /^0+$/.test(p) ? ' class="z"' : '') + '>' + p + '</b>'; }).join('');
  });

  /* ---------- reveal on view ---------- */
  var io = new IntersectionObserver(function (es) {
    es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } });
  }, { rootMargin: '0px 0px -8% 0px', threshold: 0.12 });
  $$('.reveal-up, .versus').forEach(function (el) { io.observe(el); });
  // hero content is above the fold: reveal right away
  $$('.hero .reveal-up').forEach(function (el) { el.classList.add('in'); });

  /* ---------- copy buttons ---------- */
  function fallbackCopy(text) {
    var ta = document.createElement('textarea'); ta.value = text; ta.setAttribute('readonly', '');
    ta.style.position = 'fixed'; ta.style.opacity = '0'; document.body.appendChild(ta); ta.select();
    var ok = false; try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
    document.body.removeChild(ta); return ok;
  }
  function sparks(host) {
    if (RM) return;
    var box = document.createElement('span'); box.className = 'sparks'; host.appendChild(box);
    var cols = V2 ? ['#FFFFFF', '#A9BDFF', '#FFFFFF', '#6F8CFF'] : ['#B6F569', '#FFD12F', '#FFFFFF', '#2EB85E'];
    for (var i = 0; i < 14; i++) {
      var s = document.createElement('i'), a = Math.random() * Math.PI * 2, d = 40 + Math.random() * 70;
      s.style.cssText = '--sx:' + (20 + Math.random() * 30) + '%;--sy:' + (60 + Math.random() * 25) + '%;--dx:' + Math.cos(a) * d + 'px;--dy:' + Math.sin(a) * d + 'px;--c:' + cols[i % 4];
      box.appendChild(s);
    }
    setTimeout(function () { box.remove(); }, 800);
  }
  function nod(bot) { if (!bot || RM) return; bot.classList.remove('nod'); void bot.offsetWidth; bot.classList.add('nod'); }
  function thumb() { var t = $('.thumb'); if (!t || RM) return; t.classList.remove('show'); void t.offsetWidth; t.classList.add('show'); }

  /* ---------- hero lead robot: look at cursor, tilt, look over the glasses ---------- */
  var heroBot = $('#hero-bot');
  if (heroBot && !RM) {
    var lastMove = 0;
    if (FINE) window.addEventListener('pointermove', function (e) {
      var b = heroBot.getBoundingClientRect(); if (b.bottom < 0) return;
      var lx = clamp((e.clientX - (b.left + b.width / 2)) / (window.innerWidth / 2), -1, 1);
      var ly = clamp((e.clientY - (b.top + b.height * 0.45)) / (window.innerHeight / 2), -1, 1);
      heroBot.style.setProperty('--lx', lx.toFixed(3)); heroBot.style.setProperty('--ly', ly.toFixed(3));
      heroBot.style.setProperty('--tilt', (lx * 3).toFixed(2)); lastMove = Date.now();
    }, { passive: true });
    var acts = ['peek', 'tilt', 'peek', 'tilt'], ai = 0;
    (function idle() {
      var act = acts[ai++ % acts.length];
      if (act === 'peek') { heroBot.classList.add('peek'); setTimeout(function () { heroBot.classList.remove('peek'); }, 1700); }
      else if (Date.now() - lastMove > 2500) {
        var dir = Math.random() < 0.5 ? -4 : 4; heroBot.style.setProperty('--tilt', dir);
        setTimeout(function () { if (Date.now() - lastMove > 2500) heroBot.style.setProperty('--tilt', 0); }, 1300);
      }
      setTimeout(idle, 3600 + Math.random() * 2600);
    })();
  }
  $$('.js-copy').forEach(function (btn) {
    var label = $('.js-copy-label', btn), original = label.textContent;
    btn.addEventListener('click', function () {
      var text = btn.getAttribute('data-copy');
      var done = function (ok) {
        label.textContent = ok ? 'copied ✓' : 'select & copy';
        btn.classList.toggle('is-copied', ok);
        if (ok && btn.getAttribute('data-nod') === 'hero') { nod($('.bot-hero')); sparks($('#ticket')); thumb(); }
        clearTimeout(btn._t); btn._t = setTimeout(function () { label.textContent = original; btn.classList.remove('is-copied'); }, 1800);
      };
      if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(text).then(function () { done(true); }, function () { done(fallbackCopy(text)); });
      else done(fallbackCopy(text));
    });
  });

  var hero = $('.hero') || $('.t-hero');   // .t-hero = v2 preview hero   // trade.html reuses this file without the home sections: home-only blocks run only when the hero is there
  if (hero) {
  /* ---------- sticky CA bar ---------- */
  var cabar = $('#cabar');
  if (cabar) new IntersectionObserver(function (es) {
    var e = es[0], show = !e.isIntersecting && e.boundingClientRect.top < 0;
    cabar.classList.toggle('show', show);
    cabar.setAttribute('aria-hidden', show ? 'false' : 'true');
    $$('a, button', cabar).forEach(function (el) { el.tabIndex = show ? 0 : -1; });
  }, { threshold: 0, rootMargin: '-40% 0px 0px 0px' }).observe(hero);

  }
  // shared nav (20.12): pages that use this file (trade.html) mark their own menu item, like js/pages.js does
  var pgName = document.body.getAttribute('data-page');
  if (pgName) $$('[data-pg]').forEach(function (l) { if (l.getAttribute('data-pg') === pgName) { l.classList.add('active'); l.setAttribute('aria-current', 'page'); } });
  /* ---------- glass nav: sliding active indicator + mobile sheet ---------- */
  var nav = $('#nav'), navLinks = $$('.nav-links a'), ind = $('.nav-ind'), menu = $('.nav-menu'), sheet = $('#nav-sheet');
  if (nav && ind && menu && sheet) {
  var navSecs = navLinks.map(function (a) { return document.getElementById(a.getAttribute('data-sec')); }), activeNav = null;
  function moveInd(a) {
    if (a === activeNav) return; activeNav = a;
    navLinks.forEach(function (l) { l.classList.toggle('active', l === a); if (l === a) l.setAttribute('aria-current', 'true'); else l.removeAttribute('aria-current'); });
    if (!a) { ind.classList.remove('on'); return; }
    ind.style.width = a.offsetWidth + 'px'; ind.style.transform = 'translateX(' + a.offsetLeft + 'px)'; ind.classList.add('on');
  }
  function navScroll() {
    nav.classList.toggle('scrolled', window.scrollY > 20);
    var mid = window.innerHeight * 0.4, hit = null;
    navSecs.forEach(function (s, i) { if (!s) return; var b = s.getBoundingClientRect(); if (b.top <= mid && b.bottom > mid) hit = navLinks[i]; });
    moveInd(hit);
  }
  var navTick = false;
  window.addEventListener('scroll', function () { if (!navTick) { navTick = true; requestAnimationFrame(function () { navTick = false; navScroll(); }); } }, { passive: true });
  window.addEventListener('resize', function () { var a = activeNav; activeNav = null; moveInd(a); });
  navScroll();
  function setSheet(open) {
    menu.setAttribute('aria-expanded', open ? 'true' : 'false'); menu.setAttribute('aria-label', open ? 'close menu' : 'open menu');
    sheet.hidden = !open;
  }
  menu.addEventListener('click', function () { setSheet(sheet.hidden); });
  $$('a', sheet).forEach(function (a) { a.addEventListener('click', function () { setSheet(false); }); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !sheet.hidden) { setSheet(false); menu.focus(); } });
  }

  if (hero) {
  /* ---------- scroll-driven bits (one rAF loop) ---------- */
  var story = $('#story'), storyN = $('#story-n'), track = $('#track'), lastStep = -1, boomed = false, ticking = false;
  function onScroll() {
    ticking = false;
    var vh = window.innerHeight, y = window.scrollY;
    if (!RM) hero.style.setProperty('--sy', Math.min(y, vh) * 0.35);
    // story: 4 steps over the pinned height
    if (!RM) {
      var top = story.offsetTop, len = story.offsetHeight - vh;
      var p = clamp((y - top) / len, 0, 1), step = Math.min(3, Math.floor(p * 4 + 0.0001));
      story.style.setProperty('--p', p.toFixed(4));
      var p1 = clamp(p * 4 - 1, 0, 1);
      story.style.setProperty('--p1', p1.toFixed(4));
      if (step !== lastStep) { story.setAttribute('data-step', step); storyN.textContent = '0' + (step + 1); lastStep = step; }
      if (step === 1 && p1 > 0.8 && !boomed) { boomed = true; story.classList.add('boom'); }
      if (step === 0) { boomed = false; story.classList.remove('boom'); }
    }
    // timeline fill
    if (track) {
    var tr = track.getBoundingClientRect();
    var f = clamp((vh * 0.75 - tr.top) / (tr.height || 1), 0, 1);
    track.style.setProperty('--fill', RM ? 1 : f.toFixed(3));
    $$('li', track).forEach(function (li, i, all) { li.classList.toggle('lit', RM || f >= i / (all.length - 1) - 0.02); });
    }
  }
  story.setAttribute('data-step', '0');
  window.addEventListener('scroll', function () { if (!ticking) { ticking = true; requestAnimationFrame(onScroll); } }, { passive: true });
  window.addEventListener('resize', onScroll);
  onScroll();

  /* ---------- mouse parallax for the money + magnetic buttons + tilt ---------- */
  if (FINE && !RM) {
    hero.addEventListener('pointermove', function (e) {
      hero.style.setProperty('--mx', ((e.clientX / window.innerWidth) - 0.5).toFixed(3));
      hero.style.setProperty('--my', ((e.clientY / window.innerHeight) - 0.5).toFixed(3));
    });
    $$('.magnetic').forEach(function (el) {
      el.addEventListener('pointermove', function (e) {
        var b = el.getBoundingClientRect();
        el.style.transform = 'translate(' + ((e.clientX - b.left - b.width / 2) * 0.18).toFixed(1) + 'px,' + ((e.clientY - b.top - b.height / 2) * 0.25).toFixed(1) + 'px)';
      });
      el.addEventListener('pointerleave', function () { el.style.transform = ''; });
    });
    $$('.tile').forEach(function (el) {
      el.addEventListener('pointermove', function (e) {
        var b = el.getBoundingClientRect();
        el.style.setProperty('--tx', (((e.clientX - b.left) / b.width - 0.5) * 8).toFixed(2) + 'deg');
        el.style.setProperty('--ty', (((e.clientY - b.top) / b.height - 0.5) * -8).toFixed(2) + 'deg');
      });
      el.addEventListener('pointerleave', function () { el.style.setProperty('--tx', '0deg'); el.style.setProperty('--ty', '0deg'); });
    });
  }

  /* ---------- Agent HQ: flip cards, typing "now doing", standup ticker ---------- */
  $$('.agent').forEach(function (a) {
    a.addEventListener('click', function () {
      var open = !a.classList.contains('is-open');
      a.classList.toggle('is-open', open); a.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
  });
  var typers = $$('.type').map(function (el) { return { el: el, lines: el.getAttribute('data-lines').split('|'), li: 0, ci: 0, del: false }; });
  if (RM) typers.forEach(function (t) { t.el.textContent = t.lines[0]; });
  var hqVisible = false;
  new IntersectionObserver(function (es) { hqVisible = es[0].isIntersecting; }).observe($('#hq'));
  function typeStep() {
    if (hqVisible) typers.forEach(function (t) {
      var line = t.lines[t.li];
      if (t.wait) { t.wait--; return; }
      if (!t.del) { t.ci++; if (t.ci >= line.length) { t.del = true; t.wait = 40; } }
      else { t.ci -= 2; if (t.ci <= 0) { t.ci = 0; t.del = false; t.li = (t.li + 1) % t.lines.length; t.wait = 6; } }
      t.el.textContent = line.slice(0, t.ci);
    });
    setTimeout(typeStep, 55);
  }
  if (!RM) { typers.forEach(function (t, i) { t.wait = i * 7; }); typeStep(); }
  var names = ['LEAD AGENT', 'X AGENT', 'MARKET ANALYST', 'DEV AGENT', 'ART DIRECTOR', 'SECURITY AGENT'];
  var items = typers.map(function (t, i) { return '<span><b>' + names[i] + '</b>' + t.lines[0] + '</span>'; }).join('') +
    typers.map(function (t, i) { return '<span><b>' + names[i] + '</b>' + t.lines[1] + '</span>'; }).join('');
  if ($('#ticker')) $('#ticker').innerHTML = items + (RM ? '' : '<span aria-hidden="true" style="display:contents">' + items + '</span>');

  /* ---------- fake checker (pure client-side compare) ---------- */
  var form = $('#checker'), input = $('#ca-in'), out = $('#check-out'), secBox = $('.check-bot'), verdict = $('#verdict');
  function esc(s) { return s.replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function check(show) {
    var v = input.value.trim().replace(/\s+/g, '');
    secBox.classList.remove('ok', 'bad'); void secBox.offsetWidth;
    if (!v) { out.innerHTML = ''; verdict.textContent = 'waiting…'; return; }
    if (!/^0x[0-9a-fA-F]{40}$/.test(v)) {
      if (!show) return;
      out.innerHTML = '<div class="res info"><span class="mono">not a full address</span>a Base contract address is 0x + 40 characters. paste the whole thing.</div>';
      verdict.textContent = 'need the full address'; return;
    }
    if (v.toLowerCase() === CA.toLowerCase()) {
      secBox.classList.add('ok'); verdict.textContent = 'this is the real $SVAG';
      out.innerHTML = '<div class="res ok"><span class="mono">✓ match · the real $SVAG</span><code>' + CA + '</code></div>';
    } else {
      var marked = '';
      for (var i = 0; i < v.length; i++) { var c = esc(v[i]); marked += (v[i].toLowerCase() === CA[i].toLowerCase()) ? c : '<mark>' + c + '</mark>'; }
      secBox.classList.add('bad'); verdict.textContent = 'not ours';
      out.innerHTML = '<div class="res bad"><span class="mono">✕ not ours — check the full address</span>you pasted: <code>' + marked + '</code><br>official: <code>' + CA + '</code></div>';
    }
  }
  form.addEventListener('submit', function (e) { e.preventDefault(); check(true); });
  input.addEventListener('input', function () { if (input.value.trim().length >= 42 || !input.value) check(false); });

  /* ---------- Base speed: blocks since you opened this page ---------- */
  var t0 = performance.now(), odo = $('#odo'), src = $('#speed-src'), bars = $('#bars');
  var rpc = { ok: false, start: null, latest: null, at: 0 }, shown = 0, speedVisible = false, polling = false;
  function poll() {
    var sent = performance.now();
    return fetch('https://mainnet.base.org', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, referrerPolicy: 'no-referrer', credentials: 'omit', cache: 'no-store',
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_blockNumber', params: [] })
    }).then(function (res) { return res.json(); }).then(function (j) {
      var n = parseInt(j.result, 16); if (!isFinite(n)) throw new Error('bad');
      if (rpc.start === null) rpc.start = n - Math.floor((sent - t0) / 200); // back-date to page open
      rpc.latest = n; rpc.at = performance.now(); rpc.ok = true;
      src.textContent = 'live from mainnet.base.org · block #' + n.toLocaleString('en-US');
    }).catch(function () {
      if (!rpc.ok) src.textContent = 'estimated at 5 blocks per second';
    });
  }
  function count() {
    var now = performance.now(), n;
    if (rpc.ok) n = (rpc.latest - rpc.start) + Math.floor((now - rpc.at) / 200);
    else n = Math.floor((now - t0) / 200);
    if (n > shown) {
      var add = Math.min(n - shown, 3); shown = n;
      odo.textContent = shown.toLocaleString('en-US');
      if (speedVisible && !RM) {
        odo.classList.remove('tick'); void odo.offsetWidth; odo.classList.add('tick');
        for (var i = 0; i < add; i++) {
          var b = document.createElement('i'), k = Math.random();
          b.className = k > 0.66 ? 'l' : k > 0.33 ? 'b' : '';
          b.style.height = (18 + Math.random() * 100) + 'px'; bars.appendChild(b);
        }
        while (bars.children.length > 260) bars.removeChild(bars.firstChild);
      }
    }
  }
  setInterval(count, 200);
  new IntersectionObserver(function (es) {
    speedVisible = es[0].isIntersecting;
    if (speedVisible && !polling) { polling = true; poll(); setInterval(function () { if (speedVisible) poll(); }, 8000); }
  }, { rootMargin: '200px 0px' }).observe($('#speed'));

  /* ---------- live chart: GeckoTerminal public API (read-only, no key) + self-hosted lightweight-charts ----------
     Same pool as the DexScreener listing. Loads only when the section is near view; refreshes every 60 s while
     visible and the tab is active; responses cached 55 s (API limit ~30 req/min). */
  var POOL = '0xfc93768ac628364eaec1494d560f4749b20576165c18bdde9c61f623abdef66b';
  var API = 'https://api.geckoterminal.com/api/v2/networks/base/pools/' + POOL;
  var TF = {
    '1h': { tf: 'minute', agg: 1, limit: 60, label: '1M CANDLES' },
    '4h': { tf: 'minute', agg: 5, limit: 48, label: '5M CANDLES' },
    '1d': { tf: 'minute', agg: 15, limit: 96, label: '15M CANDLES' },
    '1w': { tf: 'hour', agg: 1, limit: 168, label: '1H CANDLES' }
  };
  var card = $('#chart-card'), cc = { tf: '1d', chart: null, area: null, vol: null, cache: {}, visible: false, started: false, hasData: false };
  function usd(p) {
    if (!(p > 0)) return '—';
    var d = Math.min(14, Math.max(2, 3 - Math.floor(Math.log10(p))));
    return '$' + p.toFixed(d);
  }
  // GeckoTerminal's free API refuses bursts (429) when the launchpad block loads at the same time: retry 3x, 1.5 / 3 / 5 s apart
  function getJSON(url, n) {
    var c = cc.cache[url]; n = n == null ? 3 : n;
    if (c && Date.now() - c.t < 55000) return Promise.resolve(c.data);
    return fetch(url, { headers: { Accept: 'application/json' }, credentials: 'omit', referrerPolicy: 'no-referrer' })
      .then(function (r) { if (!r.ok) throw new Error('http ' + r.status); return r.json(); })
      .then(function (j) { cc.cache[url] = { t: Date.now(), data: j }; return j; })
      .catch(function (e) { if (n <= 0) throw e; return new Promise(function (ok) { setTimeout(ok, [5000, 3000, 1500][n - 1]); }).then(function () { return getJSON(url, n - 1); }); });
  }
  function setState(s) { card.setAttribute('data-state', s); }
  function stamp(ok) {
    var t = new Date(), hh = ('0' + t.getHours()).slice(-2), mm = ('0' + t.getMinutes()).slice(-2);
    $('#cc-upd').textContent = (ok ? 'updated ' : 'last try ') + hh + ':' + mm + (ok ? '' : ' · retrying');
  }
  function loadPool() {
    return getJSON(API).then(function (j) {
      var a = j.data.attributes, p = parseFloat(a.base_token_price_usd), ch = parseFloat(a.price_change_percentage && a.price_change_percentage.h24);
      $('#cc-price').textContent = usd(p);
      var chg = $('#cc-chg');
      chg.textContent = '24H ' + (isFinite(ch) ? (ch >= 0 ? '+' : '') + ch.toFixed(2) + '%' : '—');
      chg.className = 'cc-chg mono ' + (ch >= 0 ? 'up' : 'down');
    });
  }
  function loadOHLCV() {
    var cfg = TF[cc.tf];
    $('#cc-candle').textContent = cfg.label;
    return getJSON(API + '/ohlcv/' + cfg.tf + '?aggregate=' + cfg.agg + '&limit=' + cfg.limit + '&currency=usd').then(function (j) {
      var list = (j.data.attributes.ohlcv_list || []).slice().sort(function (a, b) { return a[0] - b[0]; });
      if (!list.length) throw new Error('empty');
      cc.area.setData(list.map(function (k) { return { time: k[0], value: k[4] }; }));
      cc.vol.setData(list.map(function (k) { return { time: k[0], value: k[5], color: k[4] >= k[1] ? (V2 ? 'rgba(0,0,255,.28)' : 'rgba(182,245,105,.45)') : (V2 ? 'rgba(10,11,13,.14)' : 'rgba(204,156,238,.45)') }; }));
      cc.chart.timeScale().fitContent();
      cc.hasData = true;
    });
  }
  function refresh() {
    if (!cc.chart) return;
    Promise.all([loadPool(), loadOHLCV()]).then(function () { setState('ready'); stamp(true); })
      .catch(function () { setState(cc.hasData ? 'ready' : 'error'); stamp(false); });
  }
  function initChart() {
    var L = window.LightweightCharts; if (!L) { setState('error'); return; }
    cc.chart = L.createChart($('#cc-chart'), {
      autoSize: true,
      layout: { background: { type: 'solid', color: 'transparent' }, textColor: V2 ? '#5B616E' : 'rgba(255,255,255,.62)', fontFamily: 'JetBrains Mono, ui-monospace, monospace', fontSize: 11, attributionLogo: true },
      grid: { vertLines: { color: V2 ? '#EEF0F3' : 'rgba(138,187,251,.06)' }, horzLines: { color: V2 ? '#EEF0F3' : 'rgba(138,187,251,.1)' } },
      rightPriceScale: { borderVisible: false, scaleMargins: { top: 0.12, bottom: 0.22 } },
      timeScale: { borderVisible: false, timeVisible: true, secondsVisible: false },
      crosshair: { vertLine: { color: V2 ? '#B1B7C3' : 'rgba(182,245,105,.55)', labelBackgroundColor: '#0000FF' }, horzLine: { color: V2 ? '#B1B7C3' : 'rgba(182,245,105,.55)', labelBackgroundColor: '#0000FF' } },
      handleScroll: { vertTouchDrag: false }
    });
    cc.area = cc.chart.addSeries(L.AreaSeries, {
      lineColor: V2 ? '#0000FF' : '#3C8AFF', lineWidth: 2, topColor: V2 ? 'rgba(0,0,255,.16)' : 'rgba(0,102,255,.5)', bottomColor: V2 ? 'rgba(0,0,255,0)' : 'rgba(0,0,255,0)',
      priceLineColor: V2 ? '#0000FF' : '#B6F569', priceLineStyle: 2, crosshairMarkerBackgroundColor: V2 ? '#0000FF' : '#B6F569', crosshairMarkerBorderColor: V2 ? '#FFFFFF' : '#050F3A',
      priceFormat: { type: 'custom', minMove: 1e-12, formatter: function (p) { return usd(p).slice(1); } }
    });
    cc.vol = cc.chart.addSeries(L.HistogramSeries, { priceScaleId: 'vol', priceFormat: { type: 'volume' }, lastValueVisible: false, priceLineVisible: false });
    cc.chart.priceScale('vol').applyOptions({ scaleMargins: { top: 0.84, bottom: 0 } });
    refresh();
    setInterval(function () { if (cc.visible && !document.hidden) refresh(); }, 60000);
    document.addEventListener('visibilitychange', function () { if (!document.hidden && cc.visible) refresh(); });
  }
  $$('.tf').forEach(function (b) {
    b.addEventListener('click', function () {
      if (b.getAttribute('data-tf') === cc.tf) return;
      cc.tf = b.getAttribute('data-tf');
      $$('.tf').forEach(function (x) { x.setAttribute('aria-selected', x === b ? 'true' : 'false'); });
      if (!cc.chart) return;
      card.classList.add('swap');
      loadOHLCV().then(function () { setState('ready'); stamp(true); }).catch(function () { if (!cc.hasData) setState('error'); stamp(false); })
        .then(function () { card.classList.remove('swap'); });
    });
  });
  new IntersectionObserver(function (es) {
    cc.visible = es[0].isIntersecting;
    if (cc.visible && !cc.started) {
      cc.started = true;
      var s = document.createElement('script');
      s.src = 'vendor/lightweight-charts-5.0.8.js'; s.async = true;
      s.onload = initChart; s.onerror = function () { setState('error'); };
      document.head.appendChild(s);
    }
  }, { rootMargin: '400px 0px' }).observe($('#chart'));

  }
  /* ---------- swap zone: U.S. geoblock first (middleware /api/site-status, fail-closed; HEAD /js/swap/swap.js as fallback), then lazy-load js/swap/swap.js near view ---------- */
  var swapCard = $('#swap-card'), swapStarted = false, swapNear = false, geo = 'checking';
  function startSwap() {
    if (swapStarted || geo !== 'ok' || !swapNear) return;
    swapStarted = true;
    import('/js/swap/swap.js')
      .then(function () { swapCard.setAttribute('data-region', 'ok'); })
      .catch(function () { swapCard.setAttribute('data-region', 'error'); });
  }
  // fetch with a timeout (default 5 s) — an extension, a flaky connection or a hang all count as "failed"
  function tfetch(url, opts, ms) {
    var ac = window.AbortController ? new AbortController() : null, t;
    if (ac) { opts.signal = ac.signal; t = setTimeout(function () { ac.abort(); }, ms || 5000); }
    return fetch(url, opts).finally(function () { clearTimeout(t); });
  }
  var SITE_BONUS = true;
  // Claude Maxxing banners (13.12, worker PRIZES=live): home pill + swap ticket. Off → set false and redeploy.
  var CLAUDE_MAXXING = true;
  function setGeo(state) {
    geo = state;
    if (SITE_BONUS && state === 'ok') {
      Array.prototype.forEach.call(document.querySelectorAll('[data-site-bonus]'), function (el) { el.hidden = false; });
      Array.prototype.forEach.call(document.querySelectorAll('[data-site-default]'), function (el) { el.hidden = true; });
      document.documentElement.classList.add('site-bonus-on');
    }
    if (CLAUDE_MAXXING && state === 'ok')
      Array.prototype.forEach.call(document.querySelectorAll('[data-claude-max]'), function (el) { el.hidden = false; });
    if (state === 'ok') startSwap(); else swapCard.setAttribute('data-region', state);
  }
  // fallback when the status endpoint itself failed: the server's real gate (451 on /js/swap/*) decides
  function probeSwap(left) {
    tfetch('/js/swap/swap.js', { method: 'HEAD', cache: 'no-store', credentials: 'same-origin' })
      .then(function (r) {
        if (r.status === 451) return setGeo('us');
        if (r.ok) return setGeo('ok');
        throw 0;
      })
      .catch(function () { if (left > 0) probeSwap(left - 1); else setGeo('unknown'); });
  }
  function checkGeo() {
    geo = 'checking'; swapCard.setAttribute('data-region', 'checking');
    var q = (location.search.match(/[?&]region=([^&]*)/) || [])[1]; // honoured by the server only outside production
    tfetch('/api/site-status' + (q ? '?region=' + q : ''), { cache: 'no-store', credentials: 'same-origin' })
      .then(function (r) { if (!r.ok) throw 0; return r.json(); })
      .then(function (d) {
        if (d && d.blocked === false) return setGeo('ok');
        if (d && d.reason === 'us') return setGeo('us');
        if (d && d.reason === 'unknown') return setGeo('unknown'); // Vercel truly has no country
        throw 0;
      })
      .catch(function () { probeSwap(1); }); // endpoint failed → ask the real gate, retry once
  }
  if (swapCard) {
    checkGeo();
    var retry = $('#sw-geo-retry'); if (retry) retry.addEventListener('click', checkGeo);
    new IntersectionObserver(function (es) {
      if (!es[0].isIntersecting) return;
      swapNear = true; startSwap();
    }, { rootMargin: '600px 0px' }).observe(swapCard);
  }

  /* ---------- every "Buy $SVAG" → our trade section, preset to buying SVAG (swap.js listens for svag:buy);
     blocked / unverified region → scroll to the notice instead, no buy preset ---------- */
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('[data-buy]'); if (!a) return;
    e.preventDefault();
    if (geo === 'us' || geo === 'unknown') {
      if (swapCard) swapCard.scrollIntoView({ behavior: RM ? 'auto' : 'smooth', block: 'center' });
      return;
    }
    window.__svagBuy = 1;
    var t = $('#swap'); if (t) t.scrollIntoView({ behavior: RM ? 'auto' : 'smooth', block: 'start' });
    document.dispatchEvent(new CustomEvent('svag:buy'));
  });

  /* ---------- campaign: ANTc coin parallax (CSS var --py, rAF, only while #swap is on screen) ---------- */
  var camp = $('#swap');
  if (camp && !RM) {
    var campOn = false, campTick = false;
    var campFrame = function () {
      campTick = false;
      var r = camp.getBoundingClientRect();
      camp.style.setProperty('--py', Math.round((r.top + r.height / 2 - innerHeight / 2) / 6));
    };
    new IntersectionObserver(function (es) { campOn = es[0].isIntersecting; if (campOn) campFrame(); }).observe(camp);
    addEventListener('scroll', function () { if (campOn && !campTick) { campTick = true; requestAnimationFrame(campFrame); } }, { passive: true });
  }

  // ---------- stocks maxxers: totals + leaderboard + live payouts (onchain, /api/v1/payouts) ----------
  var sb = $('#stocks');
  if (sb) {
    var SB_POLL = 15000, sbSeen = null, sbTimer = null, sbOn = false;
    var short = function (a) { return a.slice(0, 6) + '…' + a.slice(-4); };
    var amt = function (s) { var n = Number(s); return n >= 1 ? n.toFixed(3) : n >= 0.001 ? n.toFixed(4) : n.toFixed(6); };
    var ago = function (iso) {
      if (!iso) return '';
      var s = Math.max(0, (Date.now() - Date.parse(iso)) / 1000);
      return s < 60 ? 'just now' : s < 3600 ? Math.floor(s / 60) + 'm ago' : s < 86400 ? Math.floor(s / 3600) + 'h ago' : Math.floor(s / 86400) + 'd ago';
    };
    var el = function (tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
    var link = function (href, text) { var a = el('a', null, text); a.href = href; a.target = '_blank'; a.rel = 'noopener'; return a; };
    var row = function (lead, addr, sub, big, small, href) {
      var li = el('li');
      li.appendChild(lead);
      var who = el('div', 'sb-who'); who.appendChild(link('https://basescan.org/address/' + addr, short(addr))); who.appendChild(el('small', null, sub)); li.appendChild(who);
      var a = el('div', 'sb-amt'), b = href ? link(href, big) : el('span', null, big); a.appendChild(b); a.appendChild(el('small', null, small)); li.appendChild(a);
      return li;
    };
    var coin = function () { var s = el('span', 'sb-rank'), i = el('img'); i.src = 'img/antc.webp'; i.alt = ''; i.width = 30; i.height = 30; s.appendChild(i); return s; };
    var fmtInt = function (n) { return Math.round(Number(n)).toLocaleString('en-US'); };
    var sbReady = false, sbCounted = false, sbShown = false, sbPending = [];
    var countTo = function (node, to, fmt, animate) {
      if (!node) return;
      if (!animate || RM) { node.textContent = fmt(to); return; }
      if (!sbShown) { node.textContent = fmt(0); sbPending.push(function () { countTo(node, to, fmt, true); }); return; }
      var t0 = null, dur = 1600;
      var step = function (ts) {
        if (t0 === null) t0 = ts;
        var p = Math.min(1, (ts - t0) / dur), e = 1 - Math.pow(1 - p, 3);
        node.textContent = fmt(to * e);
        if (p < 1) requestAnimationFrame(step); else node.textContent = fmt(to);
      };
      requestAnimationFrame(step);
      setTimeout(function () { if (t0 === null) { t0 = -1e9; node.textContent = fmt(to); } }, dur + 400);   // no animation frames (busy or background tab) → the number itself
    };

    // refill a scrollable list without jumping: keep the reader's scroll position across the 15 s refresh
    var refill = function (list, items) {
      var y = list.scrollTop, f = document.createDocumentFragment();
      items.forEach(function (li) { f.appendChild(li); });
      list.textContent = ''; list.appendChild(f); list.scrollTop = y;
    };
    var render = function (d) {
      refill($('#sb-top-list'), d.leaderboard.map(function (w) {
        var lead = el('span', 'sb-rank sb-mas' + (w.rank <= 3 ? ' m' + w.rank : ''));
        lead.setAttribute('aria-label', '#' + w.rank);
        lead.innerHTML = '<svg viewBox="0 0 120 120" aria-hidden="true"><use href="#px-bot"/></svg><b>' + w.rank + '</b>';
        return row(lead, w.address, w.payouts + (w.payouts === 1 ? ' payout' : ' payouts') + ' · last ' + ago(w.lastAt), amt(w.totalAntc), '$ANTc');
      }));
      var fresh = sbSeen ? d.recent.filter(function (p) { return !sbSeen[p.tx + p.address]; }) : [];
      refill($('#sb-feed-list'), d.recent.map(function (p) {
        var li = row(coin(), p.address, ago(p.at), '+' + amt(p.amountAntc), '$ANTc · tx ↗', p.basescan);
        if (fresh.indexOf(p) >= 0 && !RM) li.classList.add('is-new');
        return li;
      }));
      sbSeen = {}; d.recent.forEach(function (p) { sbSeen[p.tx + p.address] = 1; });
      var t = d.totals;
      if (t) {
        // first time: count up from zero (odometer feel); after that just set the live value
        var first = !sbCounted; sbCounted = true;
        countTo($('#sb-paid'), Number(t.antc), function (v) { return amt(v); }, first);
        countTo($('#sb-payouts'), t.payouts, fmtInt, first);
        countTo($('#sb-traders'), t.wallets, fmtInt, first);
      }
      // podium: top 3 earners
      [1, 2, 3].forEach(function (k) {
        var w = d.leaderboard[k - 1], pod = $('.pod[data-rank="' + k + '"]');
        if (!pod) return;
        if (!w) { pod.style.visibility = 'hidden'; return; }
        pod.style.visibility = '';
        var a = $('.pod-addr', pod); if (!a) return; a.textContent = short(w.address); a.href = 'https://basescan.org/address/' + w.address;
        var b = $('.pod-amt', pod); b.textContent = amt(w.totalAntc); b.appendChild(el('small', null, '$ANTc'));
        $('.pod-n', pod).textContent = w.payouts + (w.payouts === 1 ? ' payout' : ' payouts');
      });
      var rt = $('.sb-rt');   // heartbeat: the live pill blinks on every refresh
      if (rt && !RM) { rt.classList.add('is-tick'); setTimeout(function () { rt.classList.remove('is-tick'); }, 600); }
      if (!sbReady) {
        sbReady = true;
        $$('.nav-lb').forEach(function (a) { a.hidden = false; });
        dispatchEvent(new Event('resize'));   // re-place the nav indicator now that the menu has one more item
        // totals count up and the podium rises when they are on screen. 25.12: this used to wait for ONE IntersectionObserver
        // signal; when the browser merged or missed it, the board stayed at zeros with an empty podium. Now we look ourselves until done.
        var onScreen = function (n) { var b = n.getBoundingClientRect(); return b.height > 0 && b.top < innerHeight * 0.9 && b.bottom > 0; };
        var wake = function () {
          if (!sbShown && onScreen($('#sb-paid'))) { sbShown = true; var run = sbPending; sbPending = []; run.forEach(function (f) { f(); }); }
          if (!sb.classList.contains('in') && onScreen($('.podium'))) sb.classList.add('in');
          if (sbShown && sb.classList.contains('in')) { clearInterval(wakeT); window.removeEventListener('scroll', wake); }
        };
        var wakeT = setInterval(wake, 400); window.addEventListener('scroll', wake, { passive: true }); wake();
      }
    };
    var load = function () {
      clearTimeout(sbTimer);
      if (document.hidden || (!sbOn && sbSeen)) return;   // first load always (menu item + section), then poll only near view
      fetch('/api/v1/payouts?top=500&recent=100', { headers: { accept: 'application/json' }, signal: window.AbortSignal && AbortSignal.timeout ? AbortSignal.timeout(12000) : undefined })   // a hung request → try again
        .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
        .then(function (d) { if (d && d.leaderboard && d.recent) render(d); })
        .catch(function () { /* keep the last good data; it says loading… until the first answer */ })
        .then(function () { sbTimer = setTimeout(load, sbReady ? SB_POLL : 3000); });
    };
    // poll while the trade section or the board itself is near the screen
    var near = {};
    var sbIo = new IntersectionObserver(function (es) {
      es.forEach(function (e) { near[e.target.id] = e.isIntersecting; });
      var was = sbOn; sbOn = !!(near.swap || near.stocks); if (sbOn && !was) load();
    }, { rootMargin: '600px 0px' });
    if ($('#swap')) sbIo.observe($('#swap')); sbIo.observe(sb);
    // 24.12: "leaderboard" in the menu of any page = /#stocks. The section used to be hidden until its data came, so the
    // browser found nothing and stayed on top of the home page. Now it is always there; while the blocks above it are still
    // filling in (they push it down) we keep it in place, until the visitor scrolls or 4 s pass.
    var atBoard = location.hash === '#stocks';
    if (atBoard) {
      var hold = true, free = function () { hold = false; if (holdRo) holdRo.disconnect(); };
      var place = function () { if (hold) sb.scrollIntoView({ block: 'start', behavior: 'instant' }); };
      var holdRo = window.ResizeObserver ? new ResizeObserver(place) : null;
      if (holdRo) holdRo.observe(document.body);
      ['wheel', 'touchstart', 'pointerdown', 'keydown'].forEach(function (e) { window.addEventListener(e, free, { once: true, passive: true }); });
      place(); window.addEventListener('load', place); setTimeout(free, 4000);
    }
    setTimeout(load, atBoard ? 0 : 1200);
    document.addEventListener('visibilitychange', function () { if (!document.hidden && sbOn) load(); });

    // claude winners (22.12): wallets that won a month of Claude Pro, with the winning swap and the prize transfer
    var winAt = 0, winDay = function (iso) { return new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }); };
    var txUrl = function (h) { return 'https://basescan.org/tx/' + h; };
    var loadWinners = function () {
      if (Date.now() - winAt < 30000) return;
      winAt = Date.now();
      var list = $('#sb-win-list');
      fetch('/api/prize?winners=1', { headers: { accept: 'application/json' } })
        .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
        .then(function (d) {
          var ws = d.winners || [];
          if (!ws.length) { refill(list, [el('li', 'sb-empty', 'no winners yet. every $1+ swap on svagbot.com counts')]); return; }
          refill(list, ws.map(function (w) {
            var sent = w.status === 'sent' && w.sentTx;
            var li = row(coin(), w.wallet, 'won ' + winDay(w.wonAt), sent ? 'prize sent ↗' : w.status === 'expired' ? 'expired' : 'pending', w.status === 'expired' ? 'not claimed in 7 days' : '$' + w.usd + ' in $ANTc', sent ? txUrl(w.sentTx) : null);
            if (!sent) $('.sb-amt', li).classList.add(w.status === 'expired' ? 'is-expired' : 'is-pending');   // 28.12: sent green, pending orange, expired red
            $('.sb-who small', li).appendChild(link(txUrl(w.winTx), 'winning swap ↗'));
            return li;
          }));
        })
        .catch(function () { winAt = 0; if ($('.sb-empty', list)) refill(list, [el('li', 'sb-empty', 'could not load, open the tab again in a moment')]); });
    };
    $('#sb-tab-win').addEventListener('click', loadWinners);
    if (location.hash === '#winners') setTimeout(function () { $('#sb-tab-win').click(); }, 0);   // svagbot.com/stocksmaxxing#winners

    // tabs (mobile): top earners ⇄ live payouts
    var tabs = $$('.sb-tabs [role="tab"]');
    tabs.forEach(function (t) {
      t.addEventListener('click', function () {
        tabs.forEach(function (x) { var on = x === t; x.setAttribute('aria-selected', on ? 'true' : 'false'); $('#' + x.getAttribute('aria-controls')).classList.toggle('is-off', !on); });
        var win = t.id === 'sb-tab-win'; $$('.sb-src').forEach(function (p) { p.hidden = p.hasAttribute('data-win') !== win; });
      });
    });
  }
})();
