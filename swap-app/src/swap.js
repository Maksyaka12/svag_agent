// $SVAG swap zone — quotes + UI (light). Wallet code is loaded on demand from ./wallet.js.
// Quotes/calldata: KyberSwap + LI.FI (keyless), best route wins (routes.js). Routers + tokens are pinned and every
// build is S1-verified, then simulated from the user's wallet (eth_simulateV1) right before the wallet prompt —
// a swap that would revert is never offered for signing.
import { formatUnits, parseUnits, getAddress } from 'viem';

import { quoteAll, buildTx, autoSlippageBps, KYBER_ROUTER } from './routes.js';
import { watchPrize, checkWalletPrize } from './prize.js';   // site prize popup (12.12) — never affects the swap

const KYBER = 'https://aggregator-api.kyberswap.com/base/api/v1';
const CLIENT_ID = 'svagbot';
const NATIVE = '0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE';
export const SVAG = '0xb200000000000000000000c6BFaaf26aAd50f901';     // OFFICIAL CONTRACT — never taken from an API
const TOKENS = {
  ETH: { sym: 'ETH', addr: NATIVE, dec: 18, native: true },
  USDC: { sym: 'USDC', addr: '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913', dec: 6 },
  ANTc: { sym: 'ANTc', addr: '0xb20000000000000000000016e38FD364d271Ba28', dec: 8 },
  SVAG: { sym: 'SVAG', addr: SVAG, dec: 18 },
};
const LOGO = { ETH: '/img/tok/eth.svg', USDC: '/img/tok/usdc.svg', ANTc: '/img/antc.webp', SVAG: '/img/tok/svag.webp' };
const ETH_GAS_BUFFER = parseUnits('0.0003', 18);
const $ = (s, r = document) => r.querySelector(s);
const eq = (a, b) => a && b && a.toLowerCase() === b.toLowerCase();

const root = $('#swap-card');
const el = {
  side: $('#sw-other', root), amtIn: $('#sw-in', root), out: $('#sw-out', root), flip: $('#sw-flip', root),
  inUsd: $('#sw-in-usd', root), outUsd: $('#sw-out-usd', root),
  inTok: $('#sw-in-tok', root), outTok: $('#sw-out-tok', root), balIn: $('#sw-bal', root), max: $('#sw-max', root),
  rate: $('#sw-rate', root), min: $('#sw-min', root), impact: $('#sw-impact', root), gas: $('#sw-gas', root), route: $('#sw-route', root),
  btn: $('#sw-btn', root), msg: $('#sw-msg', root), who: $('#sw-who', root), slip: root.querySelectorAll('[data-slip]'),
  slipCustom: $('#sw-slip-custom', root), ack: $('#sw-ack', root), impactAck: $('#sw-impact-ack', root), impactRow: $('#sw-impact-row', root),
  picker: $('#sw-picker', root), pick: $('#sw-pick', root), menu: $('#sw-menu', root),
};
const st = { other: 'ETH', buy: true, slipMode: 'auto', slippageBps: 100, route: null, quoteFor: '', busy: false, wallet: null, acct: null, bal: null, impact: 0 };
const slip = () => (st.slipMode === 'auto' ? autoSlippageBps(st.impact) : st.slippageBps);
const tIn = () => TOKENS[st.buy ? st.other : 'SVAG'];
const tOut = () => TOKENS[st.buy ? 'SVAG' : st.other];

function fmt(v, dec, max = 6) {
  const n = Number(formatUnits(v, dec));
  if (n === 0) return '0';
  if (n >= 1e6) return n.toLocaleString('en-US', { maximumFractionDigits: 0 });
  if (n >= 1) return n.toLocaleString('en-US', { maximumFractionDigits: Math.min(max, 4) });
  return n.toPrecision(4);
}
const usd = (x) => '$' + (Number(x) || 0).toLocaleString('en-US', { maximumFractionDigits: Number(x) < 1 ? 4 : 2 });
const say = (t, kind = '') => { el.msg.textContent = t || ''; el.msg.className = 'sw-msg ' + kind; };

function parseIn() {
  const v = (el.amtIn.value || '').trim().replace(',', '.');
  if (!/^\d*\.?\d*$/.test(v) || !v || Number(v) === 0) return null;
  try { return parseUnits(v, tIn().dec); } catch (e) { return null; }
}

/* ---------- quotes ---------- */
let qTimer = null, qSeq = 0;
function scheduleQuote() { clearTimeout(qTimer); qTimer = setTimeout(quote, 450); }
async function quote() {
  const amt = parseIn(); const seq = ++qSeq;
  st.route = null; render();
  if (!amt) { el.out.value = ''; clearDetails(); return; }
  el.out.value = '…'; setUsd(null, null); root.classList.add('quoting');
  try {
    const qs = await quoteAll(tIn(), tOut(), amt, slip(), st.acct);
    if (seq !== qSeq) return;
    const r = qs[0];
    st.route = r; st.quoteFor = `${tIn().sym}>${tOut().sym}:${amt}`; st.quotedAt = Date.now();
    st.impact = r.impact;
    const out = r.out, minOut = out * BigInt(10000 - slip()) / 10000n;
    el.out.value = fmt(out, tOut().dec);
    const rate = Number(formatUnits(out, tOut().dec)) / Number(formatUnits(amt, tIn().dec));
    el.rate.textContent = `1 ${tIn().sym} ≈ ${rate >= 1 ? rate.toLocaleString('en-US', { maximumFractionDigits: 2 }) : rate.toPrecision(4)} ${tOut().sym}`;
    el.min.textContent = `${fmt(minOut, tOut().dec)} ${tOut().sym}`;
    el.impact.textContent = (st.impact * 100).toFixed(2) + '%';
    el.impactRow.className = 'sw-row ' + (st.impact > 0.10 ? 'bad' : st.impact > 0.05 ? 'warn' : '');
    el.gas.textContent = r.gasUsd ? usd(r.gasUsd) : '—';
    setUsd(r.inUsd, r.outUsd);
    el.route.textContent = r.src + (r.path.length ? ' · ' + r.path.map((p) => p === 'uniswap-v4-o1' ? 'o1 pool' : p).join(' → ') : ' · best of 2 aggregators');
    say('');
  } catch (e) {
    if (seq !== qSeq) return;
    el.out.value = ''; clearDetails(); say(e.message === 'quote failed safety checks' ? 'quote rejected by safety checks — try again' : 'no route for this amount right now', 'bad');
  } finally { if (seq === qSeq) root.classList.remove('quoting'); render(); }
}
function clearDetails() { for (const k of ['rate', 'min', 'impact', 'gas', 'route']) el[k].textContent = '—'; el.impactRow.className = 'sw-row'; setUsd(null, null); }
// ≈ $ value under each amount (SVAG side from our pool price, other side from the aggregator's quote)
function setUsd(a, b) {
  const put = (node, v) => { if (node) node.textContent = Number(v) > 0 ? '≈ ' + usd(v) : ''; };
  put(el.inUsd, a); put(el.outUsd, b);
}

/* ---------- state → UI ---------- */
function tokLabel(node, sym) {           // logo + symbol, built with DOM (no innerHTML)
  const img = document.createElement('img'); img.src = LOGO[sym]; img.alt = ''; img.width = 22; img.height = 22;
  const t = document.createElement('span'); t.textContent = sym;
  node.replaceChildren(img, t);
}
function render() {
  tokLabel(el.inTok, tIn().sym); tokLabel(el.outTok, tOut().sym);
  const host = (st.buy ? el.inTok : el.outTok).parentNode;       // the token picker sits on the non-SVAG side
  if (el.picker.parentNode !== host) host.appendChild(el.picker);
  el.side.value = st.other;
  tokLabel(el.pick, st.other);
  el.menu.querySelectorAll('[data-tok]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.tok === st.other)));
  el.slip.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.slip === 'auto' ? st.slipMode === 'auto' : st.slipMode !== 'auto' && Number(b.dataset.slip) === st.slippageBps)));
  const autoBtn = root.querySelector('[data-slip="auto"]'); if (autoBtn) autoBtn.textContent = st.slipMode === 'auto' ? `auto ${(slip() / 100).toFixed(1)}%` : 'auto';
  el.impactAck.hidden = !(st.route && st.impact > 0.10);
  const amt = parseIn();
  let label = 'enter an amount', disabled = true;
  if (st.busy) label = st.busy;
  else if (!st.acct) { label = 'connect wallet'; disabled = false; }
  else if (!amt) label = 'enter an amount';
  else if (st.bal !== null && amt > st.bal) label = `not enough ${tIn().sym}`;
  else if (!st.route) label = root.classList.contains('quoting') ? 'getting quote…' : 'no quote';
  else if (!el.ack.checked) label = 'confirm eligibility above';
  else if (st.impact > 0.10 && !$('input', el.impactAck).checked) label = 'confirm high price impact';
  else { label = st.needsApproval ? `approve ${tIn().sym} (exact amount)` : (st.buy ? 'buy $SVAG' : `sell $SVAG for ${tOut().sym}`); disabled = false; }
  el.btn.textContent = label; el.btn.disabled = disabled;
  el.who.textContent = st.acct ? st.acct.slice(0, 6) + '…' + st.acct.slice(-4) : '';
  el.who.hidden = !st.acct;
  el.balIn.textContent = st.bal !== null ? `balance ${fmt(st.bal, tIn().dec)} ${tIn().sym}` : '';
  el.max.hidden = st.bal === null;
}

let prizeChecked = null;
async function refreshWalletData() {
  if (st.acct && st.acct !== prizeChecked) { prizeChecked = st.acct; checkWalletPrize(st.acct).catch(() => {}); }
  if (!st.acct || !st.wallet) { st.bal = null; st.needsApproval = false; render(); return; }
  try {
    st.bal = await st.wallet.balanceOf(tIn().native ? 'native' : tIn().addr, st.acct);
    const amt = parseIn();
    st.needsApproval = !tIn().native && amt ? (await st.wallet.allowance(tIn().addr, st.acct, (st.route && st.route.router) || KYBER_ROUTER)) < amt : false;
  } catch (e) { st.bal = null; }
  render();
}

/* ---------- wallet ---------- */
let walletLoading = null;
function loadWallet() {
  if (st.wallet) return Promise.resolve(st.wallet);
  return walletLoading ||= (async () => {
    const w = await import('./wallet.js');
    w.onChange((s) => { st.acct = s.address; refreshWalletData(); });
    st.wallet = w;
    w.restore().then((s) => { if (s.address) { st.acct = s.address; refreshWalletData(); } });   // Privy session restore, timeboxed in wallet.js
    return w;
  })();
}
async function openConnect() {
  try {
    say('opening login…');
    const w = await loadWallet();
    const r = await w.openLogin();               // Privy modal, or { mode: 'fallback' } after ≤ 6 s (reason logged to console)
    say('');
    if (r.mode === 'fallback') await openDirect(w);
  } catch (e) { say(/exited|closed|cancel/i.test(e.message || '') ? '' : (e.shortMessage || e.message || 'login failed'), 'bad'); }
}
// fallback wallet list (our own modal): EIP-6963 browser wallets + Base Account, connected directly — same swap flow after
const dm = { modal: $('#sw-modal'), list: $('#sw-modal-list') };
async function openDirect(w) {
  const ws = await w.fallbackWallets();
  dm.list.replaceChildren();
  for (const x of ws) {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'sw-wallet';
    const t = document.createElement('span'); t.className = 'sw-wallet-t';
    if (x.icon) { const i = document.createElement('img'); i.src = x.icon; i.alt = ''; i.width = 24; i.height = 24; t.appendChild(i); }
    t.appendChild(document.createTextNode(x.name));                        // wallet names come from extensions → text only
    const sm = document.createElement('small'); sm.textContent = x.kind === 'base_account' ? 'smart wallet, passkey' : 'browser extension';
    b.append(t, sm);
    b.onclick = async () => {
      try { say('waiting for wallet…'); const s = await w.connectFallback(x.id); st.acct = s.address; closeDirect(); say(''); refreshWalletData(); }
      catch (e) { say(/reject|denied|cancel/i.test(e.message || '') ? 'connection cancelled' : (e.shortMessage || e.message || 'connection failed'), 'bad'); }
    };
    dm.list.appendChild(b);
  }
  dm.modal.hidden = false; dm.list.querySelector('button')?.focus();
}
function closeDirect() { dm.modal.hidden = true; }
$('#sw-modal-close').addEventListener('click', closeDirect);
dm.modal.addEventListener('click', (e) => { if (e.target === dm.modal) closeDirect(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !dm.modal.hidden) closeDirect(); });
// returning users: restore the Privy session in the background once the swap zone has loaded (idle, no layout impact)
(window.requestIdleCallback || ((f) => setTimeout(f, 1500)))(() => loadWallet().catch(() => {}), { timeout: 4000 });

/* ---------- swap ---------- */
async function go() {
  if (!st.acct) return openConnect();
  const amt = parseIn(); if (!amt) return;
  say('');   // the last swap's result must not stay next to a new one
  const w = await loadWallet();
  const tin = tIn(), tout = tOut();
  if (!(eq(tin.addr, SVAG) || eq(tout.addr, SVAG))) return say('not an official $SVAG swap — aborted', 'bad');
  let reason = '', approved = false, smartRetried = false;
  try {
    for (let attempt = 0; attempt < 3; attempt++) {
      st.busy = attempt ? 'retrying with a fresh route…' : 'finding the best route…'; render();
      const quotes = await quoteAll(tin, tout, amt, slip(), st.acct);      // fresh quotes at click time
      st.impact = quotes[0].impact;
      const bps = Math.min(500, slip() + (attempt && st.slipMode === 'auto' ? 100 : 0));   // auto: +1% on a retry, cap 5%
      st.busy = 'checking the swap…'; render();
      const tries = await Promise.allSettled(quotes.map(async (q) => {
        const tx = await buildTx(q, tin, tout, amt, bps, st.acct);       // S1-verified calldata
        const sim = await w.simulateSwap({ account: st.acct, to: tx.to, data: tx.data, value: tx.value, token: tin.native ? null : tin.addr, amount: amt });
        return { ...tx, sim };
      }));
      const unsafe = tries.find((t) => t.status === 'rejected' && /safety check failed/.test(t.reason && t.reason.message));
      const ok = tries.filter((t) => t.status === 'fulfilled' && t.value.sim.ok).map((t) => t.value).sort((a, b) => (b.out > a.out ? 1 : b.out < a.out ? -1 : 0));
      if (!ok.length) {
        if (unsafe) throw unsafe.reason;
        const f = tries.find((t) => t.status === 'fulfilled');
        reason = f ? f.value.sim.reason : ((tries[0].reason && tries[0].reason.message) || 'no route');
        await new Promise((r) => setTimeout(r, 1200)); continue;
      }
      const best = ok[0];
      if (best.sim.needsApproval) {
        if (approved) { reason = 'approval not visible yet'; await new Promise((r) => setTimeout(r, 1500)); continue; }
        st.busy = `approve ${tin.sym} in wallet…`; render();
        const h = await w.approveExact(tin.addr, best.to, amt);           // exact amount, to the router that will spend it
        say('approved exact amount · ' + h.slice(0, 10) + '…', 'ok'); approved = true; attempt--; continue;   // rebuild + re-simulate
      }
      st.busy = 'confirm swap in wallet…'; render();
      let hash;
      try { hash = await w.sendSwap(best.to, best.data, best.value, best.sim.gas); }   // simulated gas + 35% + 50k buffer (EOA)
      catch (e) {
        // smart wallets set their own gas limit and on the ANTc pools the first one is sometimes too tight; the next try
        // passes → one automatic retry with a fresh route (nothing left the wallet except a tiny network fee)
        if (!(e && e.smartRevert) || smartRetried) throw e;
        smartRetried = true; attempt--;
        say('your smart wallet used too little gas. please try again.', '');
        await new Promise((r) => setTimeout(r, 1500)); continue;
      }
      st.busy = false; el.amtIn.value = ''; el.out.value = ''; st.route = null; clearDetails();
      say('', ''); el.msg.innerHTML = `<span>✓ swap complete</span><a href="https://basescan.org/tx/${hash}" target="_blank" rel="noopener noreferrer">view on BaseScan ↗</a>`; el.msg.className = 'sw-msg ok done';
      root.classList.add('success'); setTimeout(() => root.classList.remove('success'), 2400);
      refreshWalletData(); watchPrize(hash).catch(() => {}); return;
    }
    st.busy = false;
    say(`this swap would fail right now${reason ? ' (' + reason.slice(0, 80) + ')' : ''} — nothing was sent. try again in a moment${st.slipMode === 'auto' ? '' : ' or set slippage to auto'}.`, 'bad');
  } catch (e) {
    st.busy = false; say(/reject|denied|cancel/i.test(e.shortMessage || e.message || '') ? 'cancelled in wallet' : (e.shortMessage || e.message || 'swap failed'), 'bad');
  }
  refreshWalletData();
}

/* ---------- wiring ---------- */
el.amtIn.addEventListener('input', () => { say(''); scheduleQuote(); refreshWalletData(); });
el.side.addEventListener('change', () => { st.other = el.side.value; el.amtIn.value = ''; el.out.value = ''; st.route = null; clearDetails(); refreshWalletData(); });
const menuOpen = (on) => { el.menu.hidden = !on; el.pick.setAttribute('aria-expanded', String(on)); if (on) (el.menu.querySelector('[aria-selected="true"]') || el.menu.querySelector('button')).focus(); };
el.pick.addEventListener('click', (e) => { e.stopPropagation(); menuOpen(el.menu.hidden); });
el.menu.addEventListener('click', (e) => {
  const b = e.target.closest('[data-tok]'); if (!b) return;
  el.side.value = b.dataset.tok; el.side.dispatchEvent(new Event('change')); menuOpen(false); el.pick.focus(); render();
});
el.menu.addEventListener('keydown', (e) => {
  const items = [...el.menu.querySelectorAll('button')], i = items.indexOf(document.activeElement);
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); items[(i + (e.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length].focus(); }
  if (e.key === 'Escape') { menuOpen(false); el.pick.focus(); }
});
document.addEventListener('click', (e) => { if (!el.menu.hidden && !el.picker.contains(e.target)) menuOpen(false); });
// "Buy $SVAG" buttons elsewhere on the page: make sure we're in buy mode (SVAG = you get)
const presetBuy = () => { if (!st.buy) el.flip.click(); setTimeout(() => el.amtIn.focus({ preventScroll: true }), 600); };
document.addEventListener('svag:buy', presetBuy);
el.flip.addEventListener('click', () => { st.buy = !st.buy; el.amtIn.value = ''; el.out.value = ''; st.route = null; clearDetails(); root.classList.toggle('sell', !st.buy); refreshWalletData(); });
el.slip.forEach((b) => b.addEventListener('click', () => { if (b.dataset.slip === 'auto') st.slipMode = 'auto'; else { st.slipMode = 'fixed'; st.slippageBps = Number(b.dataset.slip); } el.slipCustom.value = ''; render(); if (st.route) quote(); }));
el.slipCustom.addEventListener('change', () => { const v = parseFloat(el.slipCustom.value); if (v > 0 && v <= 5) { st.slipMode = 'fixed'; st.slippageBps = Math.round(v * 100); render(); if (st.route) quote(); } else el.slipCustom.value = ''; });
el.max.addEventListener('click', () => {
  if (st.bal === null) return; let v = st.bal; if (tIn().native) v = v > ETH_GAS_BUFFER ? v - ETH_GAS_BUFFER : 0n;
  el.amtIn.value = formatUnits(v, tIn().dec); scheduleQuote(); refreshWalletData();
});
el.ack.addEventListener('change', () => { try { localStorage.setItem('svag-eligible', el.ack.checked ? '1' : ''); } catch (e) {} render(); });
el.impactAck.addEventListener('change', render);
el.btn.addEventListener('click', go);
el.who.addEventListener('click', async () => { if (st.wallet) { await st.wallet.leave(); st.acct = null; st.bal = null; render(); } });
try { el.ack.checked = localStorage.getItem('svag-eligible') === '1'; } catch (e) {}
root.classList.add('ready');
render();
if (window.__svagBuy) presetBuy();
// restore a previous session silently, only if the user connected before (no wallet code otherwise)
try { if (localStorage.getItem('wagmi.recentConnectorId') || localStorage.getItem('wagmi.store')) loadWallet().then(refreshWalletData); } catch (e) {}
