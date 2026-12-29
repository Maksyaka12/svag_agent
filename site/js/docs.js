/* svagbot.com/docs: menu on phones, search, copy buttons, live numbers, "on this page" highlight. No libraries. */
(function () {
  'use strict';
  var $ = function (s, r) { return (r || document).querySelector(s); }, all = function (s) { return [].slice.call(document.querySelectorAll(s)); };
  var root = document.documentElement, burger = $('.burger'), side = $('.side'), cur = $('[aria-current]', side);
  function menu(on) { root.classList.toggle('menu-open', on); burger.setAttribute('aria-expanded', on); burger.setAttribute('aria-label', on ? 'close menu' : 'open menu'); }
  burger.addEventListener('click', function () { menu(!root.classList.contains('menu-open')); });
  if (cur && side.scrollHeight > side.clientHeight) side.scrollTop = cur.offsetTop - side.clientHeight / 2;

  document.addEventListener('click', function (e) {
    var b = e.target.closest('.copy'); if (!b) return;
    navigator.clipboard.writeText(b.dataset.copy).then(function () { b.textContent = 'Copied'; }, function () { b.textContent = 'Select it'; }).then(function () { setTimeout(function () { b.textContent = 'Copy'; }, 1500); });
  });

  var cp = $('.copypage'); if (cp) cp.addEventListener('click', function () { fetch(cp.dataset.md).then(function (r) { return r.text(); }).then(function (t) { return navigator.clipboard.writeText(t); }).then(function () { cp.textContent = 'Copied'; }, function () { cp.textContent = 'Could not copy'; }).then(function () { setTimeout(function () { cp.textContent = 'Copy page'; }, 1500); }); });

  // search: all pages are in one small file, loaded on the first use
  var dlg = $('.search'), inp = $('input', dlg), list = $('ul', dlg), data = null, at = 0;
  function open() { menu(false); if (!dlg.open) dlg.showModal(); inp.select(); if (!data) fetch('/docs/search.json').then(function (r) { return r.json(); }).then(function (d) { data = d; draw(); }, function () { say('search could not load, use the menu'); }); else draw(); }
  function say(t) { list.textContent = ''; var li = document.createElement('li'); li.className = 'none'; li.textContent = t; list.append(li); }
  function draw() {
    var q = inp.value.trim().toLowerCase(), words = q.split(/\s+/).filter(Boolean); if (!data) return;
    var hits = data.map(function (p) {
      var t = p.t.toLowerCase(), d = p.d.toLowerCase(), x = p.x.toLowerCase(), s = 0, head = null;
      for (var i = 0; i < words.length; i++) { var w = words[i], n = 0; if (t.indexOf(w) >= 0) n += 10; if (d.indexOf(w) >= 0) n += 4; p.h.forEach(function (h) { if (h[1].toLowerCase().indexOf(w) >= 0) { n += 5; head = head || h; } }); if (x.indexOf(w) >= 0) n += 1; if (!n) return null; s += n; }
      var k = words.length ? x.indexOf(words[0]) : -1;
      return { p: p, s: s, h: t.indexOf(q) >= 0 ? null : head, d: d.indexOf(words[0]) >= 0 || k < 0 ? p.d : '…' + p.x.slice(Math.max(0, k - 40), k + 80) + '…' };
    }).filter(Boolean).sort(function (a, b) { return b.s - a.s; }).slice(0, 8);
    if (!hits.length) { say('nothing found. try another word, or ask @svag_bot on X'); return; }
    list.textContent = ''; at = 0;
    hits.forEach(function (h, i) { var li = document.createElement('li'), a = document.createElement('a'), sm = document.createElement('small'); a.href = h.p.u + (h.h ? '#' + h.h[0] : ''); a.textContent = h.p.t + (h.h ? ' › ' + h.h[1] : ''); sm.textContent = h.d; a.append(sm); li.append(a); if (!i) li.className = 'on'; list.append(li); });
  }
  $('[data-find]').addEventListener('click', open); inp.addEventListener('input', draw); dlg.addEventListener('click', function (e) { if (e.target === dlg || e.target.closest('a')) dlg.close(); });
  inp.addEventListener('keydown', function (e) {
    var li = list.children; if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (li[at]) li[at].className = ''; at = (at + (e.key === 'ArrowDown' ? 1 : -1) + li.length) % li.length; li[at].className = 'on'; li[at].scrollIntoView({ block: 'nearest' }); }
    if (e.key === 'Enter') { var a = li[at] && $('a', li[at]); if (a) { dlg.close(); location.href = a.href; } }
  });
  document.addEventListener('keydown', function (e) { if ((e.key === '/' && !/INPUT|TEXTAREA/.test(e.target.tagName)) || (e.key === 'k' && (e.ctrlKey || e.metaKey))) { e.preventDefault(); open(); } if (e.key === 'Escape') menu(false); });

  var toc = all('.toc a'), heads = all('article h2');
  function mark() { var k = 0; heads.forEach(function (h, i) { if (h.getBoundingClientRect().top < 140) k = i; }); toc.forEach(function (a, i) { a.classList.toggle('on', i === k); }); }
  if (toc.length) { mark(); addEventListener('scroll', mark, { passive: true }); }

  // a link to one question opens it
  function ask() { var d = location.hash.length > 1 && document.getElementById(decodeURIComponent(location.hash.slice(1))); if (d && d.tagName === 'DETAILS') { d.open = true; d.scrollIntoView({ block: 'start' }); } }
  ask(); addEventListener('hashchange', ask);

  var live = $('[data-live]');
  if (live) fetch('/api/v1/project').then(function (r) { return r.ok ? r.json() : Promise.reject(); }).then(function (p) {
    var v = { payouts: p.earnStocks.payouts, wallets: p.earnStocks.wallets, tokens: p.launchpad.tokens, burned: Math.round(p.burned.svag) };
    for (var k in v) { if (!(v[k] > 0)) return; $('[data-l="' + k + '"]', live).textContent = v[k].toLocaleString('en-US'); } live.hidden = false;
  }).catch(function () {});
})();
