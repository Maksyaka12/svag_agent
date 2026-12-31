/* Shared parts of the 3D scenes (31.12.2026): the mascot, the ANTc coin and the stage (canvas behind a section, lights, camera, loop).
   Used by trade-scene.js and leader-scene.js. */
import * as THREE from '/vendor/three.module.min.js';
export { THREE };
export const PI = Math.PI, cl = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), mix = (a, b, t) => a + (b - a) * t;
export const ease = (x) => 1 - (1 - x) ** 3, rnd = (a, b) => a + Math.random() * (b - a);
export const RM = matchMedia('(prefers-reduced-motion: reduce)').matches;
const X = (x) => x - 60; export const Y = (y) => 103 - y;
export const R = 42, T = 11.5;                            // coin radius and thickness, in units of the logo grid

export function robot(skin = '#ffffff', eyes = '#0A2CE0', glow = '#cfdcff') {                                        // the logo robot, exact proportions, feet at y = 0
  const g = new THREE.Group(), body = new THREE.MeshStandardMaterial({ color: skin, roughness: .55, emissive: glow, emissiveIntensity: .22 });
  const eye = new THREE.MeshBasicMaterial({ color: eyes });
  const rect = (P, x, y, w, h) => { const p = new P(); p.moveTo(X(x), Y(y)); p.lineTo(X(x + w), Y(y)); p.lineTo(X(x + w), Y(y + h)); p.lineTo(X(x), Y(y + h)); p.closePath(); return p; };
  const ex = (s, d, b = .45) => { const e = new THREE.ExtrudeGeometry(s, { depth: d - 2 * b, bevelSize: b, bevelThickness: b, bevelOffset: -b, bevelSegments: 2, curveSegments: 1 }); e.translate(0, 0, -d + b); return e; };
  const poly = (P, pts) => { const p = new P(); pts.forEach(([x, y], i) => (i ? p.lineTo(X(x), Y(y)) : p.moveTo(X(x), Y(y)))); p.closePath(); return p; };
  const s = poly(THREE.Shape, [[25, 32], [58.5, 32], [58.5, 25.5], [55.5, 25.5], [55.5, 17], [64.5, 17], [64.5, 25.5], [61.5, 25.5], [61.5, 32], [95, 32], [95, 49.5], [103, 49.5], [103, 67.5], [95, 67.5], [95, 103], [87, 103], [87, 85.4], [79, 85.4], [79, 103], [71, 103], [71, 85.4], [49, 85.4], [49, 103], [41, 103], [41, 85.4], [33, 85.4], [33, 103], [25, 103], [25, 67.5], [17, 67.5], [17, 49.5], [25, 49.5]]);
  [[32, 48.5, 11.5, 11.5], [76.5, 48.5, 11.5, 11.5], [50.5, 70, 9, 9], [60.5, 70, 9, 9], [70.5, 70, 9, 9]].forEach((h) => s.holes.push(rect(THREE.Path, ...h)));
  s.holes.push(poly(THREE.Path, [[40.5, 66.5], [44, 66.5], [44, 70], [49.5, 70], [49.5, 79], [40.5, 79]]));
  const add = (geo, to, z = 0) => { const m = new THREE.Mesh(geo, body); m.position.z = z; m.castShadow = m.receiveShadow = true; to.add(m); return m; };
  add(ex(s, 24), g);   // one solid piece, legs included: it turns as a whole
  const face = new THREE.Mesh(new THREE.PlaneGeometry(66, 40), eye); face.position.set(0, Y(64), -2.2); g.add(face);
  const lids = [32, 76.5].map((x) => { const m = add(new THREE.BoxGeometry(11.5, 11.5, 1.6), g, -1.2); m.position.x = X(x) + 5.75; m.visible = false; return m; });
  return { g, blink(b) { lids.forEach((l) => { l.visible = b > .03; l.scale.y = Math.max(.01, b); l.position.y = Y(48.5) - 5.75 * b; }); } };
}

const load = (src) => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src; });
export function tex(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d')); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; }


/* ANTc coins: one instanced body + two faces. begin() → put(x, y, z, rx, ry, rz, scale) for each coin → end() */
export async function coinSet(sc, MAX = 72) {
  const logo = await load('/img/antc-250.png');
  const clip = [new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)];
  const edge = tex(64, 8, (c) => { c.fillStyle = '#E2AE86'; c.fillRect(0, 0, 64, 8); c.fillStyle = '#C08A62'; c.fillRect(0, 0, 24, 8); }); edge.wrapS = THREE.RepeatWrapping; edge.repeat.set(54, 1);
  const face = tex(512, 512, (c) => { c.fillStyle = '#E2AE86'; c.fillRect(0, 0, 512, 512); c.drawImage(logo, 0, 0, 512, 512); c.lineWidth = 15; c.strokeStyle = '#B9835C'; c.beginPath(); c.arc(256, 256, 232, 0, 7); c.stroke(); c.lineWidth = 6; c.strokeStyle = '#EFC9AC'; c.beginPath(); c.arc(256, 256, 243, 0, 7); c.stroke(); });
  const pts = [[0, 0], [R - 1.3, 0], [R, 1.3], [R, T - 1.3], [R - 1.3, T], [0, T]].map(([a, b]) => new THREE.Vector2(a, b - T / 2));
  const mat = (o) => new THREE.MeshStandardMaterial({ roughness: .42, metalness: .08, clippingPlanes: clip, clipShadows: true, ...o });
  const gTop = new THREE.CircleGeometry(R - 1.2, 56); gTop.rotateX(-PI / 2); gTop.translate(0, T / 2 + .06, 0);
  const gBot = new THREE.CircleGeometry(R - 1.2, 56); gBot.rotateX(PI / 2); gBot.translate(0, -T / 2 - .06, 0);
  const mF = mat({ map: face, emissive: '#6b3f20', emissiveIntensity: .12 }), inst = [new THREE.InstancedMesh(new THREE.LatheGeometry(pts, 56), mat({ map: edge }), MAX), new THREE.InstancedMesh(gTop, mF, MAX), new THREE.InstancedMesh(gBot, mF, MAX)];
  inst.forEach((m) => { m.castShadow = m.receiveShadow = true; m.frustumCulled = false; sc.add(m); });
  inst[1].castShadow = inst[2].castShadow = false;
  const o = new THREE.Object3D(); let k = 0;
  const put = (x, y, z, rx, ry, rz, s = 1) => { if (k >= MAX) return; o.position.set(x, y, z); o.rotation.set(rx, ry, rz, 'YXZ'); o.scale.setScalar(s); o.updateMatrix(); inst.forEach((m) => m.setMatrixAt(k, o.matrix)); k++; };
  return { put, begin() { k = 0; }, end() { inst.forEach((m) => { m.count = k; m.instanceMatrix.needsUpdate = true; }); } };
}

/* the canvas fills the section, the scene sits where `box` is. w, h = size of the composition, cy = its middle.
   run(frame) starts it; frame(dt) moves things. st.look = pointer (-1..1), st.seen = seconds since it moved, st.roof = top edge in units */
export function stage(sec, box, { w, h, cy, eye = .4, eyeX = .5 }) {
  const cv = document.createElement('canvas'); cv.className = 'tz-cv'; cv.setAttribute('aria-hidden', 'true');
  const gl = new THREE.WebGLRenderer({ canvas: cv, antialias: true, alpha: true, powerPreference: 'low-power' });
  gl.shadowMap.enabled = true; gl.shadowMap.type = THREE.PCFSoftShadowMap; gl.localClippingEnabled = true;
  const sc = new THREE.Scene(), cam = new THREE.PerspectiveCamera(18, 1, 10, 9000), st = { sc, look: [0, 0], seen: 0, roof: 330 };
  sc.add(new THREE.HemisphereLight('#ffffff', '#8aa2ff', 1.5));
  const sun = new THREE.DirectionalLight('#fff4e6', 2.2); sun.position.set(-170, 420, 300); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.radius = 5; sun.shadow.bias = -.0006; sun.shadow.normalBias = .6;
  Object.assign(sun.shadow.camera, { left: -330, right: 330, top: 330, bottom: -200, near: 50, far: 1100 }); sc.add(sun, sun.target);
  const front = new THREE.DirectionalLight('#ffffff', 1.5); front.position.set(120, 60, 600); sc.add(front);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(3000, 900), new THREE.ShadowMaterial({ color: '#00093f', opacity: .42 })); floor.rotation.x = -PI / 2; floor.receiveShadow = true; sc.add(floor);
  st.run = (move) => {
    const frame = (dt) => { st.seen += dt; move(dt); gl.render(sc, cam); };
    const fit = () => {
      const a = sec.getBoundingClientRect(), b = box.getBoundingClientRect(), W = Math.round(a.width), H = Math.round(a.height); if (!W || !b.width) return;
      const ppu = Math.min(b.width / w, b.height / h), el = .2, D = H / (2 * ppu * Math.tan(cam.fov * PI / 360));
      gl.setPixelRatio(Math.min(devicePixelRatio || 1, W > 1500 ? 1.5 : 2)); gl.setSize(W, H, false);
      cam.near = Math.max(10, D - 700); cam.far = D + 900; cam.aspect = W / H; st.roof = cy + b.height / 2 / ppu - 26; cam.position.set(0, cy + Math.sin(el) * D, Math.cos(el) * D); cam.lookAt(0, cy, 0);
      cam.setViewOffset(W, H, W / 2 - (b.left - a.left + b.width / 2), H / 2 - (b.top - a.top + b.height / 2), W, H); cam.updateProjectionMatrix();
      if (RM) frame(0);
    };
    sec.prepend(cv); fit(); new ResizeObserver(fit).observe(sec); new ResizeObserver(fit).observe(box);
    addEventListener('pointermove', (e) => { const b = box.getBoundingClientRect(); st.look = [cl((e.clientX - b.left - b.width * eyeX) / (innerWidth * .5), -1, 1), cl((e.clientY - b.top - b.height * eye) / (innerHeight * .5), -1, 1)]; st.seen = 0; }, { passive: true });
    let on = false, raf = 0, last = 0;
    const tick = (n) => { raf = 0; if (!on || document.hidden) return; frame(Math.min(.14, (n - last) / 1000 || .016)); last = n; raf = requestAnimationFrame(tick); };
    const wake = () => { if (!RM && on && !raf && !document.hidden) { last = performance.now(); raf = requestAnimationFrame(tick); } };
    new IntersectionObserver((es) => { on = es[0].isIntersecting; wake(); }).observe(sec);
    document.addEventListener('visibilitychange', wake);
    return frame;
  };
  return st;
}
