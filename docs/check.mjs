// Opens every docs page at phone, tablet and desktop width: no sideways scroll, no missing pictures, no script errors; saves pictures of the ones named. node check.mjs outDir [page …]
import { browser, sleep } from './cdp.mjs';
import fs from 'node:fs';
const [out, ...show] = process.argv.slice(2), pages = JSON.parse(fs.readFileSync(new URL('../site/docs/search.json', import.meta.url))).map((p) => p.u); let bad = 0;
if (!(await fetch('http://localhost:4173/docs').catch(() => 0)).ok) { console.log('local site :4173 is not running, nothing checked'); process.exit(1); }
await Promise.all([375, 900, 1440].map(async (w, i) => {
  const b = await browser(9351 + i);
  await Promise.all([0, 1].map(async (half) => { const p = await b.page({ width: w, height: 900, scale: 1, mobile: w < 600 });
  for (const u of pages.filter((_, k) => k % 2 === half)) {
    await p.go('http://localhost:4173' + u, 450);
    const r = await p.js(`(async()=>{document.querySelectorAll('img').forEach(i=>i.loading='eager');await Promise.all([...document.images].map(i=>i.complete?0:new Promise(r=>{i.onload=i.onerror=r;setTimeout(r,3000)})));const W=document.documentElement.clientWidth;return{over:document.documentElement.scrollWidth-W,broken:[...document.images].filter(i=>!i.naturalWidth).length,h:document.body.scrollHeight,title:document.title}})()`);
    const e = p.errors.splice(0); if (r.over > 0 || r.broken || e.length) { bad++; console.log(w, u, JSON.stringify(r), e[0] || ''); }
    const n = u === '/docs' ? 'index' : u.slice(6); if (show.includes(n)) { await p.size(w, Math.min(r.h, 3000)); await sleep(300); await p.shot(`${out}/${n}-${w}.png`); await p.size(w, 900); }
  } }));
  await b.close();
}));
console.log(pages.length * 3 + ' views, problems: ' + bad); process.exit(bad ? 1 : 0);
