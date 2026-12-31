/* Home, fake check (31.12.2026): one real robot with the shield, four blue copies behind. set('ok' | 'bad' | '') plays the result. */
import { THREE, PI, RM, cl, robot, stage } from './scene-kit.js';
function shield() {
  const s = new THREE.Shape(); s.moveTo(0, 30); s.lineTo(23, 21); s.quadraticCurveTo(24, -14, 0, -30); s.quadraticCurveTo(-24, -14, -23, 21); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: 7, bevelSize: 2, bevelThickness: 2, bevelSegments: 4, curveSegments: 18 }); g.translate(0, 0, -3.5);
  const mt = new THREE.MeshStandardMaterial({ color: '#B6F569', roughness: .42, emissive: '#B6F569', emissiveIntensity: .2 }), ink = new THREE.MeshStandardMaterial({ color: '#0A0B0D', roughness: .5 }), o = new THREE.Group(), m = new THREE.Mesh(g, mt); m.castShadow = true;
  const bar = (len, x, y, r, to) => { const b = new THREE.Mesh(new THREE.BoxGeometry(len, 5.4, 3), ink); b.position.set(x, y, 7); b.rotation.z = r; to.add(b); }, yes = new THREE.Group(), no = new THREE.Group();
  bar(13, -6.4, -1.4, -PI / 4, yes); bar(26, 5, 2.8, PI / 4 + .12, yes); bar(27, 0, 1, PI / 4, no); bar(27, 0, 1, -PI / 4, no); o.add(m, yes, no);
  return { o, tone(bad) { no.visible = bad; yes.visible = !bad; mt.color.set(bad ? '#FF5A3C' : '#B6F569'); mt.emissive.copy(mt.color); } };
}
export async function startScene(sec, box) {
  const S = stage(sec, box, { w: 330, h: 250, cy: 88, eye: .45 }), sc = S.sc, me = robot(), sh = shield(); sh.tone(false); sc.add(me.g, sh.o);
  const COPY = [[-118, -40, .82], [118, -40, .82], [-62, -120, .82], [62, -120, .82]].map(([x, z, s], i) => { const b = robot('#2440C6', '#7F97FF', '#1A33B8'); sc.add(b.g); return { b, x, z, s, k: 0, cur: 0, i }; });
  let T0 = 0, state = '', t = 9; const cur = [0, 0];
  function frame(dt) {
    T0 += dt; t += dt; const idle = S.seen > 2.2, e = 1 - Math.exp(-dt * 5), ok = state === 'ok', bad = state === 'bad';
    cur[0] += ((idle ? Math.sin(T0 * .7) * .5 : S.look[0] * .8) - cur[0]) * e; cur[1] += ((idle ? 0 : S.look[1] * .25) - cur[1]) * e;
    const hop = ok && t < 1.5 && !RM ? Math.abs(Math.sin(t / .5 * PI)) * 26 * (1 - t / 1.9) : 0, no = bad && t < 1.1 && !RM ? Math.sin(t * 17) * .42 * (1 - t / 1.1) : 0;
    me.g.scale.setScalar(1.36); me.g.position.set(0, hop, 34); me.g.rotation.set(cur[1] * .35, cur[0] * .8 + no, 0); const q = (T0 + .4) % 3.5; me.blink(q < .16 ? Math.sin(q / .16 * PI) : 0);
    sh.o.position.set(74, 96 + hop * 1.2 + (RM ? 0 : Math.sin(T0 * 1.7) * 3), 66); sh.o.rotation.y = RM ? -.2 : Math.sin(T0 * .9) * .4 + (t < .8 ? (1 - t / .8) ** 2 * PI * 2 : 0);
    COPY.forEach((c) => { c.k += ((ok ? 1 : 0) - c.k) * (RM ? 1 : 1 - Math.exp(-dt * 4.5)); const g = c.b.g, j = bad && t < 1.4 && !RM ? Math.abs(Math.sin(t * 6 + c.i)) * 12 * (1 - t / 1.4) : 0; g.visible = c.k < .97; g.scale.setScalar(c.s * Math.max(.001, 1 - c.k)); g.position.set(c.x, j, c.z); c.cur += ((idle ? Math.sin(T0 * .5 + c.i * 1.9) * .6 : cl(S.look[0] - c.x / 300, -1, 1) * .7) - c.cur) * e; g.rotation.y = c.cur; const b = (T0 + c.i * .8) % 3.9; c.b.blink(b < .16 ? Math.sin(b / .16 * PI) : 0); });
  }
  const step = S.run(frame);
  return { step, set(v) { state = v; t = 0; sh.tone(v === 'bad'); if (RM) step(0); } };
}
