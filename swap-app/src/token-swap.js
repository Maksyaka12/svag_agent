// Swap card on a launchpad token page (svagbot.com/token.html, 19.12.2026): buy / sell any token launched through
// @svag_bot against ETH. Same safety path as the $SVAG swap zone: KyberSwap + LI.FI best route, S1-verified calldata,
// eth_simulateV1 from the user's wallet before the prompt, exact approvals, site Builder Code on every tx (wallet.js).
// Which token = the page's token, checked here against o1: it must be an o1 launch whose integrator (our cut) is the
// agent wallet, i.e. launched by @svag_bot. Lives in /js/swap/ so the U.S. geoblock (middleware) covers it too.
import { formatUnits, parseUnits, getAddress } from 'viem';
import { quoteAll, buildTx, autoSlippageBps } from './routes.js';
import { realImpact } from './impact.js';

const NATIVE = '0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE';
const AGENT = '0x53c689f7c1cf61b1cc2bf7124b997c0f7d3c1d73';
const SVAG = '0xb200000000000000000000c6BFaaf26aAd50f901';
const ETH = { sym: 'ETH', addr: NATIVE, dec: 18, native: true, logo: 'img/tok/eth.svg' };
const USDC = { sym: 'USDC', addr: '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913', dec: 6, logo: 'img/tok/usdc.svg' };
const LOGOS = { '0xb20000000000000000000016e38fd364d271ba28': 'img/antc.webp' };

const $ = (s, r = document) => r.querySelector(s);
const eq = (a, b) => !!a && !!b && a.toLowerCase() === b.toLowerCase();

/** is this an o1 launch made through @svag_bot? → { sym, addr, dec } or null */
export async function launchpadToken(ca) {
  // shared helper (js/launches-src.js): public o1 API, our keyed proxy on 429 (20.12)
  let j = null;
  if (window.o1Token) j = await window.o1Token(ca);
  else { const r = await fetch('https://api.launch.o1.exchange/v1/tokens/8453/' + ca, { signal: AbortSignal.timeout(8000) }); j = r.ok ? await r.json() : null; }
  const d = j && j.data;
  // a launchpad token (our integrator cut) or $SVAG itself (launched by Claude from the agent wallet, no tax)
  const ours = eq(d?.launch?.tax?.integrator_fee_recipient, AGENT) || (eq(ca, SVAG) && eq(d?.launch?.creator_address, AGENT));
  if (!d || !ours || !eq(d.token?.address, ca)) return null;
  const q = d.launch?.quote || {}, qa = String(q.address || '').toLowerCase();
  const logos = LOGOS[qa] || !window.svagPairLogos ? LOGOS : await window.svagPairLogos();
  const quote = !qa || /^0x0+$/.test(qa) || eq(qa, NATIVE) ? ETH : eq(qa, USDC.addr) ? USDC
    : { sym: q.symbol === 'ANT' ? 'ANTc' : (q.symbol || 'TOKEN'), addr: getAddress(qa), dec: q.decimals || 18, logo: logos[qa] || '' };
  const bases = [quote].concat([ETH, USDC].filter((b) => !eq(b.addr, quote.addr)));   // paired asset first = default
  const cfg = d.launch?.tax?.configuration || {}, taxed = !!(d.launch?.tax && +cfg.buy_tax_rate);
  return { sym: d.token.symbol, addr: getAddress(d.token.address), dec: d.token.decimals || 18, bases,
    fee: taxed ? { buy: +cfg.buy_tax_rate / 1e6, sell: +cfg.sell_tax_rate / 1e6, kind: 'tax' } : { buy: 1, sell: 1, kind: 'pool fee' } };
}

export function mount(card, tok) {
  const el = { tabs: card.querySelectorAll('.tks-tabs button'), inp: $('[data-tks-in]', card), out: $('[data-tks-out]', card), usd: $('[data-tks-usd]', card),
    bal: $('[data-tks-bal]', card), quick: $('[data-tks-quick]', card), go: $('[data-tks-go]', card), inTok: $('[data-tks-intok]', card), outTok: $('[data-tks-outtok]', card),
    msg: $('[data-tks-msg]', card), slipAuto: $('[data-slip-auto]', card), slipIn: $('[data-slip-in]', card), detT: $('[data-det-toggle]', card), det: $('[data-det]', card) };
  if (!tok.logo) { const im = document.querySelector('[data-t-img]'); if (im && im.src) tok.logo = im.src; }
  const st = { buy: true, acct: null, bal: null, w: null, busy: false, quote: null, seq: 0, impact: 0, base: tok.bases[0], slip: null };   // slip: null = auto, else bps
  const tin = () => (st.buy ? st.base : tok), tout = () => (st.buy ? tok : st.base);
  // the paired-asset side of the box is a picker: paired asset (default) · ETH · USDC
  const menu = document.createElement('div'); menu.className = 'tks-menu'; menu.hidden = true; card.appendChild(menu);
  const chip = (t) => (t.logo ? `<img src="${t.logo}" alt="">` : '') + `<span>${t.sym}</span>`;
  function pickOpen(anchor) {
    menu.innerHTML = tok.bases.map((b, i) => `<button type="button" data-i="${i}" class="${b === st.base ? 'on' : ''}">${chip(b)}${i === 0 ? '<em class="mono">paired</em>' : ''}</button>`).join('');
    const r = anchor.getBoundingClientRect(), c = card.getBoundingClientRect();
    menu.style.top = (r.bottom - c.top + 6) + 'px'; menu.style.right = (c.right - r.right) + 'px'; menu.hidden = false;
  }
  menu.addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; st.base = tok.bases[+b.dataset.i]; menu.hidden = true; el.inp.value = ''; el.out.textContent = '0.0'; el.usd.textContent = ''; quick(); refresh(); });
  document.addEventListener('click', (e) => { if (!menu.hidden && !menu.contains(e.target) && !e.target.closest('[data-tks-intok],[data-tks-outtok]')) menu.hidden = true; });
  [el.inTok, el.outTok].forEach((x) => x.addEventListener('click', () => { if (x.classList.contains('pick')) menu.hidden ? pickOpen(x) : (menu.hidden = true); }));
  const say = (t, kind = '') => { el.msg.textContent = t; el.msg.className = 'tks-msg mono ' + kind; };
  const fmt = (v, dec, max = 6) => { const n = Number(formatUnits(v, dec)); return n >= 1000 ? Math.round(n).toLocaleString('en-US') : String(+n.toFixed(max)); };
  const parseIn = () => { const v = el.inp.value.trim().replace(',', '.'); if (!/^\d*\.?\d+$/.test(v)) return 0n; try { return parseUnits(v, tin().dec); } catch (e) { return 0n; } };

  // max slippage: auto (by price impact, 2.5–5%) or the user's own %, like o1. Custom is used as is (no retry bump).
  const slipBps = () => st.slip != null ? st.slip : autoSlippageBps(st.impact);
  function slipUi() {
    if (!el.slipAuto) return;
    el.slipAuto.classList.toggle('on', st.slip == null);
    if (st.slip == null) { el.slipIn.value = ''; el.slipIn.placeholder = String(+(slipBps() / 100).toFixed(2)); }
  }
  if (el.slipAuto) {
    el.slipAuto.addEventListener('click', () => { st.slip = null; slipUi(); details(); });
    el.slipIn.addEventListener('input', () => {
      const v = parseFloat(el.slipIn.value.replace(',', '.'));
      st.slip = isFinite(v) && v > 0 ? Math.round(Math.min(50, Math.max(0.1, v)) * 100) : null; slipUi(); details();
    });
    el.slipIn.addEventListener('blur', () => { if (st.slip != null) el.slipIn.value = String(st.slip / 100); });
    el.detT.addEventListener('click', () => { el.det.hidden = !el.det.hidden; el.detT.classList.toggle('open', !el.det.hidden); });
  }
  function details() {
    if (!el.det) return;
    const q = st.quote, amt = parseIn(), row = (k, v) => `<div><dt>${k}</dt><dd>${v}</dd></div>`;
    const fee = st.buy ? tok.fee.buy : tok.fee.sell;
    const rows = [];
    if (q && amt) {
      const a = Number(formatUnits(amt, tin().dec)), b = Number(formatUnits(q.out, tout().dec));
      if (a > 0 && b > 0) rows.push(row('rate', '1 ' + tin().sym + ' = ' + (b / a >= 1000 ? Math.round(b / a).toLocaleString('en-US') : +(b / a).toPrecision(4)) + ' ' + tout().sym));
      rows.push(row('minimum received', fmt(q.out * BigInt(10000 - slipBps()) / 10000n, tout().dec, 6) + ' ' + tout().sym));
    }
    rows.push(row('max slippage', +(slipBps() / 100).toFixed(2) + '%' + (st.slip == null ? ' · auto' : '')));
    rows.push(row('trade fee', +fee.toFixed(2) + '% ' + tok.fee.kind));
    if (q) {
      rows.push(row('price impact', st.impact ? (st.impact * 100 < 0.01 ? '< 0.01%' : +(st.impact * 100).toFixed(2) + '%') : '–'));
      rows.push(row('network fee', q.gasUsd ? (q.gasUsd < 0.01 ? '< $0.01' : '≈ $' + q.gasUsd.toFixed(2)) : '–'));
      rows.push(row('route', q.src));
    }
    el.det.innerHTML = rows.join('');
  }
  function render() {
    slipUi(); details();
    el.inTok.innerHTML = chip(tin()) + (st.buy && tok.bases.length > 1 ? '<i>▾</i>' : ''); el.outTok.innerHTML = chip(tout()) + (!st.buy && tok.bases.length > 1 ? '<i>▾</i>' : '');
    el.inTok.classList.toggle('pick', st.buy); el.outTok.classList.toggle('pick', !st.buy);
    el.bal.textContent = st.acct && st.bal != null ? 'balance ' + fmt(st.bal, tin().dec, 5) + ' ' + tin().sym : '';
    const amt = parseIn();
    el.go.disabled = !!st.busy;
    el.go.textContent = st.busy || (!st.acct ? 'connect wallet' : !amt ? 'enter an amount' : st.bal != null && amt > st.bal ? 'not enough ' + tin().sym : (st.buy ? 'buy ' : 'sell ') + tok.sym);
  }
  function quick() {
    const fixed = st.buy && st.base === ETH ? ['0.001', '0.005', '0.01', '0.05'] : st.buy && st.base === USDC ? ['5', '10', '25', '100'] : null;
    el.quick.innerHTML = (fixed || ['25%', '50%', '75%', '100%']).map((v) => `<button type="button" data-v="${v}">${v}${fixed ? ' ' + st.base.sym : ''}</button>`).join('');
  }
  async function refresh() {
    if (!st.acct || !st.w) return render();
    try { st.bal = await st.w.balanceOf(tin().native ? 'native' : tin().addr, st.acct); } catch (e) { st.bal = null; }
    render();
  }
  const fixImpact = async (q, amt) => {   // only when the box trades the paired asset (its USD price is known)
    if (!(q.impact > 0.5) || st.base !== tok.bases[0] || !window.o1Token) return;
    const m = (await window.o1Token(tok.addr).catch(() => null))?.data?.market_data;
    q.impact = realImpact(q.impact, { tok: +m?.price?.usd, quote: +m?.quote_price?.usd }, st.buy, Number(formatUnits(amt, tin().dec)), Number(formatUnits(q.out, tout().dec)));
  };
  async function getQuote() {
    const amt = parseIn(), seq = ++st.seq; st.quote = null;
    if (!amt) { el.out.textContent = '0.0'; el.usd.textContent = ''; return render(); }
    el.out.textContent = '…'; render();
    try {
      const qs = await quoteAll(tin(), tout(), amt, 300, st.acct || undefined);
      if (seq !== st.seq) return;
      await fixImpact(qs[0], amt); if (seq !== st.seq) return;
      st.quote = qs[0]; st.impact = qs[0].impact || 0;
      el.out.textContent = fmt(qs[0].out, tout().dec, 6);
      el.usd.textContent = qs[0].outUsd ? '≈ $' + qs[0].outUsd.toFixed(2) : '';
    } catch (e) { if (seq === st.seq) { el.out.textContent = '–'; el.usd.textContent = e.message === 'no route' ? 'no route right now' : ''; } }
    render();
  }

  let loading = null;
  const loadWallet = () => loading ||= (async () => {
    const w = await import('./wallet.js');
    w.onChange((s) => { st.acct = s.address; refresh(); });
    st.w = w;
    w.restore().then((s) => { if (s.address) { st.acct = s.address; refresh(); } });
    return w;
  })();
  async function connect() {
    try {
      say('opening login…');
      const w = await loadWallet(); const r = await w.openLogin(); say('');
      if (r.mode === 'fallback') await direct(w);
    } catch (e) { say(/exited|closed|cancel/i.test(e.message || '') ? '' : (e.shortMessage || e.message || 'login failed'), 'bad'); }
  }
  const dm = { modal: $('#sw-modal'), list: $('#sw-modal-list') };
  async function direct(w) {
    if (!dm.modal) return;
    const ws = await w.fallbackWallets(); dm.list.replaceChildren();
    for (const x of ws) {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'sw-wallet';
      const t = document.createElement('span'); t.className = 'sw-wallet-t';
      if (x.icon) { const i = document.createElement('img'); i.src = x.icon; i.alt = ''; i.width = 24; i.height = 24; t.appendChild(i); }
      t.appendChild(document.createTextNode(x.name)); b.append(t);
      b.onclick = async () => { try { const s = await w.connectFallback(x.id); st.acct = s.address; dm.modal.hidden = true; refresh(); } catch (e) { say('connection cancelled', 'bad'); } };
      dm.list.appendChild(b);
    }
    dm.modal.hidden = false;
  }
  $('#sw-modal-close')?.addEventListener('click', () => { dm.modal.hidden = true; });

  async function go() {
    if (!st.acct) return connect();
    const amt = parseIn(); if (!amt || st.busy) return;
    say('');   // the last swap's result must not stay next to a new one
    const w = await loadWallet();
    const a = tin(), b = tout();
    if (!(eq(a.addr, tok.addr) || eq(b.addr, tok.addr))) return say('wrong token — aborted', 'bad');
    let reason = '', approved = false;
    try {
      for (let attempt = 0; attempt < 3; attempt++) {
        st.busy = attempt ? 'retrying…' : 'finding the best route…'; render();
        const quotes = await quoteAll(a, b, amt, 300, st.acct);
        await fixImpact(quotes[0], amt);
        const bps = st.slip != null ? st.slip : Math.min(800, autoSlippageBps(quotes[0].impact) + (attempt ? 100 : 0));   // auto: new tokens move fast, 2.5–8%; custom: the user's own %
        st.busy = 'checking the swap…'; render();
        const tries = await Promise.allSettled(quotes.map(async (q) => {
          const tx = await buildTx(q, a, b, amt, bps, st.acct);
          const sim = await w.simulateSwap({ account: st.acct, to: tx.to, data: tx.data, value: tx.value, token: a.native ? null : a.addr, amount: amt });
          return { ...tx, sim };
        }));
        const ok = tries.filter((t) => t.status === 'fulfilled' && t.value.sim.ok).map((t) => t.value).sort((x, y) => (y.out > x.out ? 1 : y.out < x.out ? -1 : 0));
        if (!ok.length) {
          const unsafe = tries.find((t) => t.status === 'rejected' && /safety check failed/.test(t.reason?.message || ''));
          if (unsafe) throw unsafe.reason;
          const f = tries.find((t) => t.status === 'fulfilled'); reason = f ? f.value.sim.reason : (tries[0].reason?.message || 'no route');
          await new Promise((r) => setTimeout(r, 1200)); continue;
        }
        const best = ok[0];
        if (best.sim.needsApproval) {
          if (approved) { await new Promise((r) => setTimeout(r, 1500)); continue; }
          st.busy = 'approve ' + a.sym + ' in wallet…'; render();
          await w.approveExact(a.addr, best.to, amt); approved = true; attempt--; continue;
        }
        st.busy = 'confirm in wallet…'; render();
        const hash = await w.sendSwap(best.to, best.data, best.value, best.sim.gas);
        st.busy = false; el.inp.value = ''; el.out.textContent = '0.0'; el.usd.textContent = '';
        el.msg.innerHTML = `<span>✓ swap complete</span><a href="https://basescan.org/tx/${hash}" target="_blank" rel="noopener noreferrer">view on BaseScan ↗</a>`; el.msg.className = 'tks-msg mono ok done';
        refresh(); return;
      }
      st.busy = false; say(`this swap would fail right now${reason ? ' (' + String(reason).slice(0, 80) + ')' : ''}. nothing was sent, try again in a moment.`, 'bad');
    } catch (e) {
      st.busy = false; say(/reject|denied|cancel/i.test(e.shortMessage || e.message || '') ? 'cancelled in wallet' : (e.shortMessage || e.message || 'swap failed'), 'bad');
    }
    render();
  }

  el.tabs.forEach((b) => b.addEventListener('click', () => {
    st.buy = b.getAttribute('data-side') === 'buy'; el.tabs.forEach((x) => x.classList.toggle('on', x === b));
    el.inp.value = ''; el.out.textContent = '0.0'; el.usd.textContent = ''; quick(); refresh();
  }));
  el.quick.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return; const v = b.getAttribute('data-v');
    if (!/%$/.test(v)) el.inp.value = v;
    else if (st.bal != null) { const p = BigInt(parseInt(v, 10)); el.inp.value = formatUnits(st.bal * p / 100n, tin().dec); }
    else return connect();
    getQuote();
  });
  let tmr = null;
  el.inp.addEventListener('input', () => { clearTimeout(tmr); tmr = setTimeout(getQuote, 350); say(''); render(); });
  el.go.addEventListener('click', go);
  window.svagWallet = {
    address: () => st.acct,
    connect,
    onChange: (fn) => loadWallet().then((w) => w.onChange((s) => fn(s.address))),
    send: async (to, data) => (await loadWallet()).sendCall(to, data),   // waits for the receipt, site Builder Code appended
  };
  window.dispatchEvent(new Event('svag:wallet'));
  quick(); render();
  (window.requestIdleCallback || ((f) => setTimeout(f, 1500)))(() => loadWallet().catch(() => {}), { timeout: 4000 });
  
}

// boot: launchpad.js fires "tk:ready" with the page's token once its data is in
async function boot(ca) {
  const card = $('[data-tswap]'); if (!card || card.dataset.live) return;
  const tok = await launchpadToken(ca).catch(() => null);
  // 21.12: o1 busy (429) is not 'not live': try again a few times before saying so
  if (!tok) { const m = $('[data-tks-msg]', card); const n = +(card.dataset.tries || 0); if (n < 3) { card.dataset.tries = n + 1; if (m) m.textContent = 'loading the pool…'; setTimeout(() => boot(ca), 4000 * (n + 1)); return; } if (m) m.textContent = 'swap opens once this token is live on o1'; return; }
  card.dataset.live = '1'; mount(card, tok);
}
if (window.__tk) boot(window.__tk); else window.addEventListener('tk:ready', (e) => boot(e.detail));
