/* Trade section (31.12.2026): the mascot on growing stacks of ANTc coins, real 3D. Loaded by js/trade.js when the section is near.
   startScene(section, stageBox) -> { drop(n), party() }. Coin, robot and stage: scene-kit.js */
import { PI, RM, R, T, cl, mix, ease, rnd, robot, coinSet, stage } from './scene-kit.js';
const STACKS = [[-132, 6, 1], [-46, -16, 3], [36, 8, 5], [124, -8, 7]]; // x, z, coins: a chart that goes up

export async function startScene(sec, box) {
  const S = stage(sec, box, { w: 372, h: 214, cy: 98, eyeX: .82 }), sc = S.sc, C = await coinSet(sc), put = C.put;
  const bot = robot(), BS = 1.16; bot.g.scale.setScalar(BS); sc.add(bot.g);

  /* state */
  const st = STACKS.map(([x, z, n]) => ({ x, z, n, coins: [], sink: 0, hit: 9 })), fly = [], rain = [];
  const top = (s) => (s.coins.length - s.sink) * T;
  const coin = () => ({ a: rnd(-.35, .35), dx: rnd(-1.6, 1.6), dz: rnd(-1.6, 1.6) });
  const send = (i, delay = 0, dur = .62) => fly.push({ i, t: -delay, dur, c: coin(), sx: (Math.random() < .5 ? -1 : 1) * PI * 2, sz: rnd(-.5, .5) });
  let bt = RM ? 9 : -1.75, jump = 9, T0 = 0, next = 4.2, cur = [0, 0];
  if (RM) st.forEach((s) => { while (s.coins.length < s.n) s.coins.push(coin()); });
  else { let d = .1; for (let l = 0; l < 7; l++) st.forEach((s, i) => { if (l < s.n) send(i, d += .075, .5); }); }

  function frame(dt) {
    T0 += dt; C.begin();
    for (let i = fly.length - 1; i >= 0; i--) {
      const f = fly[i], s = st[f.i]; f.t += dt; if (f.t < 0) continue;
      const p = cl(f.t / f.dur);
      if (p >= 1) { s.coins.push(f.c); s.hit = 0; if (s.coins.length > s.n) s.want = (s.want || 0) + 1; fly.splice(i, 1); continue; }
      const y0 = top(s) + T / 2; put(s.x + f.c.dx, mix(Math.max(y0 + 90, Math.min(y0 + 330, S.roof)), y0, p * p), s.z + f.c.dz, f.sx * (1 - p), f.c.a, f.sz * (1 - p), cl(p * 6));
    }
    st.forEach((s) => {
      s.hit += dt; if (s.want && s.hit > .35) { s.sink += dt * 1.15; if (s.sink >= 1) { s.coins.shift(); s.sink = 0; s.want--; } }
      const q = s.hit < .3 ? Math.sin(s.hit / .3 * PI) * .9 : 0;
      s.coins.forEach((c, i) => put(s.x + c.dx, (i + .5 - s.sink) * T - q * (i / 7), s.z + c.dz, 0, c.a, 0));
    });
    /* the coin that turns over the lowest stack */
    const hy = 82 + Math.sin(T0 * 1.3) * 5, hs = RM ? 1 : ease(cl((T0 - 1.2) / .7)); if (hs > 0) put(STACKS[0][0], hy, STACKS[0][1], PI / 2 - .1, (RM ? -.35 : Math.sin(T0 * .8) * .95 - .1), 0, hs * 1.12);
    for (let i = rain.length - 1; i >= 0; i--) { const c = rain[i]; c.t += dt; if (c.t < 0) continue; const y = c.y - 60 * c.t - 260 * c.t * c.t; if (y < -R * 1.5) { rain.splice(i, 1); continue; } put(c.x, y, c.z, c.a + c.t * c.va, c.b + c.t * c.vb, 0, .8); }
    C.end();

    /* the robot: lands last, looks at the pointer, blinks, hops */
    bt += dt; jump += dt;
    const s = st[3], base = st[3].n * T, d = cl(bt / .5), drop = bt < 0 ? 400 : (1 - d * d) * Math.min(330, Math.max(70, S.roof - base - 100)), grow = cl(bt / .16), sq = bt > .5 && bt < .85 ? Math.sin((bt - .5) / .35 * PI) : 0;
    const j = cl(jump / .56), hop = j < 1 ? 4 * 34 * j * (1 - j) : 0, jl = jump > .56 && jump < .8 ? Math.sin((jump - .56) / .24 * PI) * .6 : 0;
    bot.g.visible = bt >= 0; bot.g.position.set(s.x, base + drop + hop, s.z + 13);
    bot.g.scale.set(BS * grow * (1 + .05 * (sq + jl)) || .001, BS * grow * (1 - .1 * (sq + jl)) || .001, BS * grow || .001);
    const look = S.look, idle = S.seen > 2.2, tx = idle ? Math.sin(T0 * .55) * .42 - .12 : look[0] * .6, ty = idle ? Math.sin(T0 * .8) * .04 : look[1] * .22, e = 1 - Math.exp(-dt * 5);
    cur[0] += (tx - cur[0]) * e; cur[1] += (ty - cur[1]) * e;
    bot.g.rotation.set(cur[1] * .35, cur[0] * .95, 0);
    const b = (T0 + .4) % 3.4; bot.blink(b < .16 ? Math.sin(b / .16 * PI) : 0);
    if (!RM && T0 > next) { next = T0 + rnd(1.5, 2.6); const i = Math.floor(rnd(0, 3)); send(i); if (Math.random() < .3) jump = -.45; }
  }

  const step = S.run(frame);
  box.addEventListener('click', () => { jump = 0; });
  const api = { drop(n) { if (!RM) for (let i = 0; i < n; i++) send(i % 3, i * .13); }, party() { if (RM) return; jump = 0; for (let i = 0; i < 26; i++) rain.push({ t: -i * .045, x: rnd(-330, 330), y: 420, z: rnd(-120, 90), a: rnd(0, 6), b: rnd(0, 6), va: rnd(3, 7), vb: rnd(-2, 2) }); }, step };
  return api;
}
