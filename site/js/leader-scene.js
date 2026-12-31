/* Leaderboard (31.12.2026): three mascots on a podium with their cups, coins jump out of the winner's cup. Loaded by js/leader.js.
   startScene(section, stageBox) -> { party(), step(dt) }. Coin, robot and stage: scene-kit.js */
import { THREE, PI, RM, T, Y, cl, ease, rnd, robot, coinSet, stage, tex } from './scene-kit.js';
const W = 100, D = 84, BS = .92, CS = .56;                // block width and depth, robot and coin scale
const PLACES = [                                          // x, height, block colour, number colour, cup colour, when it starts
  { n: 1, x: 0, h: 128, c: '#B6F569', t: '#0A0B0D', cup: '#FFC42E', at: .7 },
  { n: 2, x: -W - 5, h: 88, c: '#0B36F0', t: '#ffffff', cup: '#9FB0D6', at: .35 },
  { n: 3, x: W + 5, h: 60, c: '#0B36F0', t: '#ffffff', cup: '#E0955F', at: 0 }];

function block(p) {
  const s = new THREE.Shape(), w = W / 2 - 2, r = 5, d = D - 4; s.moveTo(-w + r, 0); s.lineTo(w - r, 0); s.lineTo(w, 0); s.lineTo(w, p.h - 2 - r); s.quadraticCurveTo(w, p.h - 2, w - r, p.h - 2); s.lineTo(-w + r, p.h - 2); s.quadraticCurveTo(-w, p.h - 2, -w, p.h - 2 - r); s.lineTo(-w, 0); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: d, bevelSize: 2, bevelThickness: 2, bevelSegments: 4, curveSegments: 6 }); g.translate(0, 0, -d / 2);
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: p.c, roughness: .5, emissive: p.c, emissiveIntensity: .14 })); m.castShadow = m.receiveShadow = true;
  const f = getComputedStyle(document.body).fontFamily, map = tex(256, 256, (c) => { c.fillStyle = p.t; c.font = '500 220px ' + f; c.textAlign = 'center'; c.textBaseline = 'alphabetic'; c.fillText(p.n, 128, 206); });
  const num = new THREE.Mesh(new THREE.PlaneGeometry(56, 56), new THREE.MeshBasicMaterial({ map, transparent: true })); num.position.set(0, p.h - 36, D / 2 + .4);
  const o = new THREE.Group(); o.add(m, num); o.position.x = p.x; return o;
}
function cup(color) {                                     // the pixel cup of the site, 12 x 12 grid
  const o = new THREE.Group(), u = 3.1, mt = new THREE.MeshStandardMaterial({ color, roughness: .32, metalness: .25, emissive: color, emissiveIntensity: .22 });
  [[2, 1, 8, 4, 5], [3, 5, 6, 1, 4], [4, 6, 4, 1, 3], [5, 7, 2, 2, 2], [3, 9, 6, 1, 4], [2, 10, 8, 1, 5], [0, 2, 2, 1, 1.6], [0, 3, 1, 2, 1.6], [1, 5, 2, 1, 1.6], [10, 2, 2, 1, 1.6], [11, 3, 1, 2, 1.6], [9, 5, 2, 1, 1.6]]
    .forEach(([x, y, w, h, d]) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w * u, h * u, d * u), mt); m.position.set((x + w / 2 - 6) * u, (11 - y - h / 2) * u, 0); m.castShadow = true; o.add(m); });
  return o;
}

export async function startScene(sec, box) {
  try { await document.fonts.load('500 40px Inter'); } catch (e) { /* system font */ }
  const S = stage(sec, box, { w: 330, h: 300, cy: 118 }), sc = S.sc, C = await coinSet(sc, 48);
  const P = PLACES.map((p) => { const o = { ...p, block: block(p), bot: robot(), cup: cup(p.cup), t: RM ? 9 : -p.at, jump: 9, cur: [0, 0] }; o.bot.g.scale.setScalar(BS); sc.add(o.block, o.bot.g, o.cup); return o; });
  const coins = []; let T0 = 0, next = 2.6, hopAt = 5;
  const HEAD = Y(17) * BS;
  const toss = (delay = 0) => { const side = Math.random() < .5 ? -1 : 1; coins.push({ t: -delay, dur: rnd(1.15, 1.4), x: side * rnd(26, 158), z: rnd(D / 2 + 26, D / 2 + 74), up: rnd(40, 78), rx: PI * 2 * (Math.random() < .5 ? 2 : 1), ry: rnd(-.5, .5), rz: rnd(-1, 1) }); };

  function frame(dt) {
    T0 += dt; C.begin();
    P.forEach((p, i) => {
      p.t += dt; p.jump += dt;
      const up = cl(p.t / .55), rise = ease(up), over = up < 1 ? 0 : Math.max(0, 1 - (p.t - .55) / .3) * .02;
      p.block.visible = p.t > 0; p.block.scale.y = Math.max(.001, rise + over); const top = p.h * (rise + over);
      const bt = p.t - .5, d = cl(bt / .45), drop = bt < 0 ? 400 : (1 - d * d) * 130, sq = bt > .45 && bt < .75 ? Math.sin((bt - .45) / .3 * PI) : 0;
      const j = cl(p.jump / .54), hop = j < 1 ? 4 * 24 * j * (1 - j) : 0, jl = p.jump > .54 && p.jump < .78 ? Math.sin((p.jump - .54) / .24 * PI) * .6 : 0, grow = cl(bt / .16), g = p.bot.g;
      g.visible = bt >= 0; g.position.set(p.x, top + drop + hop, 10); g.scale.set(BS * grow * (1 + .05 * (sq + jl)) || .001, BS * grow * (1 - .09 * (sq + jl)) || .001, BS * grow || .001);
      const idle = S.seen > 2.2, k = p.x / 330, tx = idle ? Math.sin(T0 * .55 + i * 2) * .4 : (S.look[0] - k) * .6, ty = idle ? Math.sin(T0 * .8 + i) * .04 : S.look[1] * .22, e = 1 - Math.exp(-dt * 5);
      p.cur[0] += (tx - p.cur[0]) * e; p.cur[1] += (ty - p.cur[1]) * e;
      g.rotation.set(p.cur[1] * .35, p.cur[0] * .9, 0);
      const b = (T0 + .4 + i * 1.3) % 3.6; p.bot.blink(b < .16 ? Math.sin(b / .16 * PI) : 0);
      /* the cup floats over the head and turns */
      const c = cl((bt - .55) / .45), cs = RM ? 1 : c <= 0 ? 0 : 1 + 2.7 * (c - 1) ** 3 + 1.7 * (c - 1) ** 2;
      p.cup.visible = cs > 0; p.cup.scale.setScalar(Math.max(.001, cs * (p.n === 1 ? 1.22 : 1)));
      p.cup.position.set(p.x, p.h + HEAD + 7 + hop * 1.25 + Math.sin(T0 * 1.7 + i * 2) * 2.4, 10); p.cup.rotation.y = RM ? -.3 : Math.sin(T0 * .9 + i * 2.1) * .75;
      p.mouth = p.cup.position.y + 34;
    });
    /* coins: out of the winner's cup, over the edge, flat on the floor, then away */
    for (let i = coins.length - 1; i >= 0; i--) {
      const c = coins[i]; c.t += dt; if (c.t < 0) continue; if (c.y0 === undefined) c.y0 = P[0].mouth - 14;
      const q = c.t / c.dur, rest = c.t - c.dur, fl = T * CS / 2;
      if (q < 1) { const y = c.y0 + (fl - c.y0) * q * q + 4 * c.up * q * (1 - q); C.put(c.x * q, y, 10 + (c.z - 10) * Math.min(1, q * 1.7), c.rx * q, c.ry * q, c.rz * (1 - q) * q * 4, CS * cl(.35 + q * 5)); continue; }
      if (rest > 5.6) { coins.splice(i, 1); continue; }
      const bump = rest < .22 ? Math.sin(rest / .22 * PI) * 5 : 0, sink = cl((rest - 4.8) / .8) * (fl * 2 + 1); C.put(c.x, fl + bump - sink, c.z, 0, c.ry, 0, CS);
    }
    C.end();
    if (!RM && T0 > next) { next = T0 + rnd(1.7, 2.7); P[0].jump = 0; const n = 1 + Math.floor(rnd(0, 2.4)); for (let i = 0; i < n; i++) toss(.2 + i * .12); }
    if (!RM && T0 > hopAt) { hopAt = T0 + rnd(2.4, 4); P[Math.random() < .5 ? 1 : 2].jump = 0; }
  }
  const step = S.run(frame);
  const party = () => { if (RM) return; P.forEach((p, i) => { p.jump = -i * .12; }); for (let i = 0; i < 14; i++) toss(.1 + i * .07); };
  box.addEventListener('click', party);
  return { party, step };
}
