// Takes the screenshots for the docs from the local site (node apps/tools/serve.js on :4173 must run). Usage: node shots.mjs [name …]
// The cabinet pictures use the localhost preview with the person, address and numbers replaced by an example: nobody's wallet is shown.
import { browser, sleep } from './cdp.mjs';
import { createRequire } from 'node:module';
import fs from 'node:fs';
const sharp = createRequire(new URL('../live/package.json', import.meta.url))('sharp');
const B = 'http://localhost:4173', OUT = new URL('../site/docs/img/', import.meta.url);
fs.mkdirSync(OUT, { recursive: true });
const SVAG = '/token?ca=0xb200000000000000000000c6BFaaf26aAd50f901';
const CLEAN = `(()=>{const s=document.createElement('style');s.textContent='.pet,[data-pet],.cabar,#cabar,.sb-pet{display:none!important}.reveal-up{opacity:1!important;transform:none!important}';document.head.append(s)})()`;
const EXAMPLE = `(()=>{
  const w=document.createTreeWalker(document.body,4);let n;while(n=w.nextNode()){n.nodeValue=n.nodeValue.replace(/@?mksvibe/gi,m=>m[0]==='@'?'@yourname':'yourname').replace(/0x[0-9a-fA-F]{40}/g,'0x1234…your svagbot wallet…abcd');}
  document.querySelectorAll('.cd-me img, .nav-ava').forEach(i=>{i.src='/img/x/svag_bot.jpg';i.onerror=()=>{i.src='/favicon.ico'}});
  const p=document.querySelector('[data-cab-preview]');if(p)p.hidden=true;
  // example balances and fees, not the real ones
  const set=(root,re,vals)=>{const r=document.querySelector(root);if(!r)return;const t=document.createTreeWalker(r,4);let x,i=0;while(x=t.nextNode())if(re.test(x.nodeValue.trim())&&i<vals.length)x.nodeValue=vals[i++];};
  if(!window.__ex){window.__ex=1;set('.cd-wal',/^\\$[\\d.,]+$/,['$36.24','$30.72','$2.79','$2.34','$0.39']);set('.cd-wal',/^[\\d.,]+$/,['0.0200','0.0200','50,000','100,000']);
  set('.cd-fees',/^(≈ )?\\$[\\d.,]+$/,['$2.76','≈ $2.76']);set('.cd-fees',/^0$/,['0.0018']);document.querySelectorAll('.cd-fees button').forEach(b=>{b.disabled=false});}
  document.querySelectorAll('[data-cab-sd] *').forEach(e=>{for(const c of e.childNodes)if(c.nodeType===3)c.nodeValue=c.nodeValue.replace('0.02841','0.0200')});})()`;
const wallet = { url: '/svagbot?me=preview', wait: 9000, prep: EXAMPLE, h: 1000 };
// el = the element of the site that is cut out · pins = numbered marks on it: [selector, …] in order; their places go to pins.json
const form = (o) => `(()=>{const v=${JSON.stringify(o)};for(const k in v){const e=document.querySelector('[data-pf="'+k+'"],[data-fr="'+k+'"]');e.value=v[k];e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}))}})()`;
export const SHOTS = {
  menu: { url: '/', wait: 4000, dpr: 2, el: '.nav-pill', nav: 1, pins: ['.nav-sb', '.nav-lp', '.nav-center [data-pg="trade"]', '.nav-center [data-pg="leaderboard"]', '.nav-cta', '.nav-docs'] },
  hero: { url: '/', wait: 5000, w: 1280, h: 640, vp: 1, el: '#top', max: 640 },
  check: { url: '/', wait: 5000, el: '.check-grid', pad: 24 },
  born: { url: SVAG, wait: 8000, el: '.tk-born' },
  bonus: { url: '/trade', wait: 7000, h: 1500, vp: 1, el: '.swapz-side > :first-child' },
  claudemax: { url: '/trade', wait: 7000, h: 1500, vp: 1, el: '.cm-ticket', pad: 14 },
  swap: { url: '/trade', wait: 7000, h: 1500, vp: 1, el: '#swap-card', pins: ['.sw-ca', '.sw-pick', '.sw-flip', '#sw-slip-auto', '.sw-details>', '#sw-ack', '#sw-btn>'] },
  totals: { url: '/stocksmaxxing', wait: 8000, el: '.lb-strip' },
  earners: { pad: 14, url: '/stocksmaxxing', wait: 8000, el: '.lb-board', pins: ['#sb-tab-top', '#sb-tab-feed', '#sb-tab-win'] },
  payouts: { pad: 14, url: '/stocksmaxxing', wait: 8000, prep: "document.querySelector('#sb-tab-feed').click()", el: '.lb-board' },
  winners: { url: 'https://svagbot.com/stocksmaxxing#winners', wait: 9000, el: '#sb-win', max: 330 },
  steps: { url: '/svagbot', wait: 5000, el: '.sbi-steps' },
  start: { url: '/svagbot', wait: 5000, el: '.cbg' },
  cabinet: { ...wallet, w: 1180, el: '[data-cab-in]', max: 660, pins: ['.cd-me', '.cd-wal', '.cd-fees', '.cd-stats', '.cd-toks'] },
  wallet: { ...wallet, el: '.cd-wal', pins: ['[data-cab-total]', '[data-cab-copy]', '[data-cab-topup]', '[data-cab-sendopen]', '[data-cab-export]'] },
  fees: { ...wallet, el: '.cd-fees', pins: ['[data-cab-owedusd]', '.cd-cur button', '[data-cab-claim]'] },
  launches: { ...wallet, w: 1180, el: '.cd-toks', max: 330, pins: ['.cd-flt', '.cd-list li'] },
  send: { ...wallet, prep: EXAMPLE + ";document.querySelector('[data-cab-sendopen]').click();setTimeout(()=>" + EXAMPLE + ",900)", after: 2200, el: '[data-cab-sd] .cd-sheet', pins: ['.cd-pick-b', '.cd-amt-w', '#sd-to', '[data-cab-sd-review]'] },
  topup: { ...wallet, prep: EXAMPLE + ";document.querySelector('[data-cab-topup]').click();setTimeout(()=>{" + EXAMPLE + ";document.querySelector('[data-cab-qr]').style.filter='blur(7px)'},900)", after: 2200, el: '[data-cab-tu] .cd-sheet', pins: ['[data-cab-copy2]', '[data-cab-qr]', '.cd-tu-send .cd-btn'] },
  pads: { pad: 10, url: '/launchpad', wait: 6000, el: '.lpad' },
  pairs: { url: '/launchpad', wait: 7000, el: '.lpb-l', max: 560 },
  form: { url: '/launchpad', wait: 7000, h: 1100, el: '.lpb-r', prep: form({ name: 'Based Robot', tick: 'ROBOT', me: 60, holders: 20, burn: 20 }), pins: ['.lpad', '[data-pf="name"]', '[data-pf="buy"]', '[data-pf="dev"]', '.lpf2-f', '.lpf2-d', '.lpp-post', '[data-pair-go]'] },
  fees3: { url: '/launchpad', wait: 7000, el: '.lpf2-f', pad: 12, prep: form({ me: 60, holders: 20, burn: 20 }) },
  tiles: { url: '/launchpad', wait: 8000, prep: "document.querySelector('.lpf').style.display='none'", el: '.lp-grid', pad: 16, max: 318 },
  lpstats: { url: '/launchpad', wait: 8000, el: '.lp5-stats' },
  tokentop: { url: SVAG, wait: 8000, el: '.tk-main', max: 690, pins: ['.tk-chips', '.tk-links', '.tk-kpis', '.tk-chart'] },
  tabs: { url: SVAG, wait: 8000, el: '.tk-tabs2' },
  tokenswap: { url: SVAG, wait: 8000, el: '.tk-swap' },
  economy: { url: SVAG + '#economy', wait: 8000, el: '.eco-pie' },
  burns: { url: SVAG + '#burn', wait: 9000, el: '[data-pane="burn"]', max: 430, pad: 14 },
  dividends: { url: SVAG + '#dividends', wait: 9000, el: '[data-pane="div"]', max: 470, pad: 14 },
  mcp: { url: '/mcp-page.html', wait: 5000, el: '.install', pad: 28, prep: "(()=>{const k=[...document.querySelector('.install').children],l=k.filter(e=>e.matches('.step-label'));k.forEach((e,i)=>{if(i<k.indexOf(l[0])||i>=k.indexOf(l[2]))e.style.display='none'});l[0].style.marginTop=0})()" },
};
const want = process.argv.slice(2), names = Object.keys(SHOTS).filter((n) => !want.length || want.includes(n));
let bad = 0;   // one browser per lane: a tab in the background never paints, its screenshot would hang
const PINS = new URL('./pins.json', import.meta.url), pins = fs.existsSync(PINS) ? JSON.parse(fs.readFileSync(PINS)) : {};
const file = (u) => decodeURIComponent(u.pathname.slice(1));
await Promise.all([0, 1, 2].map(async (lane) => {
  const b = await browser(9341 + lane); let p = await b.page({ scale: 2 });
  for (let i = lane; i < names.length; i += 3) {
    const n = names[i], s = SHOTS[n];
    try {
      const mid = await p.size(s.w || 1280, s.h || 1000, false, s.dpr || 2); await p.go('about:blank', 150); await p.go((s.url[0] === '/' ? B : '') + s.url, s.wait); await p.js(CLEAN);
      if (!s.nav) await p.js("document.querySelectorAll('header.nav, header .nav, .nav').forEach(e=>{e.style.display='none'})");
      if (s.prep) await p.js(s.prep); await sleep(s.after || 1200);
      await p.js(`document.querySelector(${JSON.stringify(s.el)}).scrollIntoView({block:'start',behavior:'instant'})`); await sleep(500);
      const pad = s.pad || 0, box = await p.js(`(()=>{const r=document.querySelector(${JSON.stringify(s.el)}).getBoundingClientRect();return{x:r.x+scrollX,y:r.y+scrollY,w:r.width,h:r.height}})()`), H = Math.min(box.h, s.max || 1e9);
      const at = []; for (const q of s.pins || []) { const r = await p.js(`(()=>{const e=document.querySelector(${JSON.stringify(s.el)}).querySelector(${JSON.stringify(q.replace('>',''))});if(!e)return null;const r=e.getBoundingClientRect();return[r.x+${q.endsWith('>')?'r.width':0}+scrollX,r.y+scrollY]})()`); if (!r) throw new Error('no pin ' + q); at.push([+((r[0] - box.x + pad) / (box.w + pad * 2) * 100).toFixed(2), +((r[1] - box.y + pad) / (H + pad * 2) * 100).toFixed(2)]); }
      const { data } = await p.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: !s.vp, clip: { x: Math.max(0, box.x - pad), y: Math.max(0, box.y - pad), width: box.w + pad * 2, height: H + pad * 2, scale: 1 } });
      const o = await sharp(Buffer.from(data, 'base64')).webp({ quality: 84 }).toFile(file(new URL(n + '.webp', OUT)));
      pins[n] = { w: Math.round(box.w + pad * 2), h: Math.round(H + pad * 2), cut: box.h > H + 4, pins: at };
      console.log(n.padEnd(12), o.width + 'x' + o.height, (o.size / 1024 | 0) + ' KB', at.length ? at.length + ' pins' : '');
    } catch (e) { bad++; console.log(n.padEnd(12), 'FAILED', e.message.split('\n')[0]); p.close(); p = await b.page({ scale: 2 }); }
  }
  await b.close();
}));
fs.writeFileSync(PINS, JSON.stringify(pins, null, 1)); process.exit(bad ? 1 : 0);
