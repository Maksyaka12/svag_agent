// svagbot.com/mcp: installer (client picker → one thing to copy), live GSAP demo (cartridges snap into the svagbot
// dock, a swap plays out, $ANTc lands), cartridge rack of tools from /api/v1 (static fallback stays if it fails).
// Separate file: the site CSP allows only same-origin scripts. Any button[data-copy] copies (old page compatible).
(function () {
  'use strict';
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var calm = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var URL_ = 'https://svagbot.com/mcp';

  /* ---------- pixel robots (same geometry as site.js) ---------- */
  function r(x, y, w, h, c) { return '<rect' + (c ? ' class="' + c + '"' : '') + ' x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" rx="0.35"/>'; }
  function robot(boss) {
    return '<svg viewBox="0 0 120 120" focusable="false" aria-hidden="true"><g>' +
      r(25, 82, 8, 21, 'r-body') + r(41, 82, 8, 21, 'r-body') + r(71, 82, 8, 21, 'r-body') + r(87, 82, 8, 21, 'r-body') +
      '<g class="r-ant">' + r(55.5, 17, 9, 8.5, 'r-body') + r(58.5, 25, 3, 7.5, 'r-body') + '</g>' +
      r(25, 32, 70, 53.4, 'r-body') + r(17, 49.5, 8.4, 18, 'r-body') + r(94.6, 49.5, 8.4, 18, 'r-body') +
      '<g class="r-eyes">' + r(32, 48.5, 11.5, 11.5, 'r-feat') + r(76.5, 48.5, 11.5, 11.5, 'r-feat') + '</g>' +
      '<path class="r-feat" d="M40.85 66.5h2.8a.35.35 0 0 1 .35.35V70h5.15a.35.35 0 0 1 .35.35v8.3a.35.35 0 0 1-.35.35h-8.3a.35.35 0 0 1-.35-.35v-11.8a.35.35 0 0 1 .35-.35z"/>' +
      r(50.5, 70, 9, 9, 'r-feat') + r(60.5, 70, 9, 9, 'r-feat') + r(70.5, 70, 9, 9, 'r-feat') +
      (boss ? '<g class="r-shades">' + r(19, 48, 82, 3.6, '') + r(29, 46, 18.5, 15.5, '') + r(72.5, 46, 18.5, 15.5, '') +
        '<rect class="gl" x="32" y="49.5" width="4.2" height="4.2"/><rect class="gl" x="75.5" y="49.5" width="4.2" height="4.2"/></g>' : '') +
      '</g></svg>';
  }
  $$('[data-bot]').forEach(function (el) { el.innerHTML = robot(el.getAttribute('data-bot') === 'boss'); });

  /* ---------- copy (any button[data-copy]) ---------- */
  document.addEventListener('click', function (e) {
    var b = e.target.closest('button[data-copy]');
    if (!b) return;
    var text = b.getAttribute('data-copy'), lbl = b.querySelector('.copy-lbl') || b;
    if (!b.hasAttribute('data-label')) b.setAttribute('data-label', lbl.textContent);
    var keep = b.getAttribute('data-label');
    var done = function (t) {
      if (!b.classList.contains('ask')) lbl.textContent = t;
      b.classList.add('is-copied');
      if (b.id === 'copy-btn') { var cb = $('#copybox'); cb.classList.add('flash'); setTimeout(function () { cb.classList.remove('flash'); }, 900); }
      setTimeout(function () { lbl.textContent = keep; b.classList.remove('is-copied'); }, 1600);
    };
    var fallback = function () {
      var box = (b.parentElement && b.parentElement.querySelector('code')) || $('#mcp-url');
      if (box) { var rg = document.createRange(); rg.selectNodeContents(box); var s = getSelection(); s.removeAllRanges(); s.addRange(rg); }
      done('Select + copy');
    };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(function () { done('Copied'); }, fallback);
    else fallback();
  });

  /* ---------- 1 · client picker → exactly one thing to copy ---------- */
  var CLIENTS = {
    code: { what: 'copy this one line', copy: 'claude mcp add --transport http svagbot ' + URL_, how: ['Paste it in your terminal', 'Start Claude Code', 'Ask for $SVAG'] },
    app: { what: 'copy the URL', copy: URL_, how: ['Settings → Connectors', 'Add custom connector', 'Paste the URL, save'] },
    cursor: { what: 'copy this into .cursor/mcp.json', copy: '{ "mcpServers": { "svagbot": { "url": "' + URL_ + '" } } }', how: ['Open .cursor/mcp.json', 'Paste and save', 'Ask in chat'] },
    any: { what: 'copy the URL', copy: URL_, how: ['Add a remote MCP server', 'Transport: streamable HTTP', 'Paste the URL'] }
  };
  var clients = $$('.client');
  function pickClient(btn, focus) {
    var c = CLIENTS[btn.getAttribute('data-client')]; if (!c) return;
    clients.forEach(function (x) { var on = x === btn; x.setAttribute('aria-checked', on ? 'true' : 'false'); x.tabIndex = on ? 0 : -1; });
    $('#copy-what').textContent = c.what;
    $('#copy-text').textContent = c.copy;
    $('#copy-btn').setAttribute('data-copy', c.copy);
    $('#how').innerHTML = c.how.map(function (h, i) { return '<li><i>' + (i + 1) + '</i><span>' + esc(h) + '</span></li>'; }).join('');
    if (focus) btn.focus();
    if (window.gsap && !calm) {
      gsap.fromTo('#copybox', { y: 8, scale: .98 }, { y: 0, scale: 1, duration: .45, ease: 'back.out(2)' });
      gsap.from('#how li', { y: 10, opacity: 0, duration: .35, stagger: .08, ease: 'power2.out' });
    }
  }
  clients.forEach(function (b, i) {
    b.addEventListener('click', function () { pickClient(b); });
    b.addEventListener('keydown', function (e) {
      var d = (e.key === 'ArrowRight' || e.key === 'ArrowDown') ? 1 : (e.key === 'ArrowLeft' || e.key === 'ArrowUp') ? -1 : 0;
      if (d) { e.preventDefault(); pickClient(clients[(i + d + clients.length) % clients.length], true); }
    });
  });

  /* ---------- tools (static list = fallback; replaced by /api/v1) ---------- */
  var TOOLS = [
    { name: 'svag_token_stats', title: '$SVAG token stats', summary: 'Live $SVAG numbers on Base: price, 24h change, volume, liquidity, market cap and trades.', usOnlyBlocked: false, price: 'free' },
    { name: 'svag_quote', title: 'Quote a $SVAG trade', summary: 'Best price to buy or sell $SVAG against ETH, USDC or ANTc. Same routing as svagbot.com. Read-only.', usOnlyBlocked: true, price: 'free' },
    { name: 'svag_build_swap', title: 'Build an unsigned $SVAG swap', summary: 'A verified, unsigned swap transaction for your agent to sign and send on Base. Trades built here get 50% more stocks (ANTc).', usOnlyBlocked: true, price: 'free' },
    { name: 'svag_earned_stocks', title: 'Stocks earned by an address', summary: 'How much ANTc an address has received for trading $SVAG, with every payout tx.', usOnlyBlocked: false, price: 'free' },
    { name: 'svag_earn_stocks_info', title: 'How "trade $SVAG, earn stocks" works', summary: 'How trading $SVAG earns ANTc stocks, who is eligible, and how svagbot trades get 50% more stocks.', usOnlyBlocked: false, price: 'free' }
  ];
  var LABEL = { svag_token_stats: 'stats', svag_quote: 'quote', svag_build_swap: 'swap', svag_earned_stocks: 'earned', svag_earn_stocks_info: 'how', svag_project_overview: 'all', svag_stocks_leaderboard: 'top', svag_wallet: 'wallet', svag_holder_rewards: 'rewards', svag_holder_rewards_day: 'day', svag_burns: 'burns', svag_claude_winners: 'winners', svag_agents: 'agents',
    launchpad_tokens: 'tokens', launchpad_token: 'token', launchpad_token_trades: 'trades', launchpad_token_holders: 'holders', launchpad_token_candles: 'chart', launchpad_creators: 'makers', launchpad_creator: 'maker', launchpad_how_to_launch: 'guide', launchpad_pairs: 'pairs', launchpad_launch_post: 'launch', launchpad_token_quote: 'price', launchpad_build_swap: 'trade', launchpad_token_burn_and_dividends: 'burn+', svag_verify_contract: 'verify', svag_about: 'about' };
  var ASK = { svag_token_stats: 'show $SVAG stats', svag_quote: 'how much $SVAG do I get for 10 USDC?', svag_build_swap: 'buy me $SVAG for 0.01 ETH',
    svag_earned_stocks: 'how many stocks did my wallet earn?', svag_earn_stocks_info: 'how does trade $SVAG, earn stocks work?',
    svag_project_overview: 'how is svagbot doing right now?', svag_stocks_leaderboard: 'who earned the most stocks with $SVAG?', svag_wallet: 'what did my wallet get from svagbot?', svag_holder_rewards: 'what did $SVAG holders get this week?', svag_holder_rewards_day: 'who got $SVAG holder rewards yesterday?', svag_burns: 'how much $SVAG is burned?', svag_claude_winners: 'who won a Claude subscription on svagbot?', svag_agents: 'which onchain agents does svagbot run?',
    launchpad_tokens: 'top tokens launched through @svag_bot by volume', launchpad_token: 'tell me about this token: 0x…', launchpad_token_trades: 'latest trades of this token: 0x…', launchpad_token_holders: 'who holds this token: 0x…', launchpad_token_candles: 'show the chart of $SVAG for today', launchpad_creators: 'which creators earned the most?', launchpad_creator: 'what did my X account launch and earn?', launchpad_how_to_launch: 'how do I launch a token with @svag_bot?', launchpad_pairs: 'can I pair my token with NVIDIA?', launchpad_launch_post: 'write my launch post: Based Cat, $BCAT, on Clanker', launchpad_token_quote: 'how much of this token do I get for 0.01 ETH: 0x…', launchpad_build_swap: 'buy this token for 0.01 ETH: 0x…',
    launchpad_token_burn_and_dividends: 'what do holders of this token get: 0x…', svag_verify_contract: 'is this the real $SVAG: 0x…', svag_about: 'what is svagbot?' };
  var COLORS = [['#B6F569', '#0A0B0D'], ['#FFFFFF', '#0A0B0D'], ['#0066FF', '#FFFFFF'], ['#D4A27F', '#0A0B0D'], ['#CC9CEE', '#0A0B0D'], ['#FFD12F', '#0A0B0D']];
  var label = function (t) { return LABEL[t.name] || String(t.name || '').replace(/^(svag|launchpad)_/, '').split('_')[0].slice(0, 7) || 'tool'; };
  var askFor = function (t) { return ASK[t.name] || ('use ' + (t.title || t.name)); };
  var paint = function (el, i) { var c = COLORS[i % COLORS.length]; el.style.setProperty('--c', c[0]); el.style.setProperty('--t', c[1]); };

  var rack = $('#rack'), sel = 0;
  function renderRack() {
    rack.innerHTML = TOOLS.map(function (t, i) {
      return '<button class="cart big" role="option" aria-selected="' + (i === sel) + '" tabindex="' + (i === sel ? 0 : -1) + '" data-i="' + i + '"><span class="c-lbl">' + esc(label(t)) + '</span><span class="c-name">' + esc(t.name) + '</span></button>';
    }).join('');
    $$('.cart', rack).forEach(function (b, i) { paint(b, i); });
    rack.style.setProperty('--n', TOOLS.length);
    $('#tool-n').textContent = TOOLS.length;
    $('#dock-n').textContent = TOOLS.length;
    showTool(sel, false);
  }
  function showTool(i, anim) {
    var t = TOOLS[i]; if (!t) return; sel = i;
    $$('.cart', rack).forEach(function (b, j) { b.setAttribute('aria-selected', j === i ? 'true' : 'false'); b.tabIndex = j === i ? 0 : -1; });
    $('#d-title').textContent = t.title || t.name;
    $('#d-name').textContent = t.name;
    $('#d-sum').innerHTML = esc(t.summary).replace(/`([^`]+)`/g, '<code>$1</code>');
    var price = t.price && t.price !== 'free' ? esc(t.price) : 'free';
    $('#d-tags').innerHTML = '<span class="t' + (price === 'free' ? ' free' : '') + '">' + price + '</span>' + (t.usOnlyBlocked ? '<span class="t">not in the U.S.</span>' : '');
    var a = askFor(t); $('#d-ask').textContent = '“' + a + '”'; $('#d-copy').setAttribute('data-copy', a);
    var d = $('#detail'); if (anim && !calm) { d.classList.remove('swap'); void d.offsetWidth; d.classList.add('swap'); }
  }
  rack.addEventListener('click', function (e) { var b = e.target.closest('.cart'); if (!b) return; showTool(+b.getAttribute('data-i'), true); var d = $('#detail'), r = d.getBoundingClientRect(); if (r.top > window.innerHeight - 120) d.scrollIntoView({ behavior: calm ? 'auto' : 'smooth', block: 'center' }); });
  rack.addEventListener('mouseover', function (e) { var b = e.target.closest('.cart'); if (b && window.matchMedia('(hover: hover)').matches) showTool(+b.getAttribute('data-i'), true); });
  rack.addEventListener('keydown', function (e) {
    var d = (e.key === 'ArrowRight' || e.key === 'ArrowDown') ? 1 : (e.key === 'ArrowLeft' || e.key === 'ArrowUp') ? -1 : 0;
    if (!d) return; e.preventDefault(); var n = (sel + d + TOOLS.length) % TOOLS.length; showTool(n, true); $$('.cart', rack)[n].focus();
  });

  /* ---------- stage: scale 560×560 design to the box ---------- */
  var stage = $('#stage'), stIn = $('#st-in');
  function fit() { stIn.style.setProperty('--k', (stage.clientWidth / 560).toFixed(4)); }
  fit(); window.addEventListener('resize', fit);

  var bays = $('#bays'), carts = $('#carts'), lines = $('#lines');
  var N = 5, BX = function (i) { return 266 + i * 54; }, BY = 404;
  function buildDock() {
    N = Math.min(5, TOOLS.length);
    bays.innerHTML = ''; carts.innerHTML = '';
    for (var i = 0; i < 5; i++) { var b = document.createElement('i'); b.className = 'bay'; b.style.left = (i * 54) + 'px'; bays.appendChild(b); }
    TOOLS.slice(0, N).forEach(function (t, i) {
      var c = document.createElement('div'); c.className = 'cart'; c.innerHTML = '<span class="c-lbl">' + esc(label(t)) + '</span>';
      c.style.left = BX(i) + 'px'; c.style.top = BY + 'px'; paint(c, i); carts.appendChild(c);
    });
  }
  function idx(name) { for (var i = 0; i < N; i++) if (TOOLS[i].name === name) return i; return -1; }
  function line(html) {
    var el = document.createElement('div'); el.className = 'ln'; el.innerHTML = html; lines.appendChild(el);
    while (lines.children.length > 5) lines.removeChild(lines.firstChild);
    return el;
  }
  var L = {
    connect: '<span class="p">$</span><span>connect svagbot.com/mcp</span>',
    tools: function () { return '<span class="dim">connected ·</span><span>' + TOOLS.length + ' tools loaded</span><span class="ok">✓</span>'; },
    quote: '<span class="p">→</span><span>svag_quote</span><span class="ok">best route ✓</span>',
    build: '<span class="p">→</span><span>svag_build_swap</span><span class="ok">unsigned tx ✓</span>',
    sign: '<span class="p">✎</span><span>signed by your agent</span><span class="ok">sent on Base ✓</span>',
    land: '<span class="p">★</span><span>$ANTc stocks landed</span><span class="ok">50% more ✓</span>'
  };
  var PROMPT = 'buy me $SVAG for 0.01 ETH';

  function staticFinal() {   // reduced motion / no GSAP: the finished story as one picture
    lines.innerHTML = '';
    [L.tools(), '<span class="p">&gt;</span><span>' + PROMPT + '</span>', L.quote, L.build, L.land].forEach(line);
    $$('.bay').forEach(function (b, i) { if (i < N) b.classList.add('lit'); });
    ['#coin', '#earned', '#tag-base'].forEach(function (s) { $(s).style.opacity = 1; });
  }

  var tl = null;
  function buildDemo() {
    buildDock();
    if (tl) { tl.kill(); tl = null; }
    if (calm || !window.gsap) { staticFinal(); return; }
    var G = window.gsap, cable = $('#cable'), len = cable.getTotalLength(), packet = $('#packet');
    var cartEls = $$('.cart', carts), bayEls = $$('.bay', bays);
    var q = idx('svag_quote'), s = idx('svag_build_swap');
    var sparks = $('#burst'); sparks.innerHTML = new Array(13).join('<i></i>'); var sp = $$('i', sparks);
    var along = function (p) { var pt = cable.getPointAtLength(p * len); G.set(packet, { x: pt.x - 6, y: pt.y - 6 }); };

    // terminal + lights are derived from the timeline time (safe when looping or seeking)
    var T_LAND = cartEls.map(function (c, i) { return 1.6 + i * .17; }), lastKey = '';
    function sync() {
      var t = tl.time(), out = [];
      if (t >= .15) out.push(L.connect + (t < 1 ? '<span class="caret"></span>' : ''));
      if (t >= 1) out.push(L.tools());
      if (t >= 2.3) {
        var n = Math.max(0, Math.min(PROMPT.length, Math.round((t - 2.35) / .95 * PROMPT.length)));
        out.push('<span class="p">&gt;</span><span>' + esc(PROMPT.slice(0, n)) + '</span>' + (t < 3.35 ? '<span class="caret"></span>' : ''));
      }
      if (t >= 4.3) out.push(L.quote);
      if (t >= 5.1) out.push(L.build);
      if (t >= 6.75) out.push(L.sign);
      if (t >= 8.6) out.push(L.land);
      var key = out.join('|');
      if (key !== lastKey) { lastKey = key; lines.innerHTML = out.slice(-5).map(function (h) { return '<div class="ln">' + h + '</div>'; }).join(''); }
      bayEls.forEach(function (b, i) { b.classList.toggle('lit', i < N && t >= T_LAND[i] && t < 12.1); });
      if (q >= 0) cartEls[q].classList.toggle('glow', t >= 4.15 && t < 4.95);
      if (s >= 0) cartEls[s].classList.toggle('glow', t >= 4.95 && t < 6.2);
      var st = $('#ticket-st'), signed = t >= 6.6; st.textContent = signed ? 'signed' : 'unsigned'; st.classList.toggle('signed', signed);
    }
    tl = G.timeline({ repeat: -1, repeatDelay: .2, defaults: { ease: 'power2.out' }, onUpdate: sync });
    tl.set(['#coin', '#earned', '#tag-base', '#ticket', '#key', packet], { opacity: 0 }, 0)
      .set('#cable', { opacity: 0 }, 0)
      .to('#cable', { opacity: 1, duration: .5 }, .35)
      .from('#agent', { y: -14, duration: .5, ease: 'back.out(3)' }, .3);
    cartEls.forEach(function (c, i) {
      var t = 1.15 + i * .17;
      tl.fromTo(c, { x: 150 + i * 20, y: -340, rotation: 28 - i * 9, opacity: 0 }, { x: 0, y: 0, rotation: 0, opacity: 1, duration: .55, ease: 'back.out(1.5)' }, t)
        .fromTo('#boss', { y: 0 }, { y: 4, duration: .08, yoyo: true, repeat: 1, ease: 'none', immediateRender: false }, t + .45);
    });
    tl
      // request travels to svagbot
      .set(packet, { opacity: 1 }, 3.4)
      .to({ p: 0 }, { p: 1, duration: .55, ease: 'power1.inOut', onUpdate: function () { along(this.targets()[0].p); } }, 3.4)
      .set(packet, { opacity: 0 }, 3.95)
      .to('#boss', { y: -16, duration: .18, yoyo: true, repeat: 1, ease: 'power2.out' }, 3.95);
    if (q >= 0) tl.to(cartEls[q], { y: -18, duration: .25, yoyo: true, repeat: 1 }, 4.15);
    if (s >= 0) tl.to(cartEls[s], { y: -18, duration: .25, yoyo: true, repeat: 1 }, 4.95);
    tl
      // unsigned tx comes back to the agent
      .fromTo('#ticket', { x: 0, y: 0, scale: .2, rotation: 0, opacity: 0 }, { scale: 1, opacity: 1, duration: .35, ease: 'back.out(2)', immediateRender: false }, 5.2)
      .to('#ticket', { x: -80, y: -58, rotation: -6, duration: .7, ease: 'power2.inOut' }, 5.6)
      // the agent signs with its own key
      .fromTo('#key', { scale: 0, rotation: -40, opacity: 0 }, { scale: 1, rotation: 0, opacity: 1, duration: .4, ease: 'back.out(2.5)', immediateRender: false }, 6.35)
      .to('#ticket', { scale: 1.12, duration: .12, yoyo: true, repeat: 1 }, 6.6)
      // to Base
      .to('#key', { opacity: 0, duration: .3 }, 7.1)
      .to('#ticket', { x: -178, y: -193, scale: .35, rotation: 0, opacity: 0, duration: .65, ease: 'power2.in' }, 7.1)
      .fromTo('#base', { scale: 1 }, { scale: 1.18, duration: .16, yoyo: true, repeat: 1, ease: 'power2.out' }, 7.72)
      .to('#tag-base', { opacity: 1, duration: .3 }, 7.75)
      // $ANTc lands on the agent
      .fromTo('#coin', { y: -70, opacity: 0, rotationY: 0, scale: .6 }, { y: 0, opacity: 1, scale: 1, rotationY: 720, duration: 1.0, ease: 'bounce.out', immediateRender: false }, 8.1)
      .fromTo('#earned', { scale: .3, opacity: 0, rotation: -8 }, { scale: 1, opacity: 1, rotation: -3, duration: .45, ease: 'back.out(2.5)', immediateRender: false }, 8.75)
      .to('#agent', { y: -12, duration: .16, yoyo: true, repeat: 3, ease: 'power2.out' }, 8.8);
    sp.forEach(function (el, i) {
      var a = (i / sp.length) * Math.PI * 2, d = 50 + (i % 3) * 22;
      tl.fromTo(el, { x: 0, y: 0, opacity: 1, scale: 1 }, { x: Math.cos(a) * d, y: Math.sin(a) * d, opacity: 0, scale: .4, duration: .7, ease: 'power2.out', immediateRender: false }, 8.95);
    });
    tl.to('#coin', { rotationY: '+=360', duration: 1.6, ease: 'power1.inOut' }, 9.6)
      .to(['#coin', '#earned', '#tag-base'], { opacity: 0, duration: .4 }, 12.0)
      .to(cartEls, { opacity: 0, y: -20, duration: .35, stagger: .04, ease: 'power2.in' }, 12.0)
      .to({}, { duration: .1 }, 12.5);

    // only run while visible
    if ('IntersectionObserver' in window) new IntersectionObserver(function (es) { es.forEach(function (e) { if (tl) e.isIntersecting ? tl.play() : tl.pause(); }); }, { threshold: .15 }).observe(stage);
  }

  renderRack();
  var started = false;
  function start() { if (started) return; started = true; buildDemo(); }
  // live tools: rebuild rack + dock when /api/v1 answers; start the demo anyway after a short wait
  if (window.fetch) {
    fetch('/api/v1', { headers: { accept: 'application/json' } })
      .then(function (res) { if (!res.ok) throw new Error(res.status); return res.json(); })
      .then(function (j) {
        var eps = (j && j.endpoints) || [];
        if (eps.length) { TOOLS = eps; sel = 0; renderRack(); if (started) buildDemo(); }
      })
      .catch(function () {})
      .then(start);
    setTimeout(start, 1200);
  } else start();
})();
