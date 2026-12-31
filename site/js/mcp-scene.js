/* /mcp (31.12.2026): your agent (lime) and svagbot (white) joined by a cable. Loop: the question runs to svagbot,
   an unsigned trade comes back, the agent signs it, an ANTc coin lands on it. onStep(0..3) follows the caption. */
import { THREE, PI, RM, cl, mix, ease, robot, tex, coinSet, stage } from './scene-kit.js';
function card() {
  const s = new THREE.Shape(), w = 25, h = 31, r = 6; s.moveTo(-w + r, -h); s.lineTo(w - r, -h); s.quadraticCurveTo(w, -h, w, -h + r); s.lineTo(w, h - r); s.quadraticCurveTo(w, h, w - r, h); s.lineTo(-w + r, h); s.quadraticCurveTo(-w, h, -w, h - r); s.lineTo(-w, -h + r); s.quadraticCurveTo(-w, -h, -w + r, -h);
  const g = new THREE.ExtrudeGeometry(s, { depth: 3, bevelSize: 1, bevelThickness: 1, bevelSegments: 2 }), o = new THREE.Group(), m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: .5, emissive: '#dfe7ff', emissiveIntensity: .2 })); m.castShadow = true; m.position.z = -2; o.add(m);
  const draw = (done) => tex(256, 320, (c) => {
    c.fillStyle = '#0A0B0D'; c.font = '700 44px Inter, sans-serif'; c.fillText('Trade', 28, 66);
    c.fillStyle = '#C9D3F2'; [[28, 100, 200], [28, 132, 150], [28, 164, 178]].forEach(([x, y, l]) => { c.beginPath(); c.roundRect(x, y, l, 14, 7); c.fill(); });
    c.fillStyle = done ? '#B6F569' : '#E9EDFA'; c.beginPath(); c.roundRect(24, 226, 208, 64, 20); c.fill(); c.fillStyle = done ? '#0A0B0D' : '#5B6479'; c.font = '700 34px Inter, sans-serif'; c.textAlign = 'center'; c.fillText(done ? 'signed ✓' : 'unsigned', 128, 270);
  });
  const maps = [draw(false), draw(true)], f = new THREE.Mesh(new THREE.PlaneGeometry(50, 62), new THREE.MeshBasicMaterial({ map: maps[0], transparent: true })); f.position.z = 2.4; o.add(f);
  let was = false; return { o, sign(v) { if (v !== was) { was = v; f.material.map = maps[v ? 1 : 0]; } } };
}
export async function startScene(sec, box, onStep) {
  try { await document.fonts.load('700 34px Inter'); } catch (e) { /* the card keeps a system font */ }
  const S = stage(sec, box, { w: 390, h: 270, cy: 92, eye: .5 }), sc = S.sc, agent = robot('#B6F569', '#0A1E8C', '#6FAE22'), bot = robot(), tx = card(), coins = await coinSet(sc, 4);
  agent.g.position.set(-108, 0, 0); bot.g.position.set(108, 0, 0); agent.g.scale.setScalar(1.14); bot.g.scale.setScalar(1.14); sc.add(agent.g, bot.g, tx.o);
  const path = new THREE.CatmullRomCurve3([[-66, 42, 0], [-46, 26, 12], [-22, 6, 26], [22, 6, 26], [46, 26, 12], [66, 42, 0]].map((p) => new THREE.Vector3(...p)));
  const wire = new THREE.Mesh(new THREE.TubeGeometry(path, 80, 3.6, 12), new THREE.MeshStandardMaterial({ color: '#0B1C78', roughness: .45, emissive: '#1C46FF', emissiveIntensity: .35 })); wire.castShadow = true; sc.add(wire);
  const plug = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: .5 }); [-66, 66].forEach((x) => { const p = new THREE.Mesh(new THREE.CylinderGeometry(7, 7, 11, 24), plug); p.rotation.z = PI / 2; p.position.set(x, 43, 0); p.castShadow = true; sc.add(p); });
  const sparks = [0, 1, 2].map((i) => { const m = new THREE.Mesh(new THREE.SphereGeometry(6.4 - i * 1.4, 20, 14), new THREE.MeshBasicMaterial({ color: '#D8FF9F' })); sc.add(m); return m; });
  const L = 9.6, hop = (t, a, h = 16) => (t > a && t < a + .5 ? Math.sin((t - a) / .5 * PI) * h : 0), seg = (t, a, b) => cl((t - a) / (b - a));
  let T0 = 0, step = -1; const cur = [0, 0];
  const frame = S.run((dt) => {
    T0 += dt; const t = RM ? 6 : T0 % L, idle = S.seen > 2.2, e = 1 - Math.exp(-dt * 5), n = t < 1.9 ? 0 : t < 4.1 ? 1 : t < 5.9 ? 2 : 3;
    if (n !== step) { step = n; onStep(n); }
    cur[0] += ((idle ? 0 : S.look[0] * .5) - cur[0]) * e; cur[1] += ((idle ? 0 : S.look[1] * .22) - cur[1]) * e;
    agent.g.rotation.set(cur[1] * .4, .34 + cur[0] + (RM ? 0 : Math.sin(T0 * .8) * .06), 0); bot.g.rotation.set(cur[1] * .4, -.34 + cur[0] + (RM ? 0 : Math.sin(T0 * .8 + 2) * .06), 0);
    agent.g.position.y = hop(t, 4.5, 14) + hop(t, 7.05, 20) + hop(t, 7.6, 11); bot.g.position.y = hop(t, 1.75, 18);
    [agent, bot].forEach((r, i) => { const b = (T0 + i * 1.3) % 3.7; r.blink(b < .16 ? Math.sin(b / .16 * PI) : 0); });
    sparks.forEach((m, i) => { const k = seg(t - i * .07, .45, 1.65); m.visible = k > 0 && k < 1; if (m.visible) m.position.copy(path.getPointAt(k)); });
    const up = ease(seg(t, 2, 2.6)), go = seg(t, 2.7, 3.8), q = go * go * (3 - 2 * go), end = ease(seg(t, 5.5, 6.1));
    tx.o.visible = t > 2 && t < 6.1; tx.o.scale.setScalar(Math.max(.001, up * (1 - end))); tx.o.position.set(mix(108, -108, q), mix(120, 158, up) + Math.sin(q * PI) * 16 + end * 40 + (RM ? 0 : Math.sin(T0 * 2) * 2), 30); tx.o.rotation.set(0, mix(-.3, .25, q) + (t > 4.5 && t < 5.1 ? ease(seg(t, 4.5, 5.1)) * PI * 2 : 0), Math.sin(q * PI) * .12); tx.sign(t > 4.75);
    coins.begin();
    if (t > 6 || RM) { const f = RM ? 1 : seg(t, 6, 7), y = f < 1 ? mix(S.roof + 60, 158, f * f) : 158 + Math.abs(Math.sin(seg(t, 7, 7.5) * PI)) * 16 + Math.sin(T0 * 2) * 2, out = RM ? 0 : ease(seg(t, L - .5, L)); coins.put(-108, y, 20, PI / 2, RM ? .3 : T0 * 2.4, 0, .74 * Math.max(.001, 1 - out)); }
    coins.end();
  });
  return { step: frame };
}
