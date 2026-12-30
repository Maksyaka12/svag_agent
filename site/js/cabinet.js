/* svagbot page (rebuilt 20.12.2026). Two states inside the terminal window:
   - signed out: what svagbot is + one block "connect your X to set up your svagbot";
   - signed in with X: the person's own svagbot, like a Claude Code session: who, wallet (balance, top up by address /
     QR / from a browser wallet, export key), fees ready to claim (Claim all → launcher /me/claim), stats, my tokens.
   Sign-in itself: js/swap/connect.js (window.svagAuth, Privy). X login → the X's embedded wallet = the svagbot wallet.
   localhost ?me=preview shows the signed-in view with real on-chain data of @mksvibe's launch wallet, no sign-in. */
(function () {
  'use strict';
  var root = document.querySelector('[data-cab]'); if (!root) return;
  var $ = function (s) { return document.querySelector(s); };
  var $$ = function (s) { return Array.prototype.slice.call(document.querySelectorAll(s)); };
  var out = $('[data-cab-out]'), box = $('[data-cab-in]');
  var RPC = 'https://mainnet.base.org', ESCROWS = ['0xFae34Bd1311b37d315bF412cc1a4e441F07f4517', '0x5dd237d1f716C65426CCd2FAe82B95109825FA61'],   // creator fees wait in two places: o1, Clanker (23.12)
    O1 = 'https://api.launch.o1.exchange/v1/tokens/8453/';
  var usd = function (n) { if (n == null || isNaN(n)) return '–'; return n >= 1e3 ? '$' + (n / 1e3).toFixed(1) + 'K' : '$' + n.toFixed(2); };
  var esc = function (t) { return String(t == null ? '' : t).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
  var rpc = function (method, params) { return fetch(RPC, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: method, params: params }) }).then(function (r) { return r.json(); }).then(function (j) { return BigInt(j.result || '0x0'); }); };
  var pad = function (a) { return a.toLowerCase().replace(/^0x/, '').padStart(64, '0'); };
  function say(t) { var m = $('[data-cab-msg]'); if (m) m.textContent = t; }
  function status(on, user) { var st = $('[data-cab-status]'); if (!st) return; st.textContent = on ? 'connected · @' + user : 'not connected'; st.classList.toggle('on', !!on); }
  function view(signedIn) { out.hidden = signedIn; box.hidden = !signedIn; }

  // 23.12: one clear next step after signing in: top up → first post → gone
  // enough ETH for a launch → "you're all set" next to the name; otherwise the strip below says what is missing
  // 24.12: Clanker needs no ETH, so an empty wallet is ready for Clanker; o1 opens after a top up
  function allSet(full) { $('[data-cab-set]').hidden = false; $('[data-cab-set-t]').textContent = full ? 'you\'re all set' : 'ready on Clanker'; $('[data-cab-sub]').textContent = full ? 'ready to launch · tag @svag_bot on X' : 'launch free on Clanker · add ETH for o1'; }
  function nextStep(bal, tokens) {
    var n = $('[data-cab-next]'); if (!n) return; var low = bal < 0.0015; allSet(!low); n.hidden = tokens > 0; if (n.hidden) return;
    n.classList.toggle('two', low); $('[data-cab-next-two]').hidden = !low; $('[data-cab-next-post]').hidden = low;
    $('[data-cab-next-n]').textContent = low ? '2 of 3' : '3 of 3';
    $('[data-cab-next-h]').textContent = low ? 'where do you want to launch?' : 'post your first launch on X';
    $('[data-cab-next-p]').textContent = low ? 'X is connected and your wallet is ready.' : 'write "@svag_bot launch something based", or describe your own token. it can go to o1 or Clanker.';
    $('[data-cab-next-top]').onclick = function () { $('[data-cab-topup]').click(); };
  }
  // 24.12: my launches, filter by launchpad (all / o1 / Clanker)
  var padSel = 'all', padOf = function (t) { return t.pad === 'clanker' ? 'clanker' : 'o1'; };
  function padFilter(tokens) {
    var box = $('[data-cab-flt]'), list = $('[data-cab-tokens]'), cnt = { all: tokens.length, o1: 0, clanker: 0 };
    tokens.forEach(function (t) { cnt[padOf(t)]++; });
    box.hidden = !tokens.length; if (box.hidden) return;
    var draw = function () {
      box.innerHTML = ['all', 'o1', 'clanker'].map(function (k) {
        return '<button type="button" class="mono" data-pf="' + k + '" aria-pressed="' + (k === padSel) + '">' + (k !== 'all' && window.svagPadLg ? window.svagPadLg(k) : '') + (k === 'clanker' ? 'Clanker' : k) + '<i>' + cnt[k] + '</i></button>';
      }).join('');
      list.querySelectorAll('li[data-pad]').forEach(function (li) { li.hidden = padSel !== 'all' && li.getAttribute('data-pad') !== padSel; });
      var none = list.querySelector('.cd-none'); if (none) none.remove();
      if (!cnt[padSel]) list.insertAdjacentHTML('beforeend', '<li class="cab-empty mono cd-none">nothing on ' + (padSel === 'clanker' ? 'Clanker' : 'o1') + ' yet</li>');
    };
    box.onclick = function (e) { var b = e.target.closest('[data-pf]'); if (!b) return; var k = b.getAttribute('data-pf'); padSel = k; draw(); var f = box.querySelector('[data-pf="' + k + '"]'); if (f) f.focus({ preventScroll: true }); };
    draw();
  }
  /* ---------- what the wallet holds (23.12: it showed only ETH) ----------
     ETH, USDC, ANTc, $SVAG, every token launched through svagbot (own or bought) and the assets they are paired with.
     One eth_call (Multicall3) for all balances; prices from the live service. Used by the wallet panel and by Send. */
  var MC3 = '0xcA11bde05977b3631167028862bE2a173976CA11', SVAG_CA = '0xb200000000000000000000c6BFaaf26aAd50f901', ANTC_CA = '0xb20000000000000000000016e38FD364d271Ba28';
  var word = function (n) { return BigInt(n).toString(16).padStart(64, '0'); };
  function balancesOf(wallet, cas) {   // cas: contract address, or null = ETH → [BigInt | null]
    var n = cas.length, head = '', body = '';
    cas.forEach(function (ca, i) {
      head += word(n * 32 + i * 192);   // each call: target, allowFailure, offset of the data, its length (36), data in 64 bytes
      body += pad(ca || MC3) + word(1) + word(96) + word(36) + ((ca ? '70a08231' : '4d2301cc') + pad(wallet)).padEnd(128, '0');   // balanceOf / getEthBalance
    });
    return fetch(RPC, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_call', params: [{ to: MC3, data: '0x82ad56cb' + word(32) + word(n) + head + body }, 'latest'] }) })
      .then(function (r) { return r.json(); }).then(function (j) {
        var h = String(j.result || '').slice(2), at = function (w) { return h.substr(w * 64, 64); };
        if (h.length < (2 + n) * 64 || BigInt('0x' + at(1)) !== BigInt(n)) throw new Error('Base did not answer');
        return cas.map(function (_, i) { var s = 2 + Number(BigInt('0x' + at(2 + i))) / 32; return BigInt('0x' + at(s)) === 1n && BigInt('0x' + at(s + 2)) >= 32n ? BigInt('0x' + at(s + 3)) : null; });
      });
  }
  function holdings(me) {   // → [{ ref, sym, name, ca, dec, img, raw, n, usd }], ETH always first, then by value
    return Promise.all([window.svagLaunches(), window.svagPairLogos()]).then(function (r) {
      var all = r[0], logos = r[1], live = (window.svagLive && window.svagLive.tokens) || {}, by = {}, list = [];
      var add = function (t) { var k = (t.ca || 'eth').toLowerCase(); if (by[k]) { by[k].px = by[k].px || t.px || 0; by[k].img = by[k].img || t.img; return; } by[k] = t; list.push(t); };
      add({ ref: 'ETH', sym: 'ETH', name: 'Ether', ca: null, dec: 18, img: 'img/tok/eth.svg' });
      add({ ref: 'USDC', sym: 'USDC', name: 'USD Coin', ca: '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913', dec: 6, img: 'img/tok/usdc.svg', px: 1 });
      add({ ref: 'ANTc', sym: 'ANTc', name: 'Anthropic (tokenized)', ca: ANTC_CA, dec: 8, img: 'img/antc.webp' });
      add({ ref: 'SVAG', sym: 'SVAG', name: 'Sovereign Agent', ca: SVAG_CA, dec: 18, img: 'img/svag-logo.png', page: 1 });
      all.concat(me.tokens || []).forEach(function (t) { if (!t.demo && /^0x[0-9a-fA-F]{40}$/.test(t.ca)) add({ ref: t.ca, sym: t.ticker || t.name || 'token', name: t.name || '', ca: t.ca, dec: 18, img: t.img || '', page: 1 }); });
      Object.keys(live).forEach(function (ca) {
        var d = live[ca], m = d.market_data || {}, q = (d.launch && d.launch.quote) || {}, qa = String(q.address || '').toLowerCase(), qp = m.quote_price ? +m.quote_price.usd : 0;
        if (by[ca]) { by[ca].px = by[ca].px || (m.price && +m.price.usd) || 0; by[ca].img = by[ca].img || (d.token && d.token.image_url) || ''; if (d.token && d.token.decimals != null) by[ca].dec = +d.token.decimals; }
        if (/^0x0{40}$/.test(qa)) by.eth.px = by.eth.px || qp;
        else if (/^0x[0-9a-f]{40}$/.test(qa)) add({ ref: q.address, sym: q.symbol === 'ANT' ? 'ANTc' : q.symbol, name: '', ca: q.address, dec: q.decimals == null ? 18 : +q.decimals, img: logos[qa] || q.logo_url || q.image_url || '', px: qp });
      });
      return balancesOf(me.wallet, list.map(function (t) { return t.ca; })).then(function (v) {
        if (v[0] == null) throw new Error('Base did not answer');
        list.forEach(function (t, i) { t.raw = v[i] || 0n; t.n = Number(t.raw) / Math.pow(10, t.dec); t.usd = t.px ? t.n * t.px : null; });
        return list.filter(function (t, i) { return !i || t.raw > 0n; }).sort(function (a, b) { return a.ref === 'ETH' ? -1 : b.ref === 'ETH' ? 1 : (b.usd || 0) - (a.usd || 0); });
      });
    });
  }
  var ROWS = 4, openAll = false;
  function money(n) { return n >= 1e6 ? '$' + (n / 1e6).toFixed(2) + 'M' : n > 0 && n < 0.01 ? '<$0.01' : '$' + n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function amount(n) { return n >= 1e6 ? (n / 1e6).toFixed(2).replace(/\.?0+$/, '') + 'M' : n >= 1000 ? Math.floor(n).toLocaleString('en-US') : trim(n); }
  function paintWallet(l) {
    var sum = l.reduce(function (a, t) { return a + (t.usd || 0); }, 0), priced = l.some(function (t) { return t.px; }), more = l.length - ROWS;
    $('[data-cab-total]').textContent = priced ? money(sum) : amount(l[0].n) + ' ETH';   // prices down → at least the ETH
    $('[data-cab-totaln]').textContent = priced ? 'total balance' : '';
    $('[data-cab-hold]').innerHTML = l.map(function (t, i) {
      var tag = t.page ? 'a href="/token?ca=' + esc(t.ca) + '"' : 'div';
      return '<li' + (i >= ROWS && !openAll ? ' hidden' : '') + '><' + tag + ' class="cd-hr" style="--p:' + (sum && t.usd ? Math.max(2, Math.round(t.usd / sum * 100)) : 0) + '%">' + sdLogo(t) + '<b>' + esc(t.sym) + '</b><span class="mono">' + esc(amount(t.n)) + '</span><em class="mono">' + (t.px ? money(t.usd) : '–') + '</em></' + (t.page ? 'a' : 'div') + '></li>';
    }).join('');
    var b = $('[data-cab-holdm]'); b.hidden = more < 1; b.textContent = openAll ? 'show less' : '+ ' + more + ' more'; b.onclick = function () { openAll = !openAll; paintWallet(l); };
  }
  var walMe = null, walBusy = false;
  function loadWallet() {   // again every 20 s and when the person comes back to the tab: a trade shows up by itself
    var me = walMe; if (!me || walBusy) return; walBusy = true;
    holdings(me).then(function (l) { if (walMe !== me) return; paintWallet(l); nextStep(l[0].n, me.tokens.length); })
      .catch(function () { if (walMe === me && $('[data-cab-total]').textContent === '–') $('[data-cab-hold]').innerHTML = '<li class="mono cd-hold-w">could not read Base, trying again…</li>'; })
      .then(function () { walBusy = false; if (walMe && walMe !== me) loadWallet(); });
  }
  setInterval(function () { if (!document.hidden) loadWallet(); }, 20000);
  document.addEventListener('visibilitychange', function () { if (!document.hidden) loadWallet(); });
  var lastMe = null;
  function show(me) {
    if (!me.preview) lastMe = me;
    if ($('[data-cab-handle]').textContent !== '@' + me.username) allSet(false);
    status(true, me.username); view(true);
    $('[data-cab-preview]').hidden = !me.preview;
    $('[data-cab-handle]').textContent = '@' + me.username;
    $('[data-cab-avatar]').src = me.avatar || 'img/x/svag_bot.jpg';
    $('[data-cab-full]').textContent = me.wallet; $('[data-cab-full2]').textContent = me.wallet;
    $('[data-cab-scan]').href = 'https://basescan.org/address/' + me.wallet;
    var copy = function (b, label) { if (navigator.clipboard) navigator.clipboard.writeText(me.wallet); b.textContent = 'copied'; setTimeout(function () { b.textContent = label; }, 1200); };
    $('[data-cab-copy]').onclick = function () { copy(this, 'copy'); };
    $('[data-cab-copy2]').onclick = function () { copy(this, 'copy address'); };
    $('[data-cab-export]').onclick = function () { if (me.exportKey) me.exportKey(); else say('export key opens Privy\'s own secure screen when you sign in with X'); };
    $('[data-cab-signout]').onclick = function () { if (me.signOut) me.signOut(); else { view(false); status(false); } };
    topup(me.wallet, me.preview);
    sendSetup(me);
    if (!walMe || walMe.wallet !== me.wallet) { openAll = false; $('[data-cab-total]').textContent = '–'; $('[data-cab-totaln]').textContent = ''; $('[data-cab-hold]').innerHTML = '<li class="mono cd-hold-w">loading…</li>'; $('[data-cab-holdm]').hidden = true; }
    walMe = me; loadWallet();
    var ZERO = '0x0000000000000000000000000000000000000000';
    var owedOf = function (cur) { return Promise.all(ESCROWS.map(function (e) { return rpc('eth_call', [{ to: e, data: '0x28079e4a' + pad(me.wallet) + pad(cur) }, 'latest']); })).then(function (v) { return v[0] + v[1]; }); };
    var toks = me.tokens.concat(me.shared || []);
    Promise.all([window.svagPairLogos(),
      Promise.all(toks.map(function (t) { return (window.o1Token ? window.o1Token(t.ca) : fetch(O1 + t.ca).then(function (r) { return r.json(); })).then(function (j) { return j && j.data; }).catch(function () { return null; }); }))])
      .then(function (v) {
        var logos = v[0], ds = v[1];
        // fee currencies = the pair asset of each own token (ETH, NVDA, ANTc…); o1 pays creator fees in it
        var curs = { }; curs[ZERO] = { addr: ZERO, sym: 'ETH', dec: 18, usd: 0 };
        ds.forEach(function (d) {
          var q = d && d.launch && d.launch.quote, p = d && d.market_data && d.market_data.quote_price; if (!q) return;
          var a = String(q.address || ZERO).toLowerCase(); curs[a] = curs[a] || { addr: a, sym: q.symbol, dec: q.decimals || 18, usd: 0 };
          if (p && +p.usd) curs[a].usd = +p.usd;
        });
        var list = Object.keys(curs).map(function (k) { return curs[k]; });
        Promise.all(list.map(function (c) { return owedOf(c.addr).catch(function () { return 0n; }); })).then(function (amts) {
          var rows = [], sum = 0, any = false;
          list.forEach(function (c, i) {
            var n = Number(amts[i]) / Math.pow(10, c.dec); if (!(n > 0) && c.addr !== ZERO) return;
            if (n > 0) any = true; sum += n * (c.usd || 0);
            rows.push('<li><span class="cd-cur-s mono">' + (window.svagCoin ? window.svagCoin(c.sym, logos[c.addr]) : '') + esc(c.sym === 'ANT' ? 'ANTc' : c.sym) + '</span><b>' + (n >= 1 ? n.toFixed(4) : n.toFixed(6)).replace(/\.?0+$/, '') + '</b><em class="mono">' + (c.usd ? '≈ ' + usd(n * c.usd) : '') + '</em><button class="cd-cl mono" type="button" data-cur="' + c.addr + '"' + (n > 0 && !me.preview ? '' : ' disabled') + '>claim</button></li>');
          });
          $('[data-cab-owed]').innerHTML = rows.join('');
          $('[data-cab-owedusd]').textContent = usd(sum);
          var claim = $('[data-cab-claim]'); claim.disabled = !any || me.preview;
          claim.onclick = function () { if (me.claim) me.claim(); };
          [].forEach.call(document.querySelectorAll('[data-cab-owed] .cd-cl'), function (x) { x.onclick = function () { if (me.claim) me.claim(x.getAttribute('data-cur'), x); }; });
        });
        var total = 0;
        // 21.12: a token that pays its holders shows what they earned; holders only → that instead of my 0
        var earnCell = function (d, earned) {
          var sp = d && window.svagSplit ? window.svagSplit(d) : null, h = sp && sp.shares.holders > 0, c = !sp || sp.shares.creator > 0;
          if (h && !c) return '<div class="cd-tok-c r"><span class="mono">holders earned</span><b class="lime">' + usd(sp.holdersUsd) + '</b></div>';
          return '<div class="cd-tok-c r"><span class="mono">earned</span><b class="lime">' + usd(earned) + '</b>' + (h ? '<span class="mono cd-tok-h">holders ' + usd(sp.holdersUsd) + '</span>' : '') + '</div>';
        };
        $('[data-cab-tokens]').innerHTML = toks.map(function (t, i) {
          var d = ds[i], m = d && d.market_data || {}, f = (m.fee_revenue || [])[0] || {}, q = m.quote_price ? +m.quote_price.usd : 0;
          var dec = (d && d.launch && d.launch.quote && d.launch.quote.decimals) || 18;
          var theirs = i >= me.tokens.length, part = window.svagShareOf ? window.svagShareOf(t, me.username) : 1, earned = f.creator_raw ? +f.creator_raw / Math.pow(10, dec) * q * part : 0; total += earned;
          var img = t.img || (d && d.token && d.token.image_url) || 'img/svag-logo.png';
          return '<li data-pad="' + padOf(t) + '"><a class="cd-tok" href="/token?ca=' + esc(t.ca) + '"><img src="' + esc(img) + '" alt=""><div class="cd-tok-n"><b>' + esc(t.name) + '</b><span class="mono">$' + esc(t.ticker) + '<em class="cd-pad">' + (window.svagPadLg ? window.svagPadLg(t.pad) + window.svagPad[t.pad === 'clanker' ? 'clanker' : 'o1'].name : '') + '</em>' + (theirs ? '<em class="cd-pad">by @' + esc(t.creator) + ', your share ' + +(part * 100).toFixed(1) + '%</em>' : '') + '</span></div>' +
            '<div class="cd-tok-c"><span class="mono">mcap</span><b>' + usd(m.market_cap && +m.market_cap.usd) + '</b></div>' +
            '<div class="cd-tok-c"><span class="mono">24h vol</span><b>' + usd(m.activity && m.activity['24h'] && +m.activity['24h'].volume_usd) + '</b></div>' +
            earnCell(d, earned) + '<i class="cd-go" aria-hidden="true">›</i></a></li>';
        }).join('') || '<li class="cab-empty mono">no tokens yet. tag @svag_bot on X to launch your first.</li>';
        padFilter(toks);
        $('[data-cab-n]').textContent = me.tokens.length; $('[data-cab-earned]').textContent = usd(total);
      }).catch(function () { say('could not read the chain right now, try again in a minute'); });
  }

  /* ---------- top up window: address + QR code, or send from the person's own wallet (Privy's wallet picker) ---------- */
  var tuWallet = null, tuPreview = false, qrFor = null;
  var modal = $('[data-cab-tu]');
  if (modal) document.body.appendChild(modal);   // out of the terminal box, so it sits above the menu
  function tuSay(t) { var m = $('[data-cab-tumsg]'); if (m) m.textContent = t; }
  function closeTu() { modal.hidden = true; document.removeEventListener('keydown', escTu); }
  function escTu(e) { if (e.key === 'Escape') closeTu(); }
  function topup(wallet, preview) {
    tuWallet = wallet; tuPreview = preview; qrFor = null; $('[data-cab-qr]').innerHTML = '';
    $('[data-cab-topup]').onclick = function () { modal.hidden = false; tuSay(''); drawQr(); document.addEventListener('keydown', escTu); };
    $('[data-cab-tu-close]').onclick = closeTu;
    modal.onclick = function (e) { if (e.target === modal) closeTu(); };
    $('[data-cab-send]').onclick = function () { if (tuPreview) { tuSay('preview: sending is off here'); return; } sendFromWallet(); };
  }
  function drawQr() {
    if (!tuWallet || qrFor === tuWallet) return;
    var go = function () {
      var q = window.qrcode(0, 'M'); q.addData('ethereum:' + tuWallet + '@8453'); q.make();   // EIP-681: address on Base
      $('[data-cab-qr]').innerHTML = q.createSvgTag({ cellSize: 5, margin: 2, scalable: true }); qrFor = tuWallet;
    };
    if (window.qrcode) return go();
    var s = document.createElement('script'); s.src = 'js/vendor/qrcode.js'; s.onload = go; document.head.appendChild(s);
  }
  function wei(str) {   // "0.005" → wei as BigInt, or null
    str = String(str || '').trim().replace(',', '.');
    if (!/^\d*\.?\d+$/.test(str)) return null;
    var p = str.split('.'), frac = (p[1] || '').slice(0, 18).padEnd(18, '0');
    var v = BigInt(p[0] || '0') * 1000000000000000000n + BigInt(frac);
    return v > 0n ? v : null;
  }
  function sendFromWallet() {
    var amt = wei($('[data-cab-amt]').value); if (!amt) { tuSay('type an amount in ETH, e.g. 0.005'); return; }
    if (amt > 1000000000000000000n) { tuSay('more than 1 ETH: send it from your wallet app to the address above.'); return; }
    if (!window.svagAuth || !window.svagAuth.fundFrom) { tuSay('loading, try again in a second'); return; }
    var b = $('[data-cab-send]'), was = b.textContent; b.disabled = true; b.textContent = 'confirm in your wallet…'; tuSay('');
    window.svagAuth.fundFrom(tuWallet, amt).then(function (r) {
      tuSay('sent. your balance updates in a few seconds.');
      var m = $('[data-cab-tumsg]'); if (m && r && r.hash) { var l = document.createElement('a'); l.href = 'https://basescan.org/tx/' + r.hash; l.target = '_blank'; l.rel = 'noopener'; l.textContent = ' view tx ↗'; m.appendChild(l); }
      if (lastMe) setTimeout(function () { show(lastMe); }, 6000);
    }).catch(function (e) {
      tuSay(e && (e.code === 4001 || /reject|denied|cancel|no wallet/i.test(e.message || '')) ? 'cancelled.' : 'could not send: ' + String((e && (e.shortMessage || e.message)) || 'try again').slice(0, 120));
    }).then(function () { b.disabled = false; b.textContent = was; });
  }

  /* ---------- send: from the svagbot wallet to any Base address. The launcher sends it (same code as
     "@svag_bot send …" on X), only for the signed-in person's own wallet, after they confirm the exact amount + address here. ---------- */
  var sd = $('[data-cab-sd]'); if (sd) document.body.appendChild(sd);
  var sdBal = {}, sdMe = null;
  function sdSay(t, bad) { var m = $('[data-cab-sdmsg]'); if (!m) return; m.textContent = t || ''; m.classList.toggle('bad', !!bad); }
  function sdClose() { sd.hidden = true; document.removeEventListener('keydown', sdEsc); }
  function sdEsc(e) { if (e.key === 'Escape') sdClose(); }
  function sdStep(confirm) { $('[data-cab-sd-form]').hidden = confirm; $('[data-cab-sd-confirm]').hidden = !confirm; }
  function sdApi(path, opt) {
    return window.svagAuth.token().then(function (tok) {
      if (!tok) throw new Error('sign in with X again');
      opt = opt || {}; opt.headers = Object.assign({ authorization: 'Bearer ' + tok }, opt.headers || {});
      return fetch((window.svagLauncherApi || '/api/launcher') + path, opt).then(function (r) { if (r.status === 429) throw new Error('slow down a little, try again in a minute'); return r.json(); });
    });
  }
  function sdFill() {
    var sel = $('[data-cab-sd-tok]'); sel.innerHTML = '<option>loading…</option>'; sel.disabled = true; $('[data-cab-sd-bal]').textContent = '';
    $('[data-cab-sd-pickb]').innerHTML = '<span class="cd-pick-v">loading…</span>'; $('[data-cab-sd-list]').hidden = true;
    // balances straight from Base (holdings above), so a token bought here can be sent too. The send itself goes through the launcher.
    var to = new Promise(function (_, no) { setTimeout(function () { no(new Error('Base is slow right now, close and try again')); }, 15000); });
    Promise.race([to, holdings(sdMe)]).then(function (l) {
      sdBal = {};
      l.forEach(function (t) { sdBal[t.ref] = { sym: t.sym, bal: String(t.n), img: t.img, name: t.name, ca: t.ca }; });
      var keys = Object.keys(sdBal);
      sel.innerHTML = keys.map(function (k) { return '<option value="' + esc(k) + '">' + esc(sdBal[k].sym) + ' · ' + esc(trim(sdBal[k].bal)) + '</option>'; }).join('');
      sel.disabled = false; sdList(); sdTok();
      // launched tokens without a saved picture: take it from o1
      keys.forEach(function (k) { var b = sdBal[k]; if (b.img || !b.ca) return; (window.o1Token ? window.o1Token(b.ca) : fetch(O1 + b.ca).then(function (r) { return r.json(); })).then(function (d) { var u = d && d.token && d.token.image_url; if (u) { b.img = u; sdList(); sdTok(); } }).catch(function () {}); });
    }).catch(function (e) { sel.innerHTML = '<option>–</option>'; sdSay(String(e.message || e), true); });
  }
  // 21.12: token picker with real logos (replaces the plain <select>; the hidden select still holds the value)
  function sdLogo(b) { var fb = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><circle cx="20" cy="20" r="20" fill="#0052FF"/><text x="20" y="26" font-family="Arial" font-size="16" font-weight="700" fill="#fff" text-anchor="middle">' + String(b.sym || '?').charAt(0).toUpperCase() + '</text></svg>');
    return '<img src="' + esc(b.img || fb) + '" alt="" data-fb="' + fb + '">'; }
  document.addEventListener('error', function (e) { var i = e.target, f = i && i.getAttribute && i.getAttribute('data-fb'); if (f) { i.removeAttribute('data-fb'); i.src = f; } }, true);   // no picture → a letter (inline onerror is blocked by our CSP)
  function sdRow(k) { var b = sdBal[k]; return sdLogo(b) + '<span class="cd-pick-n"><b>' + esc(b.sym) + '</b><i>' + esc(b.name || '') + '</i></span><span class="cd-pick-bal mono">' + esc(trim(b.bal)) + '</span>'; }
  function sdList() {
    var ul = $('[data-cab-sd-list]'), cur = $('[data-cab-sd-tok]').value;
    ul.innerHTML = Object.keys(sdBal).map(function (k) { return '<li role="option" tabindex="0" data-k="' + esc(k) + '"' + (k === cur ? ' aria-selected="true"' : '') + '>' + sdRow(k) + '</li>'; }).join('');
    Array.prototype.forEach.call(ul.children, function (li) {
      var pick = function () { $('[data-cab-sd-tok]').value = li.getAttribute('data-k'); ul.hidden = true; sdList(); sdTok(); };
      li.onclick = pick; li.onkeydown = function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); } };
    });
  }
  function trim(s) { var n = +s; return n === 0 ? '0' : n >= 1 ? n.toFixed(4).replace(/\.?0+$/, '') : n.toPrecision(4).replace(/\.?0+$/, ''); }
  function sdTok() { var k = $('[data-cab-sd-tok]').value, b = sdBal[k]; if (!b) return; $('[data-cab-sd-sym]').textContent = b.sym;
    $('[data-cab-sd-pickb]').innerHTML = sdRow(k) + '<span class="cd-pick-c" aria-hidden="true"></span>';
    $('[data-cab-sd-bal]').innerHTML = '<span class="cd-bal-k mono">available</span> <b>' + esc(trim(b.bal)) + ' ' + esc(b.sym) + '</b>' + (b.sym === 'ETH' ? ' <span class="cd-bal-n">a little stays for gas</span>' : ''); }
  function sendSetup(me) {
    sdMe = me;
    var open = $('[data-cab-sendopen]'); if (!open) return;
    open.onclick = function () {
      sd.hidden = false; sdStep(false); sdSay(''); $('[data-cab-sd-amt]').value = ''; $('[data-cab-sd-to]').value = ''; sdFill(); document.addEventListener('keydown', sdEsc);
    };
    $('[data-cab-sd-close]').onclick = sdClose; sd.onclick = function (e) { if (e.target === sd) sdClose(); };
    $('[data-cab-sd-tok]').onchange = sdTok;
    $('[data-cab-sd-pickb]').onclick = function (e) { e.stopPropagation(); if (!Object.keys(sdBal).length) return; var ul = $('[data-cab-sd-list]'); ul.hidden = !ul.hidden; };
    document.addEventListener('click', function (e) { var p = $('[data-cab-sd-pick]'); if (p && !p.contains(e.target)) $('[data-cab-sd-list]').hidden = true; });
    $('[data-cab-sd-max]').onclick = function () { $('[data-cab-sd-amt]').value = 'max'; };
    $('[data-cab-sd-back]').onclick = function () { sdStep(false); sdSay(''); };
    $('[data-cab-sd-review]').onclick = function () {
      var k = $('[data-cab-sd-tok]').value, b = sdBal[k], amt = String($('[data-cab-sd-amt]').value || '').trim().replace(',', '.'), to = String($('[data-cab-sd-to]').value || '').trim();
      if (!b) return sdSay('pick a token', true);
      if (!/^(max|all|\d*\.?\d+)$/i.test(amt) || (!/^(max|all)$/i.test(amt) && !(+amt > 0))) return sdSay('type an amount', true);
      if (!/^(max|all)$/i.test(amt) && +amt > +b.bal) return sdSay('more than your balance (' + trim(b.bal) + ' ' + b.sym + ')', true);
      if (!/^0x[0-9a-fA-F]{40}$/.test(to)) return sdSay('paste a full 0x address (42 characters)', true);
      if (to.toLowerCase() === String(me.wallet).toLowerCase()) return sdSay('that is this same wallet', true);
      sdSay(''); $('[data-cab-sd-sum]').textContent = (/^(max|all)$/i.test(amt) ? 'all your ' : amt + ' ') + b.sym; $('[data-cab-sd-dest]').textContent = to;
      sd._req = { token: k, amount: /^(max|all)$/i.test(amt) ? 'all' : amt, to: to, request_id: Date.now().toString(36) + Math.random().toString(36).slice(2, 8) };
      sdStep(true);
    };
    $('[data-cab-sd-go]').onclick = function () {
      var btn = this, q = sd._req; if (!q || btn.disabled) return;
      if (sdMe && sdMe.preview) { sdSay('preview: sending is off here', true); return; }
      btn.disabled = true; var was = btn.innerHTML; btn.innerHTML = '<span class="spin" aria-hidden="true"></span>sending'; sdSay('sending on Base…');
      sdApi('/me/send', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(q) }).then(function (o) {
        if (o && (o.status === 'done' || o.status === 'repeat')) {
          var r = o.result || {}; sdSay('sent ' + (r.sent || '') + '. ');
          if (r.tx) { var a = document.createElement('a'); a.href = r.tx; a.target = '_blank'; a.rel = 'noopener'; a.textContent = 'view tx ↗'; $('[data-cab-sdmsg]').appendChild(a); }
          sd._req = null; $('[data-cab-sd-go]').hidden = true; $('[data-cab-sd-back]').textContent = 'send more';
          if (lastMe) setTimeout(function () { show(lastMe); }, 5000);
          return;
        }
        var why = o && o.status === 'need_setup' ? 'your wallet needs a one-time setup: sign out and sign in with X again, then try once more.' : String((o && o.error) || 'could not send, try again in a minute').slice(0, 160);
        sdSay(why, true);
      }).catch(function (e) { sdSay(String(e.message || e).slice(0, 160), true); })
        .then(function () { btn.disabled = false; btn.innerHTML = was; });
    };
    $('[data-cab-sd-back]').addEventListener('click', function () { $('[data-cab-sd-go]').hidden = false; this.textContent = 'back'; });
  }

  /* ---------- preview (localhost only) ---------- */
  var local = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
  var preview = local && /[?&]me=preview/.test(location.search);
  function launches() { return window.svagLaunches().then(function (l) { return l.filter(function (t) { return !t.demo; }); }); }
  if (preview) {   // &new=1 = a person who has just signed in: empty wallet, no launches
    var fresh = /[?&]new=1/.test(location.search);
    launches().then(function (l) { show({ preview: true, username: 'mksvibe', avatar: 'img/x/mksvibe.jpg', wallet: (location.search.match(/[?&]w=(0x[0-9a-fA-F]{40})/) || [])[1] || (fresh ? '0x1111222233334444555566667777888899990000' : '0x4a85c52c2c6bf75fba201b021526cb162831cadc'), tokens: fresh ? [] : l.filter(function (t) { return t.creator === 'mksvibe'; }), shared: fresh ? [] : l.filter(function (t) { return t.creator !== 'mksvibe' && window.svagShareOf(t, 'mksvibe') > 0; }) }); });
    return;
  }

  /* ---------- sign-in ---------- */
  var signin = $('[data-cab-signin]'), shownFor = null, making = false;
  function label(t) { signin.lastChild.textContent = ' ' + t; }
  // Claim all: the launcher claims the o1 creator fees of the signed-in person's tokens into THEIR launch wallet.
  // The server takes the X account from the Privy token, never from the page.
  function claimAll(cur, btn) {
    var b = btn || $('[data-cab-claim]'), m = $('[data-cab-msg]'); window.svagClaimUI(b, m, true);
    var done = function (t, bad) { window.svagClaimUI(b, m, false, t, bad); };
    window.svagAuth.token().then(function (tok) {
      if (!tok) return { status: 401 };
      return fetch(window.svagLauncherApi + '/me/claim', { method: 'POST', headers: { authorization: 'Bearer ' + tok, 'content-type': 'application/json' }, body: JSON.stringify(cur ? { currency: cur } : {}) });
    }).then(function (r) {
      if (r.status === 404) return { status: 'unavailable' };
      if (r.status === 401) return { status: 'signin' };
      if (r.status === 429) return { status: 'slow' };
      return r.json();
    }).then(function (o) {
      var s = o && o.status;
      if ((s === 'done' || s === 'repeat') && o.result && o.result.incomplete) done('claimed ✓ some fees are still waiting, press claim once more.');
      else if (s === 'done' || s === 'repeat') done('claimed ✓ the fees are in your svagbot wallet.');
      else if (s === 'unavailable') done('claim opens with the launch. you can also claim on o1 or Clanker with your exported key.', 1);
      else if (s === 'signin') done('sign in with X again, then claim.', 1);
      else if (s === 'slow') done('one moment, try again in a minute.', 1);
      else if (s === 'off') done('claims are paused for a moment, try again later.', 1);
      else done('could not claim right now: ' + String((o && o.error) || 'try again in a minute').slice(0, 120), 1);
    }).catch(function () { done('could not claim right now, try again in a minute', 1); })
      .then(function () { if (lastMe) setTimeout(function () { show(lastMe); }, 4000); });
  }
  function onAuth(s) {
    s = s || {};
    if (s.x) {
      if (!s.embedded) { label('setting up your wallet…'); if (!making) { making = true; window.svagAuth.ensureEmbedded().catch(function () { say('could not create your svagbot wallet, try again in a minute'); }).then(function () { making = false; }); } return; }
      var key = s.x.id + ':' + s.embedded; if (shownFor === key) return; shownFor = key;
      launches().then(function (l) {
        var u = String(s.x.username || '').toLowerCase();
        show({ username: s.x.username, avatar: s.x.avatar, wallet: s.embedded, tokens: l.filter(function (t) { return String(t.creator || '').toLowerCase() === u; }),
          shared: l.filter(function (t) { return String(t.creator || '').toLowerCase() !== u && window.svagShareOf(t, u) > 0; }),   // 25.12: tokens of other people that pay me a part of their creator fees
          exportKey: function () { window.svagAuth.exportKey(); }, signOut: function () { window.svagAuth.logout(); }, claim: claimAll });
      });
      return;
    }
    shownFor = null; lastMe = null; walMe = null; view(false); status(false);
    var linked = s.address || s.authed;
    if (!linked) xTaken = false;
    label(xTaken && linked ? 'sign in with X' : linked ? 'link your X' : 'connect X');
    var g = $('[data-cab-gate]'); if (g) { g.textContent = xTaken && linked ? 'this X already has its own svagbot. sign in with X to open it.' : linked ? 'you are signed in with a wallet. link your X to get your svagbot wallet.' : ''; g.hidden = !linked; }
  }
  signin.addEventListener('click', function () {
    var a = window.svagAuth; if (!a) { say('loading, try again in a second'); return; }
    var s = a.state();
    if (xTaken && (s.address || s.authed)) { a.loginX().catch(function () {}); return; }   // that X has its own svagbot → sign in with it
    (s.address || s.authed ? a.linkX() : a.loginX()).catch(function (e) { if (/already|linked/i.test(e && e.message || '')) taken(); });
  });
  // 20.12: this X was used to sign in before, so it already has its own svagbot account (Privy: linked_to_another_user).
  // It can't be linked to the wallet login; one click signs out of the wallet and signs in with that X instead.
  var xTaken = false;
  function taken() {
    xTaken = true; label('sign in with X');
    var g = $('[data-cab-gate]'); if (g) { g.textContent = 'this X already has its own svagbot. sign in with X to open it.'; g.hidden = false; }
  }
  window.addEventListener('svag:link-error', function (e) { if (/linked_to_another_user|already/i.test(e.detail || '')) taken(); });
  window.addEventListener('svag:auth', function (e) { onAuth(e.detail); });
  view(false);
  if (window.svagAuth) onAuth(window.svagAuth.state());
})();

// signed-out picture: dashed lines from each step card to the mascot, measured so they always touch both (20.12)
(function () {
  var box = document.querySelector('.cbm'), svg = document.querySelector('[data-cbm-flow]');
  if (!box || !svg) return;
  function draw() {
    var b = box.getBoundingClientRect(); if (!b.width) return;
    var bot = box.querySelector('.cbm-bot svg').getBoundingClientRect();
    // the robot's body inside its 120×120 box ≈ x 18–102, y 30–100
    var bx = function (f) { return bot.left - b.left + bot.width * f; }, by = function (f) { return bot.top - b.top + bot.height * f; };
    var ends = [[bx(.22), by(.3)], [bx(.78), by(.3)], [bx(.25), by(.82)], [bx(.75), by(.82)]];
    svg.setAttribute('viewBox', '0 0 ' + b.width + ' ' + b.height);
    svg.innerHTML = [].map.call(box.querySelectorAll('.cbm-c'), function (c, i) {
      var r = c.getBoundingClientRect(), e = ends[i], top = i < 2;
      var sx = r.left - b.left + r.width / 2, sy = top ? r.bottom - b.top : r.top - b.top;
      var mx = (sx + e[0]) / 2;
      return '<path d="M' + sx + ' ' + sy + ' C ' + sx + ' ' + (sy + e[1]) / 2 + ', ' + mx + ' ' + e[1] + ', ' + e[0] + ' ' + e[1] + '"/>';
    }).join('');
  }
  window.addEventListener('resize', draw); window.addEventListener('load', draw); setTimeout(draw, 300); draw();
})();
