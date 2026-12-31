// svagbot.com/mcp for people (new look 31.12.2026): pick a client → one thing to copy, prompts to tap, every tool from /api/v1.
// Separate file: the site CSP allows only same-origin scripts. Buttons with .mc-copy[data-copy] copy their text.
(function () {
  'use strict';
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var URL_ = 'https://svagbot.com/mcp';

  /* ---------- copy ---------- */
  document.addEventListener('click', function (e) {
    var b = e.target.closest('.mc-copy');
    if (!b) return;
    var lbl = $('.mc-lbl', b) || b, keep = b.getAttribute('data-label') || lbl.textContent;
    b.setAttribute('data-label', keep);
    var done = function (t) { lbl.textContent = t; b.classList.add('is-copied'); clearTimeout(b._t); b._t = setTimeout(function () { lbl.textContent = keep; b.classList.remove('is-copied'); }, 1500); };
    var fail = function () { var g = document.createRange(), s = getSelection(); g.selectNodeContents($('#copy-text')); s.removeAllRanges(); s.addRange(g); done('Select and copy'); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(b.getAttribute('data-copy')).then(function () { done('Copied'); }, fail); else fail();
  });

  /* ---------- client picker ---------- */
  var CLIENTS = {
    code: { copy: 'claude mcp add --transport http svagbot ' + URL_, how: ['Paste it in your terminal', 'Start Claude Code', 'Ask for $SVAG'] },
    app: { copy: URL_, how: ['Open Settings → Connectors', 'Add custom connector', 'Paste the URL and save'] },
    cursor: { copy: '{ "mcpServers": { "svagbot": { "url": "' + URL_ + '" } } }', how: ['Open .cursor/mcp.json', 'Paste and save', 'Ask in chat'] },
    any: { copy: URL_, how: ['Add a remote MCP server', 'Transport: streamable HTTP', 'Paste the URL'] }
  };
  var clients = $$('.mc-client');
  function pick(btn, focus) {
    var c = CLIENTS[btn.getAttribute('data-client')];
    clients.forEach(function (x) { var on = x === btn; x.setAttribute('aria-checked', on ? 'true' : 'false'); x.tabIndex = on ? 0 : -1; });
    $('#copy-text').textContent = c.copy; $('#copy-btn').setAttribute('data-copy', c.copy);
    $('#how').innerHTML = c.how.map(function (h, i) { return '<li><i>' + (i + 1) + '</i>' + esc(h) + '</li>'; }).join('');
    if (focus) btn.focus();
  }
  clients.forEach(function (b, i) {
    b.addEventListener('click', function () { pick(b); });
    b.addEventListener('keydown', function (e) {
      var d = (e.key === 'ArrowRight' || e.key === 'ArrowDown') ? 1 : (e.key === 'ArrowLeft' || e.key === 'ArrowUp') ? -1 : 0;
      if (d) { e.preventDefault(); pick(clients[(i + d + clients.length) % clients.length], true); }
    });
  });

  /* ---------- tools: the page has a short list, /api/v1 gives the full one ---------- */
  var TABS = [['all', 'All'], ['svag', '$SVAG'], ['earn', 'Stocks and rewards'], ['launch', 'Launched tokens'], ['about', 'About']];
  var KIND = { svag_token_stats: 'svag', svag_supply: 'svag', svag_supply_number: 'svag', svag_quote: 'svag', svag_build_swap: 'svag', svag_burns: 'svag', svag_verify_contract: 'svag',
    svag_earned_stocks: 'earn', svag_earn_stocks_info: 'earn', svag_stocks_leaderboard: 'earn', svag_wallet: 'earn', svag_holder_rewards: 'earn', svag_holder_rewards_day: 'earn', svag_claude_winners: 'earn' };
  var kind = function (n) { return KIND[n] || (/^launchpad_/.test(n) ? 'launch' : 'about'); };
  var first = function (s) { s = String(s || '').replace(/`from`/g, 'your wallet').replace(/`/g, ''); var m = /^[\s\S]{24,}?[.?!](?=\s|$)/.exec(s); return m ? m[0] : s; };
  var tools = null, tab = 'all', open = false, MAX = 9, box = $('#tools-list'), tabs = $('#tools-tabs'), more = $('#tools-all');
  function draw() {
    var list = tools.filter(function (t) { return tab === 'all' || kind(t.name) === tab; }), cut = tab === 'all' && !open && list.length > MAX + 3;
    more.hidden = !cut; more.textContent = 'Show all ' + list.length;
    box.innerHTML = (cut ? list.slice(0, MAX) : list).map(function (t) {
      return '<li class="mc-tool k-' + kind(t.name) + '"><h3>' + esc(t.title || t.name) + '</h3><p>' + esc(first(t.summary)) + '</p><div><code>' + esc(t.name) + '</code>' + (t.usOnlyBlocked ? '<span>not in the U.S.</span>' : '') + '</div></li>';
    }).join('');
    $$('button', tabs).forEach(function (b) { b.setAttribute('aria-pressed', b.getAttribute('data-k') === tab ? 'true' : 'false'); });
  }
  tabs.addEventListener('click', function (e) { var b = e.target.closest('button'); if (b && tools) { tab = b.getAttribute('data-k'); draw(); } });
  more.addEventListener('click', function () { open = true; draw(); });
  fetch('/api/v1', { headers: { accept: 'application/json' } }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }).then(function (j) {
    if (!j || !j.endpoints || !j.endpoints.length) return;
    tools = j.endpoints; $('#tool-n').textContent = tools.length + ' tools';
    tabs.innerHTML = TABS.map(function (t) { var n = tools.filter(function (x) { return t[0] === 'all' || kind(x.name) === t[0]; }).length; return n ? '<button type="button" data-k="' + t[0] + '">' + t[1] + ' <span>' + n + '</span></button>' : ''; }).join('');
    tabs.hidden = false; draw();
  }).catch(function () { /* the short list stays */ });

  /* ---------- 3D ---------- */
  var sec = $('#mcp'), says = $$('#mc-says span');
  import('/js/mcp-scene.js').then(function (m) { return m.startScene(sec, $('#mc-stage'), function (n) { says.forEach(function (s, i) { s.classList.toggle('on', i === n); }); }); })
    .then(function (s) { window.__mc = s; sec.classList.add('is-3d'); }).catch(function () { $('#mc-stage').classList.add('is-flat'); });
})();
