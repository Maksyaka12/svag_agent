/* Trade section (31.12.2026): starts the 3D scene, small live touches around the swap card, live numbers. Never touches the swap itself. */
(function () {
  'use strict';
  var $ = function (s, r) { return (r || document).querySelector(s); }, sec = $('#swap'); if (!sec) return;
  var box = $('.tz-stage', sec), card = $('#swap-card'), scene = null, started = false;
  function flat() { box.classList.add('is-flat'); }
  new IntersectionObserver(function (es, io) {
    if (!es[0].isIntersecting || started) return; started = true; io.disconnect();
    import('/js/trade-scene.js').then(function (m) { return m.startScene(sec, box); }).then(function (s) { scene = window.__tz = s; sec.classList.add('is-3d'); }).catch(flat);
  }, { rootMargin: '300px 0px' }).observe(sec);

  /* swap card: details appear with the quote, the prize row lights up from $1, coins fall when an amount is typed */
  if (card) {
    var rate = $('#sw-rate'), usd = $('#sw-in-usd'), amt = $('#sw-in'), win = $('.tz-win', card), last = 0;
    var sync = function () {
      card.classList.toggle('has-quote', !!rate && !/^\s*[—–-]?\s*$/.test(rate.textContent));
      var v = parseFloat(((usd && usd.textContent) || '').replace(/[^\d.]/g, ''));
      if (win) win.classList.toggle('on', v >= 1);
    };
    [rate, usd].forEach(function (el) { if (el) new MutationObserver(sync).observe(el, { childList: true, characterData: true, subtree: true }); });
    sync();
    if (amt) amt.addEventListener('input', function () { var n = Date.now(); if (scene && +amt.value > 0 && n - last > 900) { last = n; scene.drop(3); } });
    new MutationObserver(function () { if (card.classList.contains('success') && !card._p) { card._p = 1; if (scene) scene.party(); setTimeout(function () { card._p = 0; }, 3000); } }).observe(card, { attributes: true, attributeFilter: ['class'] });
  }

  /* live numbers: what was already paid + one real recent payout */
  var live = $('[data-tz-live]'), pay = $('[data-tz-pay]');
  if (live || pay) fetch('/api/v1/payouts?top=1&recent=40', { headers: { accept: 'application/json' } }).then(function (r) { if (!r.ok) throw 0; return r.json(); }).then(function (d) {
    if (live && d.totals && d.totals.wallets) { $('b', live).textContent = (+d.totals.antc).toFixed(1) + ' $ANTc'; $('i', live).textContent = Number(d.totals.wallets).toLocaleString('en-US') + ' wallets'; live.hidden = false; }
    var a = (d.recent || []).slice().sort(function (x, y) { return y.amountAntc - x.amountAntc; })[0];
    if (pay && a) {
      var m = Math.max(1, Math.round((Date.now() - new Date(a.at)) / 60000)), ago = m < 60 ? m + ' min ago' : m < 1440 ? Math.round(m / 60) + ' h ago' : Math.round(m / 1440) + ' d ago';
      $('b', pay).textContent = '+' + (+a.amountAntc).toFixed(5).replace(/0+$/, '') + ' $ANTc'; $('small', pay).textContent = a.address.slice(0, 6) + '…' + a.address.slice(-4) + ' · ' + ago; pay.href = a.basescan; pay.hidden = false;
    }
  }).catch(function () {});
})();
