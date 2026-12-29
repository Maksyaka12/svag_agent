// Site-wide "connect wallet": one button in the nav, two ways in (a wallet or X), via Privy (wallet.js).
// Signed in, the button shows @handle (X login) or 0x12…ab (wallet login) and opens a small menu.
// Privy is heavy, so it loads only on click, or right away when this browser was signed in before (to restore the session).
// Other code reads window.svagAuth (state / open / logout / linkX / ensureEmbedded / exportKey) and the 'svag:auth' event.
const KEY = 'svag:authed';
let w = null, loading = null, cur = { address: null, authed: false, x: null, embedded: null };
const short = (a) => a ? a.slice(0, 6) + '…' + a.slice(-4) : '';
const btns = () => [...document.querySelectorAll('a[href="#connect"]')];

function load() {
  return loading ||= import('./wallet.js').then((m) => { w = m; m.onChange(paint); m.restore().then((s) => { restored = true; paint(s); }); return m; });
}
let restored = false;
function paint(s) {
  // a snapshot is on screen: don't flash 'connect' while Privy is still starting up (its first states say signed out)
  if (s && cur.cached && !restored && !s.ready && !(s.address || s.authed)) return;
  cur = s || cur;
  const on = !!(cur.address || cur.authed);
  // 21.12: keep a snapshot of the public account state (addresses, X handle/avatar) so the next page paints it at once,
  // before Privy loads; Privy's real state replaces it a moment later (signed out there → cleared here)
  try { if (!on) localStorage.removeItem(KEY); else if (!cur.cached) { const { address, authed, x, embedded, kind, choices } = cur; localStorage.setItem(KEY, JSON.stringify({ address, authed, kind, embedded, choices, x: x && { id: x.id, username: x.username, avatar: x.avatar } })); } } catch (e) {}
  for (const b of btns()) {
    const sheet = b.classList.contains('sheet-x');
    b.classList.toggle('is-on', on);
    b.replaceChildren();
    if (on && cur.x && cur.kind === 'privy' && cur.x.avatar) { const i = document.createElement('img'); i.src = cur.x.avatar; i.alt = ''; i.className = 'nav-ava'; b.append(i); }
    if (!sheet) extras(b, on);
    b.append(document.createTextNode(!on ? 'connect' + (sheet ? ' →' : '') : cur.kind === 'privy' && cur.x ? '@' + cur.x.username : short(cur.address) || (cur.x ? '@' + cur.x.username : 'connected')));
  }
  window.dispatchEvent(new CustomEvent('svag:auth', { detail: cur }));
  // 20.12: X just linked on any page → make the svagbot wallet right away, so the switch shows both accounts
  // 21.12: also once per page load when the wallet exists: the launcher checks our server signer and the bridge adds it if missing
  if (cur.authed && cur.x && !cur.cached && (!cur.embedded || !checkedSigner) && !making) { making = true; checkedSigner = true; load().then((m) => m.ensureEmbedded()).catch(() => {}).finally(() => { setTimeout(() => { making = false; }, 30000); }); }
}
let making = false, checkedSigner = false;

// 20.12: next to the active account in the nav: the OTHER account of the same person (one click switches:
// own wallet ↔ svagbot wallet tied to their X), or a "link X" / "link wallet" pill when only one is there; then sign out.
const OUT_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h3M14 17l5-5-5-5M19 12H8" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const X_SVG = '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z"/></svg>';
const W_SVG = '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7a2 2 0 0 1 2-2h11v4M4 7v10a2 2 0 0 0 2 2h14V9H6a2 2 0 0 1-2-2zm12 7h.01" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
function sib(b, cls, make) {
  // the account pill (.nav-acct) wraps the button, so look in the whole nav corner, not just the button's parent
  const scope = b.closest('.nav-end') || b.parentNode;
  let el = scope.querySelector('.' + cls);
  if (!el) { el = make(); el.classList.add(cls); }
  return el;
}
function extras(b, on) {
  const alt = sib(b, 'nav-alt', () => { const x = document.createElement('button'); x.type = 'button'; return x; });
  const out = sib(b, 'nav-out', () => { const o = document.createElement('button'); o.type = 'button'; o.title = 'sign out'; o.setAttribute('aria-label', 'sign out'); o.innerHTML = OUT_SVG;
    o.onclick = (e) => { e.preventDefault(); if (menu) { menu.remove(); menu = null; } logout(); }; return o; });
  // one pill holding both accounts: own wallet always on the left, svagbot on the right, the active one lit
  let box = b.parentNode.classList.contains('nav-acct') ? b.parentNode : null;
  if (!box) { box = document.createElement('span'); box.className = 'nav-acct'; b.before(box); box.append(b); }
  box.append(alt); box.after(out);
  out.hidden = !on;
  const ch = cur.choices || [], other = ch.length > 1 ? ch.find((c) => !c.active) : null;
  box.classList.toggle('duo', !!(on && other));
  box.classList.toggle('bot-on', !!(on && other && other.use === 'own'));   // svagbot active → it sits on the right
  alt.className = 'nav-alt'; alt.onclick = null; alt.hidden = !on;
  if (!on) return;
  if (other) {
    alt.classList.add('sw'); alt.title = 'switch to ' + (other.use === 'svagbot' ? 'your svagbot wallet' : 'your own wallet');
    alt.innerHTML = other.use === 'svagbot' ? (cur.x && cur.x.avatar ? '<img class="ic ava" alt="">' : X_SVG) + '<span class="t"></span>' : W_SVG + '<span class="t"></span>';
    if (other.use === 'svagbot' && cur.x && cur.x.avatar) alt.querySelector('img').src = cur.x.avatar;
    alt.querySelector('.t').textContent = other.use === 'svagbot' ? (cur.x ? '@' + cur.x.username : 'svagbot') : short(other.address);
    alt.onclick = async (e) => { e.preventDefault(); if (menu) { menu.remove(); menu = null; } const m = await load(); paint(m.useWallet(other.use)); };
  } else if (!cur.x && cur.authed) {
    alt.classList.add('link'); alt.title = 'link your X: get your svagbot wallet'; alt.innerHTML = X_SVG + '<span class="t">link X</span>';
    alt.onclick = async (e) => { e.preventDefault(); (await load()).linkX().catch(() => {}); };
  } else if (cur.x && !ch.some((c) => c.use === 'own')) {
    alt.classList.add('link'); alt.title = 'link your own wallet'; alt.innerHTML = W_SVG + '<span class="t">link wallet</span>';
    alt.onclick = async (e) => { e.preventDefault(); (await load()).linkWallet().catch(() => {}); };
  } else alt.hidden = true;
}

// 20.12: a short note under the nav (e.g. a wallet or X that already belongs to another sign-in)
function toast(t) {
  const el = document.createElement('div'); el.className = 'nav-toast'; el.textContent = t; document.body.append(el);
  setTimeout(() => el.classList.add('off'), 7000); setTimeout(() => el.remove(), 7600);
}
window.addEventListener('svag:link-error', (e) => {
  const d = String(e.detail || '');
  if (!/linked_to_another_user|already/i.test(d)) return;
  if (/wallet$/.test(d)) toast('this wallet already has its own sign-in here. disconnect, sign in with that wallet, then link your X there.');
});

async function open() {
  const m = await load();
  const r = await m.openLogin();
  if (r.mode === 'fallback') {   // Privy unreachable: connect the first browser wallet directly (no X in this mode)
    const list = await m.fallbackWallets();
    if (list[0]) await m.connectFallback(list[0].id).catch(() => {});
  }
}
async function logout() { const m = await load(); await m.leave(); paint(m.state()); }

// signed-in menu under the nav button
let menu = null;
function toggleMenu(b) {
  if (menu) { menu.remove(); menu = null; return; }
  menu = document.createElement('div'); menu.className = 'nav-menu';
  const r = b.getBoundingClientRect();
  menu.style.top = (r.bottom + 8) + 'px'; menu.style.right = Math.max(8, innerWidth - r.right) + 'px';
  const row = (t, f, cls) => { const x = document.createElement(f.href ? 'a' : 'button'); x.className = 'nav-menu-i' + (cls ? ' ' + cls : ''); x.textContent = t; if (f.href) x.href = f.href; else { x.type = 'button'; x.onclick = f; } menu.append(x); };
  const who = document.createElement('div'); who.className = 'nav-menu-who mono';
  who.textContent = (cur.x ? '@' + cur.x.username + ' · ' : '') + short(cur.address || cur.embedded);
  menu.append(who);
  if (cur.address) row('copy address', () => { navigator.clipboard && navigator.clipboard.writeText(cur.address); toggleMenu(); });
  row(cur.x ? 'svag bot · my tokens' : 'svag bot · link your X', { href: '/svagbot' });
  row('disconnect', () => { toggleMenu(); logout(); }, 'bad');
  document.body.append(menu);
  setTimeout(() => document.addEventListener('click', function off(e) { if (menu && !menu.contains(e.target)) { document.removeEventListener('click', off); if (menu) { menu.remove(); menu = null; } } }), 0);
}

document.addEventListener('click', (e) => {
  const b = e.target.closest && e.target.closest('a[href="#connect"]'); if (!b) return;
  e.preventDefault();
  if (cur.address || cur.authed) toggleMenu(b); else open().catch(() => {});
});

window.svagAuth = {
  state: () => cur, open, logout, load,
  linkX: async () => (await load()).linkX(),
  linkWallet: async () => (await load()).linkWallet(),
  useWallet: async (u) => { const m = await load(); paint(m.useWallet(u)); },
  loginX: async () => (await load()).loginX(),
  ensureEmbedded: async () => (await load()).ensureEmbedded(),
  exportKey: async () => (await load()).exportKey(),
  token: async () => (await load()).accessToken(),
  fundFrom: async (to, value) => (await load()).fundFrom(to, value),
};
let was = false, snap = null; try { const v = localStorage.getItem(KEY); was = !!v; snap = v && v !== '1' ? JSON.parse(v) : null; } catch (e) {}
// back from the X sign-in page (Privy puts privy_oauth_code in the URL): load Privy right away so it finishes the login (20.12)
const back = /[?&]privy_oauth_code=/.test(location.search);
if (!was && !back) paint(cur);
if (was && snap && (snap.address || snap.authed)) paint({ ...snap, cached: true });   // instant nav from the last visit
if (was || back) load().catch(() => {});
window.dispatchEvent(new Event('svag:auth-ready'));
