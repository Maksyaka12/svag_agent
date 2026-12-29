/* launchpad: pick a pair + settings → the exact post for @svag_bot, opened on X (22.12.2026).
   Launchpad (o1 / Clanker, 23.12) + pair. Pairs = the real o1 list, all of them are on Clanker too (data/pairs.json, logos img/pairs/, built by apps/tools/build-pairs.mjs). */
(function () {
  'use strict';
  var box = document.querySelector('[data-lpp]'); if (!box) return;
  var $ = function (s) { return box.querySelector(s); }, all$ = function (s, f) { Array.prototype.forEach.call(document.querySelectorAll(s), f); };
  var list = $('[data-pair-list]'), post = $('[data-pair-post]'), go = $('[data-pair-go]'), cnt = $('[data-pair-cnt]');
  var FIRST = 'ETH USDC ANTc NVDA AAPL AMZN GOOGL TSLA SPCX META MSFT cbBTC COIN HOOD MSTR AERO NFLX AMD PLTR CRCL GME RDDT UBER DIS NKE MCD KO SBUX COST WMT INTC AVGO TSM MU ORCL SHOP SPOT ABNB RBLX V MA JPM IVV IBIT IAU cbDOGE cbXRP cbHYPE BNKR Basecat BLUECHIP VVV MORPHO CLANKER'.split(' ');
  var all = [], pad = 'o1', pair = 'ETH', kind = '', fee = { me: 100, holders: 0, burn: 0 };
  var say = function (p) { return p[4] || p[0]; };
  function logo(p) {
    var l = document.createElement('span'); l.className = 'lpp-lg'; l.textContent = p[0].charAt(0).toUpperCase();
    var src = p[0] === 'ETH' ? 'img/tok/eth.svg' : p[3] ? 'img/pairs/' + p[3] + '.webp' : '';
    if (src) { var i = new Image(); i.alt = ''; i.loading = 'lazy'; i.decoding = 'async'; i.onerror = function () { l.textContent = p[0].charAt(0).toUpperCase(); }; i.src = src; l.textContent = ''; l.appendChild(i); }
    return l;
  }
  var PADS = { o1: 'o1', clanker: 'Clanker' };
  function setPad(v) { pad = v; all$('[data-pad]', function (b) { var on = b.getAttribute('data-pad') === v; b.setAttribute('aria-checked', String(on)); b.tabIndex = on ? 0 : -1; }); write(); }
  function draw() {
    var f = document.createDocumentFragment();
    all.forEach(function (p) {
      if (kind && p[2] !== kind) return;
      var b = document.createElement('button'), t = document.createElement('span'), s = document.createElement('b'), n = document.createElement('small');
      b.type = 'button'; b.className = 'lpp-c'; b.dataset.say = say(p); b.setAttribute('aria-pressed', String(say(p) === pair)); s.textContent = p[0]; n.textContent = p[1]; n.title = p[1];
      t.appendChild(s); t.appendChild(n); b.appendChild(logo(p)); b.appendChild(t); f.appendChild(b);
    });
    list.textContent = ''; list.appendChild(f); list.scrollTop = 0;
  }
  function pick(v) { pair = v; Array.prototype.forEach.call(list.children, function (x) { x.setAttribute('aria-pressed', String(x.dataset.say === v)); }); write(); }
  var val = function (k) { return $('[data-pf="' + k + '"]').value.trim().replace(/\s+/g, ' '); };
  var num = function (k, min, max) { var v = parseFloat(val(k).replace(',', '.')); var ok = v >= min && v <= max, i = $('[data-pf="' + k + '"]'); i.setAttribute('aria-invalid', String(!ok && val(k) !== '' && !(k === 'dev' && v === 0))); return ok ? v : null; };
  function write() {
    var name = val('name'), tick = val('tick').replace(/[^a-z0-9]/gi, '').toUpperCase(), buy = num('buy', 1, 10), sell = num('sell', 1, 10), dev = num('dev', 0.000001, 0.24);

    // one setting per line; what is not set is not in the post
    var o = [];
    if (name) o.push('name: ' + name);
    if (tick) o.push('ticker: $' + tick);
    o.push('launchpad: ' + PADS[pad], 'pair: ' + pair);
    if (buy && sell && buy === sell && buy !== 1.5) o.push('tax: ' + buy + '%');
    if (buy && sell && buy !== sell) o.push('buy tax: ' + buy + '%', 'sell tax: ' + sell + '%');
    // one person ("@bob") or several with their percent ("30% @bob, 20% @ann", 25.12, Clanker only); what is left stays with me
    var to = val('to'), WHO = /^(0x[0-9a-f]{40}|(?:https?:\/\/)?(?:(?:www\.)?(?:x|twitter)\.com\/)?@?\w{1,15})$/i, clean = function (w) { return /^0x.{40}$/i.test(w) ? w : '@' + w.replace(/^.*[\/@]/, ''); }, note = '';
    var parts = to.split(/\s*[,;]\s*/).filter(Boolean).map(function (p) { var m = /^(\d+(?:\.\d+)?)\s*%\s*(\S+)$/.exec(p) || /^(\S+)\s+(\d+(?:\.\d+)?)\s*%?$/.exec(p); return m ? (/^\d/.test(m[1]) && !/^0x/i.test(m[1]) ? { n: +m[1], w: m[2] } : { n: +m[2], w: m[1] }) : { w: p }; });
    var many = parts.length > 1 || (parts[0] && parts[0].n > 0 && parts[0].n < fee.me), used = parts.reduce(function (s, p) { return s + (p.n || 0); }, 0), good = parts.every(function (p) { return WHO.test(p.w); });
    if (many && good) {
      if (parts.some(function (p) { return !(p.n > 0); })) note = 'add a percent for each person: 30% @bob, 20% @ann';
      else if (used > fee.me) note = 'together they get ' + used + '%, the creator part is ' + fee.me + '%';
      else if (parts.length + (used < fee.me ? 1 : 0) > 7) note = 'up to 7 people, you included';
      else if (pad !== 'clanker') note = 'several people work on Clanker: pick it above';
      good = !note;
    }
    $('[data-pf="to"]').setAttribute('aria-invalid', String(!good)); var tn = $('[data-to-note]'); tn.textContent = note || 'several people: 30% @bob, 20% @ann'; tn.classList.toggle('bad', !!note);
    var mine = !good || !fee.me ? '' : many ? [used < fee.me ? +(fee.me - used).toFixed(2) + '% me' : ''].concat(parts.map(function (p) { return p.n + '% ' + clean(p.w); })).filter(Boolean).join(', ') : parts[0] ? fee.me + '% ' + clean(parts[0].w) : '';
    if (mine || fee.me !== 100) o.push('fees: ' + [fee.me ? mine || fee.me + '% me' : '', fee.holders ? fee.holders + '% holders' : '', fee.burn ? fee.burn + '% burn' : ''].filter(Boolean).join(', '));
    if (dev) o.push('dev buy: ' + String(+dev.toFixed(6)) + ' ETH');
    var d = val('desc'); if (d) o.push('description: ' + d);
    [['web', 'website'], ['x', 'X'], ['tg', 'Telegram']].forEach(function (k) { var v = val(k[0]); if (v) o.push(k[1] + ': ' + (k[0] === 'x' ? 'x.com/' + v.replace(/^(https?:\/\/)?(www\.)?((x|twitter)\.com\/)?@?/i, '') : k[0] === 'tg' ? 't.me/' + v.replace(/^(https?:\/\/)?((t|telegram)\.me\/)?@?/i, '') : v)); });
    if ($('[data-pf="pic"]').checked) o.push('logo: my picture');
    var head = ' launch ' + (name || tick ? 'a token' : 'something based');
    post.textContent = ''; var at = document.createElement('b'); at.textContent = '@svag_bot'; post.appendChild(at); post.appendChild(document.createTextNode(head));
    o.forEach(function (l) { post.appendChild(document.createTextNode('\n')); var hot = /^(launchpad|pair): (.*)$/.exec(l); if (hot) { var m = document.createElement('mark'); m.textContent = hot[2]; post.appendChild(document.createTextNode(hot[1] + ': ')); post.appendChild(m); } else post.appendChild(document.createTextNode(l)); });
    var text = '@svag_bot' + head + '\n' + o.join('\n'), len = text.replace(/(https?:\/\/)?[\w-]+(\.[\w-]+)+(\/[^\s,]*)?/g, function (u) { return /^[a-z]{2,}$/i.test(u.replace(/^https?:\/\//i, '').split('/')[0].split('.').pop()) ? new Array(24).join('x') : u; }).length;   // X counts every link as 23
    cnt.textContent = len + '/280' + (len > 280 ? ' · needs X Premium' : ''); cnt.classList.toggle('over', len > 280);
    go.href = 'https://x.com/intent/post?text=' + encodeURIComponent(text);
  }
  function seg(sel, f) { all$(sel, function (b) { b.addEventListener('click', function () { all$(sel, function (x) { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', String(x === b)); }); f(b); }); }); }
  list.addEventListener('click', function (e) { var b = e.target.closest('.lpp-c'); if (b) pick(b.dataset.say); });
  seg('[data-pk]', function (b) { kind = b.getAttribute('data-pk'); draw(); });
  // creator / holders / burn: always 100% together, moving one takes from (or gives to) the others
  function setFee(k, v) {
    v = Math.max(0, Math.min(100, Math.round(Number(v) || 0))); var left = 100 - v;
    if (k === 'me') { fee.burn = Math.min(fee.burn, left); fee.holders = left - fee.burn; }
    else { var other = k === 'burn' ? 'holders' : 'burn'; fee[other] = Math.min(fee[other], left); fee.me = left - fee[other]; }
    fee[k] = v; showFee(); write();
  }
  function showFee() {
    ['me', 'holders', 'burn'].forEach(function (k) {
      var r = $('[data-fr="' + k + '"]'), n = $('[data-fn="' + k + '"]');
      r.value = fee[k]; r.style.setProperty('--v', fee[k] + '%'); if (n !== document.activeElement) n.value = fee[k];
    });
  }
  all$('[data-fr]', function (i) { i.addEventListener('input', function () { setFee(i.getAttribute('data-fr'), i.value); }); });
  all$('[data-fn]', function (i) { i.addEventListener('input', function () { setFee(i.getAttribute('data-fn'), i.value); }); i.addEventListener('blur', showFee); });
  showFee();
  $('[data-pair-form]').addEventListener('input', write);
  $('[data-pair-form]').addEventListener('submit', function (e) { e.preventDefault(); });
  all$('[data-pick]', function (b) { b.addEventListener('click', function () { pick(b.getAttribute('data-pick')); document.getElementById('pair').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); }); });
  all$('[data-pad]', function (b) { b.addEventListener('click', function () { setPad(b.getAttribute('data-pad')); });
    b.addEventListener('keydown', function (e) { if (/^Arrow/.test(e.key)) { e.preventDefault(); setPad(pad === 'o1' ? 'clanker' : 'o1'); $('[data-pad="' + pad + '"]').focus(); } }); });
  all$('[data-pad-pick]', function (b) { b.addEventListener('click', function () { setPad(b.getAttribute('data-pad-pick')); document.getElementById('pair').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); }); });
  setPad(pad);
  fetch('data/pairs.json').then(function (r) { return r.json(); }).then(function (j) {
    var at = function (p) { var i = p[4] ? -1 : FIRST.indexOf(p[0]); return i < 0 ? 999 : i; };
    all = j.pairs.slice().sort(function (a, b) { return at(a) - at(b) || (a[0].toLowerCase() < b[0].toLowerCase() ? -1 : 1); });
    var st = all.filter(function (p) { return p[2] === 's'; }).length;
    $('[data-n-all]').textContent = '(' + all.length + ')'; $('[data-n-s]').textContent = '(' + st + ')'; $('[data-n-c]').textContent = '(' + (all.length - st) + ')';
    all$('[data-pair-n]', function (n) { n.textContent = all.length - 7; });
    draw();
  }).catch(function () { list.innerHTML = '<p class="lpp-none">the list did not load. you can still name any asset in your post.</p>'; });
})();
