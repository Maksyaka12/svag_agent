// Site prize popup (12.12.2026). After a swap on svagbot.com the worker draws for "a month of Claude Pro"
// ($20 in Anthropic stock). The site only ASKS /api/prize (same origin → the worker's read-only endpoint) and, on a
// win, shows: gift box → unwrap animation → share card (Share on X / Download / Copy). The prize itself is paid by
// @svag_bot on X from the agent wallet after the winner posts. Nothing here can affect the swap.
const API = '/api/prize';
const ROBOT = `<svg viewBox="0 0 1000 1000" aria-hidden="true"><path fill="currentColor" fill-rule="evenodd" d="M462 142h76v70h-25v54h279v145h68v150h-68v296h-69V708h-66v149h-69V708H410v149h-69V708h-65v149h-68V561h-68V411h68V266h279v-54h-25zM269 403v93h92v-93zm369 0v93h92v-93zM338 554v106h74v-76h-44v-30zm83 30v76h74v-76zm83 0v76h75v-76zm84 0v76h74v-76z"/></svg>`;
const short = (a) => a.slice(0, 6) + '…' + a.slice(-4);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
let open = false;

const CSS = `
.pz-veil{position:fixed;inset:0;z-index:2147483000;overflow-y:auto;display:grid;place-items:center;padding:16px;background:radial-gradient(120% 90% at 50% 40%,rgba(47,114,254,.55),rgba(5,15,58,.92) 60%);backdrop-filter:blur(6px);animation:pzFade .35s var(--ease,ease) both;font-family:var(--sans,system-ui)}
.pz-veil[hidden]{display:none}
.pz-card{position:relative;width:min(440px,100%);border-radius:28px;padding:28px 24px 22px;color:#fff;text-align:center;overflow:hidden;
 background:radial-gradient(110% 80% at 50% 0%,#2F72FE 0%,#0A55F0 35%,#001E94 100%);box-shadow:0 30px 80px rgba(0,0,40,.6),inset 0 0 0 1px rgba(255,255,255,.14);animation:pzPop .55s var(--spring,ease) both}
.pz-rays{position:absolute;inset:-40%;background:repeating-conic-gradient(from 0deg,rgba(255,255,255,.07) 0 8deg,transparent 8deg 16deg);animation:pzSpin 30s linear infinite;pointer-events:none}
.pz-x{position:absolute;top:10px;right:12px;width:36px;height:36px;border:0;border-radius:50%;background:rgba(255,255,255,.12);color:#fff;font-size:20px;cursor:pointer;z-index:3}
.pz-kick{position:relative;z-index:2;font:700 12px/1 var(--mono,monospace);letter-spacing:.18em;text-transform:uppercase;color:var(--lime,#B6F569)}
.pz-h{position:relative;z-index:2;margin:10px 0 6px;font-weight:900;font-size:clamp(26px,7vw,34px);line-height:1.05;letter-spacing:-.02em}
.pz-sub{position:relative;z-index:2;margin:0 auto 14px;max-width:32ch;color:rgba(255,255,255,.86);font-size:15px}
.pz-stage{position:relative;z-index:2;height:240px;padding-top:20px;display:grid;place-items:center}
.pz-box{position:relative;width:150px;height:150px;cursor:pointer;animation:pzWiggle 1.6s ease-in-out infinite;transform-origin:50% 100%}
.pz-body{position:absolute;left:0;right:0;bottom:0;height:104px;border-radius:10px;background:#fff;box-shadow:inset 0 -10px 0 rgba(0,0,255,.12)}
.pz-lid{position:absolute;left:-10px;right:-10px;top:24px;height:34px;border-radius:9px;background:#fff;box-shadow:0 6px 0 rgba(0,0,60,.18);transition:transform .7s var(--spring,ease),opacity .7s}
.pz-rib-v{position:absolute;left:50%;width:26px;margin-left:-13px;top:24px;bottom:0;background:var(--logo,#0066FF);border-radius:4px}
.pz-bow{position:absolute;left:50%;top:0;width:64px;height:28px;margin-left:-32px;transition:transform .7s var(--spring,ease),opacity .7s}
.pz-bow i{position:absolute;top:0;width:28px;height:24px;background:var(--logo,#0066FF);border-radius:6px 6px 2px 6px}
.pz-bow i:first-child{left:0;transform:skewY(18deg)} .pz-bow i:last-child{right:0;transform:skewY(-18deg);border-radius:6px 6px 6px 2px}
.pz-bot{position:absolute;left:50%;bottom:34px;width:100px;margin-left:-50px;color:#fff;opacity:0;transform:translateY(40px) scale(.6);transition:transform .8s var(--spring,ease) .25s,opacity .3s .25s;filter:drop-shadow(0 10px 20px rgba(0,0,60,.45))}
.pz-glasses{position:absolute;left:24%;top:39%;width:52%;height:11%;background:#000;border-radius:3px;opacity:0;transform:translateY(-30px);transition:transform .45s var(--spring,ease) 1s,opacity .2s 1s}
.pz-open .pz-box{animation:none}
.pz-open .pz-lid{transform:translate(70px,-150px) rotate(38deg);opacity:0}
.pz-open .pz-bow{transform:translate(-80px,-160px) rotate(-50deg);opacity:0}
.pz-open .pz-bot{opacity:1;transform:translateY(-62px) scale(1)}
.pz-open .pz-glasses{opacity:1;transform:none}
.pz-px{position:absolute;width:10px;height:10px;border-radius:2px;left:50%;top:45%;opacity:0;pointer-events:none}
.pz-open .pz-px{animation:pzBurst 1.4s cubic-bezier(.2,.7,.3,1) forwards}
.pz-btn{position:relative;z-index:2;display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:50px;padding:0 22px;border:0;border-radius:999px;font-weight:800;font-size:16px;cursor:pointer;background:var(--lime,#B6F569);color:#0A0B0D;box-shadow:0 8px 0 rgba(0,0,0,.18);transition:transform .15s}
.pz-btn:active{transform:translateY(3px)}
.pz-row{position:relative;z-index:2;display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:10px}
.pz-btn.ghost{background:rgba(255,255,255,.14);color:#fff;box-shadow:none;font-size:15px}
.pz-btn.x{width:100%;background:#000;color:#fff}
.pz-shot{position:relative;z-index:2;width:100%;border-radius:14px;box-shadow:0 12px 30px rgba(0,0,40,.45);margin:2px 0 14px;animation:pzPop .5s var(--spring,ease) both}
.pz-note{position:relative;z-index:2;margin:12px 0 0;font-size:12.5px;color:rgba(255,255,255,.72)}
.pz-note b{color:#fff}
@media (min-width:760px){
 .pz-card{width:min(720px,100%);padding:40px 56px 30px;border-radius:32px}
 .pz-x{top:16px;right:18px;width:40px;height:40px}
 .pz-kick{font-size:13px}
 .pz-h{margin:14px 0 10px;font-size:46px}
 .pz-sub{max-width:52ch;font-size:17px;margin-bottom:18px;text-wrap:balance}
 .pz-stage{height:290px;padding-top:34px}
 .pz-box{zoom:1.25}
 .pz-btn{min-height:56px;padding:0 34px;font-size:17px}
 .pz-shot{margin:6px 0 18px}
 .pz-note{font-size:13.5px}
}
@keyframes pzFade{from{opacity:0}} @keyframes pzPop{from{opacity:0;transform:scale(.85) translateY(20px)}}
@keyframes pzSpin{to{transform:rotate(360deg)}}
@keyframes pzWiggle{0%,60%,100%{transform:rotate(0)}70%{transform:rotate(-6deg)}80%{transform:rotate(6deg)}90%{transform:rotate(-3deg)}}
@keyframes pzBurst{0%{opacity:1;transform:translate(0,0) rotate(0)}100%{opacity:0;transform:translate(var(--dx),var(--dy)) rotate(var(--r))}}
.pz-toast{position:fixed;left:50%;bottom:22px;z-index:2147482000;display:flex;align-items:center;gap:10px;max-width:calc(100% - 32px);padding:12px 18px;border-radius:999px;background:#050F3A;color:#fff;font:600 14px/1.3 var(--sans,system-ui);box-shadow:0 12px 34px rgba(0,0,40,.45),inset 0 0 0 1px rgba(255,255,255,.14);transform:translateX(-50%);animation:pzUp .35s var(--spring,ease) both}\n.pz-toast .pz-gift{display:inline-block;animation:pzWiggle 1s ease-in-out infinite}\n.pz-toast.done .pz-gift{animation:none}\n.pz-toast.out{opacity:0;transform:translate(-50%,12px);transition:opacity .35s,transform .35s}\n@keyframes pzUp{from{opacity:0;transform:translate(-50%,16px)}}\n@media (prefers-reduced-motion:reduce){.pz-veil *,.pz-veil{animation:none!important;transition:none!important}}
`;
function injectCss() { if (document.getElementById('pz-css')) return; const s = document.createElement('style'); s.id = 'pz-css'; s.textContent = CSS; document.head.appendChild(s); }

export function tweetText(wallet) {
  return `Claude gifts traders Claude 🎁\n\nI traded $SVAG on svagbot.com and won a month of Claude Pro ($20 in Anthropic stock)\n\n@svag_bot unwrap my prize\nmy wallet: ${wallet}`;
}

// 1200×675 share image, drawn in the browser (no upload anywhere)
async function drawCard(wallet) {
  const c = document.createElement('canvas'); c.width = 1200; c.height = 675; const g = c.getContext('2d');
  const bg = g.createRadialGradient(600, 300, 40, 600, 340, 760); bg.addColorStop(0, '#2F72FE'); bg.addColorStop(.45, '#0A55F0'); bg.addColorStop(1, '#001E94');
  g.fillStyle = bg; g.fillRect(0, 0, 1200, 675);
  g.save(); g.translate(330, 340); g.fillStyle = 'rgba(255,255,255,.06)';
  for (let i = 0; i < 24; i++) { g.rotate(Math.PI / 12); g.beginPath(); g.moveTo(0, 0); g.lineTo(1400, -60); g.lineTo(1400, 60); g.closePath(); g.fill(); }
  g.restore();
  // robot (same pixel geometry as the logo, white on blue, boss sunglasses)
  const p = new Path2D('M462 142h76v70h-25v54h279v145h68v150h-68v296h-69V708h-66v149h-69V708H410v149h-69V708h-65v149h-68V561h-68V411h68V266h279v-54h-25zM269 403v93h92v-93zm369 0v93h92v-93zM338 554v106h74v-76h-44v-30zm83 30v76h74v-76zm83 0v76h75v-76zm84 0v76h74v-76z');
  g.save(); g.translate(110, 120); g.scale(.44, .44); g.shadowColor = 'rgba(0,0,60,.5)'; g.shadowBlur = 40; g.shadowOffsetY = 20; g.fillStyle = '#fff'; g.fill(p, 'evenodd');
  g.shadowColor = 'transparent'; g.fillStyle = '#000'; g.fillRect(250, 385, 500, 120); g.restore();
  // gift tag
  g.save(); g.translate(150, 560); g.rotate(-.06); g.fillStyle = '#B6F569'; g.beginPath(); g.roundRect(0, 0, 300, 64, 32); g.fill();
  g.fillStyle = '#0A0B0D'; g.font = '800 30px Inter, Arial, sans-serif'; g.textAlign = 'center'; g.fillText('PRIZE UNWRAPPED', 150, 43); g.restore();
  g.fillStyle = '#B6F569'; g.font = '700 26px "JetBrains Mono", Consolas, monospace'; g.textAlign = 'left'; g.fillText('CLAUDE GIFTS TRADERS CLAUDE', 560, 170);
  g.fillStyle = '#fff'; g.font = '900 76px Inter, Arial, sans-serif';
  ['I won', 'a month of', 'Claude Pro'].forEach((l, i) => g.fillText(l, 556, 262 + i * 80));
  g.font = '600 32px Inter, Arial, sans-serif'; g.fillStyle = 'rgba(255,255,255,.9)'; g.fillText('$20 in Anthropic stock, just for', 560, 500); g.fillText('trading $SVAG on svagbot.com', 560, 542);
  g.font = '700 24px "JetBrains Mono", Consolas, monospace'; g.fillStyle = 'rgba(255,255,255,.7)'; g.fillText(short(wallet) + '  ·  @svag_bot', 560, 610);
  return new Promise((res) => c.toBlob((b) => res(b), 'image/png'));
}

function pixels(n = 26) {
  const cols = ['#B6F569', '#FFD12F', '#CC9CEE', '#fff', '#2EB85E'];
  return Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2, d = 120 + Math.random() * 120;
    return `<span class="pz-px" style="background:${cols[i % cols.length]};--dx:${Math.round(Math.cos(a) * d)}px;--dy:${Math.round(Math.sin(a) * d - 60)}px;--r:${Math.round(Math.random() * 540)}deg;animation-delay:${(Math.random() * .15).toFixed(2)}s"></span>`;
  }).join('');
}

export function showPrize(p, { reminder = false } = {}) {
  if (open || !p || p.state !== 'win' || p.claimed || p.expired) return;
  open = true; injectCss();
  const veil = document.createElement('div'); veil.className = 'pz-veil'; veil.setAttribute('role', 'dialog'); veil.setAttribute('aria-modal', 'true'); veil.setAttribute('aria-label', 'You won a prize');
  veil.innerHTML = `<div class="pz-card"><div class="pz-rays"></div><button class="pz-x" aria-label="Close">×</button>
    <div class="pz-kick">${reminder ? 'your prize is still wrapped' : 'congratulations'}</div>
    <h2 class="pz-h">You won a month<br>of Claude Pro</h2>
    <p class="pz-sub">$20 in Anthropic stock, from Claude to you. Unwrap it.</p>
    <div class="pz-stage"><div class="pz-box" role="button" tabindex="0" aria-label="Unwrap the prize">
      <div class="pz-bot">${ROBOT}<span class="pz-glasses"></span></div>
      <div class="pz-body"></div><div class="pz-rib-v"></div><div class="pz-lid"></div><div class="pz-bow"><i></i><i></i></div>${pixels()}
    </div></div>
    <button class="pz-btn pz-go">Unwrap my prize</button></div>`;
  document.body.appendChild(veil);
  const card = veil.querySelector('.pz-card');
  const close = () => { veil.remove(); open = false; document.removeEventListener('keydown', onKey); };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', onKey);
  veil.addEventListener('click', (e) => { if (e.target === veil) close(); });
  veil.querySelector('.pz-x').onclick = close;
  let unwrapped = false;
  const unwrap = async () => {
    if (unwrapped) return; unwrapped = true;
    card.classList.add('pz-open');
    const blob = await drawCard(p.wallet).catch(() => null);
    setTimeout(() => reveal(blob), 1700);
  };
  veil.querySelector('.pz-go').onclick = unwrap;
  const box = veil.querySelector('.pz-box'); box.onclick = unwrap; box.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); unwrap(); } };
  veil.querySelector('.pz-go').focus();

  function reveal(blob) {
    const url = blob ? URL.createObjectURL(blob) : null;
    const text = tweetText(p.wallet);
    card.classList.remove('pz-open');
    card.innerHTML = `<div class="pz-rays"></div><button class="pz-x" aria-label="Close">×</button>
      <div class="pz-kick">one last step</div>
      <h2 class="pz-h">Post it, get paid</h2>
      <p class="pz-sub">Share on X with the picture. Claude checks your wallet and sends the $20 in Anthropic stock right under your post.</p>
      ${url ? `<img class="pz-shot" src="${url}" alt="I won a month of Claude Pro">` : ''}
      <a class="pz-btn x" href="https://x.com/intent/post?text=${encodeURIComponent(text)}" target="_blank" rel="noopener noreferrer">Share on 𝕏</a>
      <div class="pz-row"><button class="pz-btn ghost pz-dl">Download image</button><button class="pz-btn ghost pz-cp">Copy image</button></div>
      <p class="pz-note">Attach the image to your post. Wallet in the post: <b>${esc(short(p.wallet))}</b> · claim by ${esc(new Date(p.expiresAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }))}</p>`;
    card.querySelector('.pz-x').onclick = close;
    const dl = card.querySelector('.pz-dl'), cp = card.querySelector('.pz-cp');
    dl.onclick = () => { if (!url) return; const a = document.createElement('a'); a.href = url; a.download = 'svag-claude-prize.png'; a.click(); dl.textContent = 'Saved ✓'; };
    cp.onclick = async () => {
      try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]); cp.textContent = 'Copied ✓'; }
      catch (e) { cp.textContent = 'Use Download'; }
    };
  }
}

const getJson = async (q) => { const r = await fetch(API + q, { headers: { accept: 'application/json' }, cache: 'no-store' }); return r.ok ? r.json() : null; };

// small pill under the page while we ask: "checking…" → a short "not this time" line that fades, or the win popup
function toast() {
  injectCss();
  const el = document.createElement('div'); el.className = 'pz-toast'; el.setAttribute('role', 'status'); el.setAttribute('aria-live', 'polite');
  el.innerHTML = '<span class="pz-gift">🎁</span><span class="pz-t">checking for a prize…</span>';
  document.body.appendChild(el);
  return {
    say(t, ms = 3200) { el.querySelector('.pz-t').textContent = t; el.classList.add('done'); setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 400); }, ms); },
    hide() { el.classList.add('out'); setTimeout(() => el.remove(), 400); },
  };
}
const MISS = ['not this time. the next swap could be the one', 'no prize this round. Claude is still rooting for you', 'not this one. keep trading, keep the chance'];

/** after a confirmed swap: instant draw (the worker reads the tx itself, ~1–2 s); a slower recheck only as a fallback */
export async function watchPrize(txHash) {
  if (!/^0x[0-9a-fA-F]{64}$/.test(txHash || '')) return;
  // a quick probe first, so nothing flashes when the program is off
  const first = await getJson('?draw=1&tx=' + txHash).catch(() => null);
  if (first && first.state === 'off') return;
  const t = toast();
  if (first && (first.state === 'win' || first.state === 'none')) await new Promise((r) => setTimeout(r, 1200));   // a beat of suspense
  if (first && first.state === 'win') { t.hide(); showPrize(first); return; }
  if (first && first.state === 'none') { t.say(first.small ? 'swaps from $1 enter the Claude prize draw' : MISS[Math.floor(Math.random() * MISS.length)]); return; }
  for (let i = 0; i < 8; i++) {   // ~16 s of instant tries (receipt may need a moment to reach the RPC)
    await new Promise((r) => setTimeout(r, 2000));
    const p = await getJson('?draw=1&tx=' + txHash).catch(() => null);
    if (p && p.state === 'win') { t.hide(); showPrize(p); return; }
    if (p && p.state === 'none') { t.say(p.small ? 'swaps from $1 enter the Claude prize draw' : MISS[Math.floor(Math.random() * MISS.length)]); return; }
  }
  t.hide();   // still pending: the indexer draws it within a minute; keep an eye on it quietly
  for (let i = 0; i < 12; i++) {
    await new Promise((r) => setTimeout(r, 6000));
    const p = await getJson('?tx=' + txHash).catch(() => null);
    if (p && p.state === 'win') { showPrize(p); return; }
    if (p && p.state === 'none') return;
  }
}
/** on wallet connect: an unclaimed prize from an earlier visit → reminder (once per browser session) */
export async function checkWalletPrize(addr) {
  if (!/^0x[0-9a-fA-F]{40}$/.test(addr || '')) return;
  const k = 'pz-seen-' + addr.toLowerCase();
  try { if (sessionStorage.getItem(k)) return; } catch (e) {}
  const p = await getJson('?wallet=' + addr).catch(() => null);
  if (p && p.state === 'win' && !p.claimed && !p.expired) { try { sessionStorage.setItem(k, '1'); } catch (e) {} showPrize(p, { reminder: true }); }
}

// design check on local/preview hosts only (never on svagbot.com): open the page with #prize-demo
if (typeof location !== 'undefined' && location.hash === '#prize-miss' && !/(^|\.)svagbot\.com$/.test(location.hostname)) {
  setTimeout(() => { const t = toast(); setTimeout(() => t.say(MISS[0]), 1200); }, 800);
}
if (typeof location !== 'undefined' && location.hash === '#prize-demo' && !/(^|\.)svagbot\.com$/.test(location.hostname)) {
  setTimeout(() => showPrize({ state: 'win', wallet: '0x1fE5C4d794D16a5Ebb5F69159A9611E8CCef2B55', usd: 20, expiresAt: new Date(Date.now() + 7 * 864e5).toISOString(), claimed: false, expired: false }), 800);
}
