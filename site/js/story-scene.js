/* Home, story (31.12.2026): wallet → $SVAG launch → the team → money on Base, one 3D scene driven by the scroll.
   site.js keeps the step in #story[data-step] and the progress in --p1; this file only draws. Robot, coins, stage: scene-kit.js */
import { THREE, PI, RM, R, T, cl, mix, ease, rnd, robot, coinSet, stage, tex } from './scene-kit.js';

const mesh = (g, c, o = {}) => { const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: c, roughness: .5, emissive: c, emissiveIntensity: .16, ...o })); m.castShadow = m.receiveShadow = true; return m; };
function slab(w, h, d, r) { const s = new THREE.Shape(), a = w / 2 - 1.5, b = h - 1.5; s.moveTo(-a + r, 1.5); s.lineTo(a - r, 1.5); s.quadraticCurveTo(a, 1.5, a, r); s.lineTo(a, b - r); s.quadraticCurveTo(a, b, a - r, b); s.lineTo(-a + r, b); s.quadraticCurveTo(-a, b, -a, b - r); s.lineTo(-a, r); s.quadraticCurveTo(-a, 1.5, -a + r, 1.5);
  const g = new THREE.ExtrudeGeometry(s, { depth: d - 3, bevelSize: 1.5, bevelThickness: 1.5, bevelSegments: 3, curveSegments: 6 }); g.translate(0, 0, -(d - 3) / 2); return g; }
function wallet() {
  const g = new THREE.Group(), back = mesh(slab(132, 98, 14, 11), '#1238D8'), body = mesh(slab(136, 88, 24, 11), '#2A62FF'), flap = mesh(slab(54, 32, 12, 9), '#0B2FD0'), dot = mesh(new THREE.CylinderGeometry(6.5, 6.5, 5, 28), '#ffffff');
  back.position.z = -20; body.position.z = 6; flap.position.set(46, 28, 20); dot.rotation.x = PI / 2; dot.position.set(34, 44, 28);
  const bills = [[-20, 104, -.05, '#49B87B'], [14, 97, .06, '#ffffff'], [-6, 92, .01, '#B6F569']].map(([x, y, r, c], i) => { const b = mesh(slab(86, 62, 4, 4), c); b.position.set(x, y - 62, -5 - i * 3.4); b.rotation.z = r; b.y0 = y - 62; return b; });
  g.add(back, body, flap, dot, ...bills); return { g, bills };
}
const load = (src) => new Promise((ok) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = src; });
async function token() {                                  // the $SVAG coin: white face with the logo, blue rim
  const logo = await load('/img/svag-logo.png'), face = tex(512, 512, (c) => { c.fillStyle = '#fff'; c.fillRect(0, 0, 512, 512); if (logo) c.drawImage(logo, 96, 96, 320, 320); c.lineWidth = 34; c.strokeStyle = '#1C5BFF'; c.beginPath(); c.arc(256, 256, 238, 0, 7); c.stroke(); });
  const side = new THREE.MeshStandardMaterial({ color: '#1C5BFF', roughness: .4, emissive: '#1C5BFF', emissiveIntensity: .2 }), f = new THREE.MeshStandardMaterial({ map: face, roughness: .5, emissive: '#ffffff', emissiveMap: face, emissiveIntensity: .25 });
  const g = new THREE.CylinderGeometry(R, R, T, 64); g.rotateY(PI / 2); g.rotateX(PI / 2); const m = new THREE.Mesh(g, [side, f, f]); m.castShadow = true; const o = new THREE.Group(); o.add(m); return o;
}
const ICONS = [                                           // what each agent does, 24 x 24 grid
  ['#0A0B0D', (c) => { c.moveTo(6, 6); c.lineTo(18, 18); c.moveTo(18, 6); c.lineTo(6, 18); }],
  ['#13A05A', (c) => { c.moveTo(4, 17); c.lineTo(10, 11); c.lineTo(13, 14); c.lineTo(20, 7); c.moveTo(14.5, 7); c.lineTo(20, 7); c.lineTo(20, 12.5); }],
  ['#7A5CFF', (c) => { c.moveTo(9, 6); c.lineTo(4, 12); c.lineTo(9, 18); c.moveTo(15, 6); c.lineTo(20, 12); c.lineTo(15, 18); }],
  ['#FF5C93', (c) => { c.moveTo(5, 19); c.lineTo(6, 14.5); c.lineTo(15.5, 5); c.lineTo(19, 8.5); c.lineTo(9.5, 18); c.closePath(); }],
  ['#0C7A55', (c) => { c.moveTo(12, 4); c.lineTo(19, 7); c.quadraticCurveTo(19, 16, 12, 20.5); c.quadraticCurveTo(5, 16, 5, 7); c.closePath(); c.moveTo(9, 12); c.lineTo(11.4, 14.4); c.lineTo(15.4, 9.6); }]];
const badge = ([col, d]) => { const map = tex(256, 256, (c) => { c.fillStyle = '#fff'; c.beginPath(); c.arc(128, 128, 126, 0, 7); c.fill(); c.fillStyle = col; c.beginPath(); c.arc(128, 128, 110, 0, 7); c.fill(); c.translate(50, 50); c.scale(6.5, 6.5); c.lineWidth = 2.5; c.lineCap = c.lineJoin = 'round'; c.strokeStyle = '#fff'; c.beginPath(); d(c); c.stroke(); }); const m = new THREE.Mesh(new THREE.PlaneGeometry(27, 27), new THREE.MeshBasicMaterial({ map, transparent: true })); return m; };

export async function startScene(sec, box, host) {
  const S = stage(sec, box, { w: 350, h: 300, cy: 112, eyeX: .5 }), sc = S.sc, C = await coinSet(sc, 40), SK = 1.12, CS = .6, STACK = 4;
  const W = wallet(), boss = robot(), tok = await token(); sc.add(W.g, boss.g, tok);
  const TEAM = ICONS.map((ic, i) => { const b = robot(), m = badge(ic); sc.add(b.g, m); return { b, m, x: (i - 2) * 72, z: 84 - Math.abs(i - 2) * 12, s: 0, cur: 0 }; });
  const st = { wx: 0, wz: 0, ws: 1, bx: 62, bs: 0, by: 0, ts: 0, tx: -84, ty: 60, look: [0, 0] }, rain = []; let T0 = 0, step = -1, since = 0, nextRain = 0, spin = 0;
  const TG = [{ wx: 0, wz: 10, ws: 1.42, bx: 40, bs: 0, ts: 0 }, { wx: -84, wz: -6, ws: .98, bx: 74, bs: 1.12, ts: .8 }, { wx: -150, wz: -60, ws: 0, bx: 0, bs: 1.12, ts: .62 }, { wx: -150, wz: -60, ws: 0, bx: 0, bs: 1.12, ts: .62 }];

  function frame(dt) {
    T0 += dt; since += dt;
    const s = RM ? 3 : +host.getAttribute('data-step') || 0, p1 = RM ? 1 : parseFloat(host.style.getPropertyValue('--p1')) || 0; if (s !== step) { step = s; since = 0; }
    const g = TG[s], e = RM ? 1 : 1 - Math.exp(-dt * 6), idle = S.seen > 2.2;
    for (const k in g) st[k] += (g[k] - st[k]) * e;
    st.look[0] += ((idle ? Math.sin(T0 * .6) * .4 : S.look[0] * .7) - st.look[0]) * e; st.look[1] += ((idle ? 0 : S.look[1] * .2) - st.look[1]) * e;
    /* wallet: bills breathe, a small squeeze when the coin leaves it */
    const kick = s === 1 ? Math.max(0, 1 - Math.abs(p1 - .12) / .12) * .07 : 0;
    W.g.visible = st.ws > .02; W.g.position.set(st.wx, RM ? 0 : (1 + Math.sin(T0 * 1.6)) * 2.2, st.wz); W.g.scale.set(st.ws * (1 + kick), st.ws * (1 - kick), st.ws); W.g.rotation.set(st.look[1] * .4, st.look[0] * .75 - .18, 0);
    W.bills.forEach((b, i) => { b.position.y = b.y0 + Math.sin(T0 * 1.5 + i * 1.7) * 3; });
    /* the lead: climbs on a stack of $ANTc */
    let top = 0; C.begin();
    if (s >= 2) for (let i = 0; i < STACK; i++) { const q = RM || s === 3 ? 1 : cl((since - i * .13) / .38); if (q <= 0) continue; C.put(0, (i + .5) * T * SK + (1 - q * q) * 40, -34, 0, i * .7, 0, SK * cl(q * 4)); top = (i + q * q) * T * SK; }
    st.by += (top - st.by) * (RM ? 1 : 1 - Math.exp(-dt * 14));
    const beat = s === 3 && !RM ? Math.abs(Math.sin(T0 * 3)) * 7 : 0, z = mix(6, -34, cl((74 - st.bx) / 74)); boss.g.visible = st.bs > .02; boss.g.scale.setScalar(Math.max(.001, st.bs)); boss.g.position.set(st.bx, st.by + beat, z); boss.g.rotation.set(st.look[1] * .35, st.look[0] * .8 - (s === 1 ? .32 : 0), 0);
    const b = (T0 + .4) % 3.4; boss.blink(b < .16 ? Math.sin(b / .16 * PI) : 0);
    /* $SVAG: flies out of the wallet with the scroll, then stays over the lead */
    const ty = s === 1 ? mix(70, 206, ease(p1)) : s > 1 ? 122 + top * 1 + 14 : 60, tx = s === 1 ? st.wx : s > 1 ? 0 : -84; st.tx += (tx - st.tx) * e; st.ty += (ty - st.ty) * e;
    spin += dt * (s === 1 ? 2.6 : 1.1); tok.visible = st.ts > .02; tok.scale.setScalar(Math.max(.001, st.ts)); tok.position.set(st.tx, st.ty + Math.sin(T0 * 1.8) * 3 + beat, s === 1 ? 4 : -34); tok.rotation.y = RM ? -.3 : Math.sin(spin) * .95;
    /* the team */
    TEAM.forEach((a, i) => {
      const on = s >= 2 && (s > 2 || since > i * .11); a.s += ((on ? 1 : 0) - a.s) * (RM ? 1 : 1 - Math.exp(-dt * 9)); const k = .52 * a.s, hop = RM || !on ? 0 : s === 3 ? Math.abs(Math.sin(T0 * 3 + i * .9)) * 13 : Math.max(0, Math.sin(T0 * 1.4 + i * 1.3) - .86) * 90;
      a.b.g.visible = a.m.visible = a.s > .02; a.b.g.scale.setScalar(Math.max(.001, k)); a.b.g.position.set(a.x, hop, a.z); a.cur += ((idle ? Math.sin(T0 * .7 + i) * .5 : cl(S.look[0] - a.x / 260, -1, 1) * .7) - a.cur) * e; a.b.g.rotation.y = a.cur;
      const q = (T0 + i * .9) % 3.8; a.b.blink(q < .16 ? Math.sin(q / .16 * PI) : 0); a.m.scale.setScalar(Math.max(.001, a.s)); a.m.position.set(a.x + 21, hop + 50 * a.s, a.z + 14);
    });
    /* $ANTc rain on Base */
    if (s === 3 && !RM && since > .7 && T0 > nextRain) { nextRain = T0 + rnd(.16, .34); const side = Math.random() < .5 ? -1 : 1; rain.push({ t: 0, x: side * rnd(66, 148), z: rnd(-90, 30), r: rnd(0, 6), k: PI * (1 + Math.floor(rnd(0, 3))) }); }
    for (let i = rain.length - 1; i >= 0; i--) {
      const c = rain[i], fl = T * CS / 2; c.t += dt; const q = c.t / 1.05, rest = c.t - 1.05; if (rest > 2.8) { rain.splice(i, 1); continue; }
      if (q < 1) C.put(c.x, mix(300, fl, q * q), c.z, c.k * (1 - q), c.r, 0, CS); else C.put(c.x, fl + (rest < .22 ? Math.sin(rest / .22 * PI) * 6 : 0) - cl((rest - 2.1) / .7) * (fl * 2 + 1), c.z, 0, c.r, 0, CS);
    }
    C.end();
  }
  return { step: S.run(frame) };
}
