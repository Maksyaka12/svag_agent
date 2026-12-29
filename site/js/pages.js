/* $SVAG multi-page shared script (svagbot, launchpad, chat, trade…). Robots copied from site.js (same geometry). */
(function () {
  'use strict';
  var RM = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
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

  window.svagRobot = robot;

  /* ---------- nav: scrolled state + mobile sheet + active page ---------- */
  var nav = $('#nav'), menu = $('.nav-menu'), sheet = $('#nav-sheet');
  var page = document.body.getAttribute('data-page');
  $$('[data-pg]').forEach(function (a) { if (a.getAttribute('data-pg') === page) { a.classList.add('active'); a.setAttribute('aria-current', 'page'); } });
  function navScroll() { nav.classList.toggle('scrolled', window.scrollY > 20); }
  window.addEventListener('scroll', navScroll, { passive: true }); navScroll();
  if (menu && sheet) {
    var setSheet = function (open) { menu.setAttribute('aria-expanded', open ? 'true' : 'false'); sheet.hidden = !open; };
    menu.addEventListener('click', function () { setSheet(sheet.hidden); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !sheet.hidden) setSheet(false); });
  }

  /* ---------- reveal on view ---------- */
  var io = new IntersectionObserver(function (es) {
    es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } });
  }, { rootMargin: '0px 0px -8% 0px', threshold: 0.12 });
  $$('.reveal-up').forEach(function (el) { io.observe(el); });
  $$('.pg-hero .reveal-up').forEach(function (el) { el.classList.add('in'); });

  /* ---------- X-thread demos: post → bot typing → bot reply, looping through scenarios ---------- */
  $$('[data-demo]').forEach(function (box) {
    var scen = JSON.parse(box.querySelector('script[type="application/json"]').textContent);
    var feed = box.querySelector('.xd-feed'), tabs = $$('.xd-tab', box), i = 0, timer = null, gen = 0;
    function esc(t) { return t.replace(/[&<>]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]; }); }
    function fmt(t) { return esc(t).replace(/(@svag_bot)/g, '<b class="xd-at">$1</b>').replace(/(\$[A-Z0-9]{2,10})/g, '<b class="xd-tk">$1</b>').replace(/\n/g, '<br>'); }
    function post(who, text, extra) {
      var me = who === 'bot';
      var el = document.createElement('div'); el.className = 'xd-post' + (me ? ' xd-bot' : '');
      el.innerHTML = '<div class="xd-av">' + (me ? '<span class="bot" data-bot="white boss">' + robot(true) + '</span>' : '<span class="xd-pfp">' + esc(scen[i].user[0]) + '</span>') + '</div>' +
        '<div class="xd-body"><div class="xd-name">' + (me ? 'svag bot <i class="xd-auto">AUTOMATED</i> <span>@svag_bot</span>' : esc(scen[i].user) + ' <span>@' + esc(scen[i].handle) + '</span>') + '</div>' +
        '<div class="xd-text">' + fmt(text) + '</div>' + (extra || '') + '</div>';
      feed.appendChild(el); requestAnimationFrame(function () { el.classList.add('in'); }); return el;
    }
    function show(n) {
      var g = ++gen; i = n; clearTimeout(timer); feed.innerHTML = '';
      tabs.forEach(function (t, k) { t.classList.toggle('on', k === n); t.setAttribute('aria-selected', k === n ? 'true' : 'false'); });
      var s = scen[n], step = function (fn, ms) { timer = setTimeout(function () { if (g === gen) fn(); }, RM ? 0 : ms); };
      post('user', s.ask, s.img ? '<div class="xd-img"><img src="' + s.img + '" alt="" loading="lazy"></div>' : '');
      step(function () {
        var t = post('bot', '', ''); t.querySelector('.xd-text').innerHTML = '<span class="xd-dots"><i></i><i></i><i></i></span>';
        step(function () {
          t.querySelector('.xd-text').innerHTML = fmt(s.reply);
          if (s.card) { var c = document.createElement('div'); c.className = 'xd-card'; c.innerHTML = s.card; t.querySelector('.xd-body').appendChild(c); }
          step(function () { show((n + 1) % scen.length); }, 5200);
        }, 1700);
      }, 1100);
    }
    tabs.forEach(function (t, k) { t.addEventListener('click', function () { show(k); }); });
    var started = false;
    new IntersectionObserver(function (es) { if (es[0].isIntersecting && !started) { started = true; show(0); } }, { threshold: 0.2 }).observe(box);
  });


  /* ---------- real launch replay (svagbot page): post types in → bot works → reply with the token; loops while in view ---------- */
  $$('[data-replay]').forEach(function (box) {
    var post = $('[data-rp="post"]', box), work = $('[data-rp="work"]', box), reply = $('[data-rp="reply"]', box), timer = $('[data-rp-timer]', box);
    var txt = $('[data-rp-type]', post), full = txt.getAttribute('data-rp-type').split('||'), steps = $$('li', work), gen = 0, visible = false, running = false;
    function fmt(s) { return s.replace(/[&<>]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]; }).replace('@svag_bot', '<b>@svag_bot</b>'); }
    function later(g, ms) { return new Promise(function (r) { setTimeout(function () { if (g === gen) r(); }, RM ? 0 : ms); }); }
    function clock(g, from, to, ms) {   // compressed real time: 14:13:25 → 14:14:04 = 39 s
      var t0 = performance.now();
      (function tick(now) { if (g !== gen) return; var p = Math.min(1, (now - t0) / ms), s = Math.round(from + (to - from) * p);
        timer.textContent = '0:' + (s < 10 ? '0' : '') + s; if (p < 1) requestAnimationFrame(tick); })(t0);
    }
    function run() {
      var g = ++gen; running = true;
      [post, work, reply].forEach(function (e) { e.classList.remove('in'); }); steps.forEach(function (s) { s.className = ''; });
      txt.innerHTML = ''; timer.textContent = '0:00';
      later(g, 400).then(function () {
        post.classList.add('in');
        var all = full.join('\n\n'), i = 0;
        return new Promise(function (done) {
          (function type() { if (g !== gen) return; i = Math.min(all.length, i + (RM ? all.length : 2)); txt.innerHTML = fmt(all.slice(0, i)).replace(/\n/g, '<br>');
            if (i < all.length) setTimeout(type, 28); else done(); })();
        });
      }).then(function () { return later(g, 500); }).then(function () {
        work.classList.add('in'); clock(g, 0, 39, steps.length * 1100);
        return steps.reduce(function (p, s, k) { return p.then(function () { s.className = 'on'; return later(g, 1100).then(function () { s.className = 'ok'; }); }); }, Promise.resolve());
      }).then(function () { return later(g, 200); }).then(function () {
        reply.classList.add('in'); return later(g, 7000);
      }).then(function () { running = false; if (visible) run(); });
    }
    new IntersectionObserver(function (es) { visible = es[0].isIntersecting; if (visible && !running) run(); }, { threshold: 0.25 }).observe(box);
  });

  /* ---------- copy buttons ---------- */
  $$('[data-copy]').forEach(function (b) {
    b.addEventListener('click', function () {
      navigator.clipboard && navigator.clipboard.writeText(b.getAttribute('data-copy'));
      var l = b.querySelector('.js-copy-label') || b, old = l.textContent; l.textContent = 'copied'; setTimeout(function () { l.textContent = old; }, 1400);
    });
  });
})();
