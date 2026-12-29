// The docs menu on a phone must scroll by finger to its last item, and the page under it must stay still. node menu-check.mjs [base] [shot.png]
import { browser, sleep } from './cdp.mjs';
const [base = 'http://localhost:4173', shot] = process.argv.slice(2), b = await browser(+process.env.PORT || 9371); let bad = 0;
// one by one: Chrome gives touch gestures only to the tab in front
for (const [i, [w, h]] of [[375, 667], [390, 844], [412, 780], [844, 390], [820, 1100]].entries()) {
  const p = await b.page({ width: w, height: h, scale: 1, mobile: true }); await p.send('Page.bringToFront');
  await p.send('Emulation.setTouchEmulationEnabled', { enabled: true });
  await p.go(base + '/docs', 1500);
  const tap = await p.js(`(()=>{const r=document.querySelector('.burger').getBoundingClientRect();return[r.x+r.width/2,r.y+r.height/2,r.width]})()`);
  if (!tap[2]) { console.log(w + 'x' + h, 'no burger here, the menu is always open'); continue; }
  await p.js(`document.querySelector('.burger').click()`); await sleep(300);
  const box = await p.js(`(()=>{const s=document.querySelector('.side');return{box:s.clientHeight,all:s.scrollHeight}})()`);
  for (let k = 0; k < 6; k++) await p.send('Input.synthesizeScrollGesture', { x: w / 2, y: h * .8, yDistance: -h * .6, speed: 3000 });
  await sleep(300);
  const r = await p.js(`(()=>{const s=document.querySelector('.side'),a=[...s.querySelectorAll('a')].pop().getBoundingClientRect();return{top:Math.round(s.scrollTop),last:Math.round(a.bottom),page:Math.round(scrollY)}})()`);
  const ok = r.last <= h && r.last > 0 && !r.page; if (!ok) bad++;
  console.log(ok ? 'ok ' : 'BAD', w + 'x' + h, JSON.stringify({ ...box, ...r })); if (shot && !i) await p.shot(shot);
}
await b.close(); process.exit(bad ? 1 : 0);
