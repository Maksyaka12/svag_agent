/* launchpad hero picture (21.12.2026: "prettier, like it really happens"): the mascot on the left, a small
   X conversation on the right that plays in a loop: the post pops in and types itself → svagbot thinks (steps + bar)
   → the reply pops in with the token card and "live". The mascot reacts at each step. Two real launches take turns:
   Saint Blocky (Claude's idea) and Agentic Era (your idea). Reduced motion → the finished first scene, still. */
(function () {
  'use strict';
  var box = document.querySelector('[data-lpx]'); if (!box) return;
  var $ = function (s) { return box.querySelector(s); };
  var SCENES = [
    { tag: "Claude's idea", ask: 'launch something based. a meme that could go viral and become a cult on Base',
      steps: ['thinking of a name…', 'drawing the logo…', 'launching on o1…'], name: 'Saint Blocky', tick: 'BLOCKY', pair: 'ETH', img: 'img/tok/blocky.jpg' },
    { tag: 'your idea', ask: 'launch a token called Agentic Era, pick the ticker yourself, paired with $ANTc',
      steps: ['picking the ticker…', 'pairing with $ANTc…', 'launching on o1…'], name: 'Agentic Era', tick: 'ERA', pair: 'ANTc', img: 'img/tok/era.jpg' }
  ];
  var ask = $('[data-lpx-ask]'), think = $('[data-lpx-think]'), re = $('[data-lpx-re]'), bot = $('[data-lpx-bot]'), tag = $('[data-lpx-tag]');
  var text = $('[data-lpx-text]'), step = $('[data-lpx-step]'), bar = $('[data-lpx-bar]'), spark = $('[data-lpx-spark]');
  var timers = [];
  var at = function (ms, fn) { timers.push(setTimeout(fn, ms)); };
  var on = function (el, v) { el.classList.toggle('is-on', !!v); };
  var react = function (cls) { bot.classList.remove('hey', 'yay'); void bot.offsetWidth; bot.classList.add(cls); };
  function fill(s) {
    tag.textContent = s.tag;
    $('[data-lpx-name]').textContent = s.name; $('[data-lpx-name2]').textContent = s.name;
    $('[data-lpx-tick]').textContent = '$' + s.tick; $('[data-lpx-pair]').textContent = '$' + s.tick + ' / ' + s.pair;
    $('[data-lpx-img]').src = s.img;
  }
  function play(i) {
    var s = SCENES[i % SCENES.length];
    timers.forEach(clearTimeout); timers = [];
    box.classList.remove('is-out'); fill(s); text.textContent = ''; bar.style.width = '0%';
    on(ask, 0); on(think, 0); on(re, 0); on(tag, 0); ask.classList.remove('typed');
    at(250, function () { on(tag, 1); });
    at(450, function () { on(ask, 1); react('hey'); });
    // the post types itself (≈1.5 s whatever its length)
    var n = s.ask.length, per = Math.max(14, Math.min(28, 1500 / n));
    for (var k = 1; k <= n; k++) (function (k) { at(700 + k * per, function () { text.textContent = s.ask.slice(0, k); }); })(k);
    var t = 700 + n * per + 350;
    at(t, function () { ask.classList.add('typed'); on(think, 1); step.textContent = s.steps[0]; bar.style.width = '8%'; });
    s.steps.forEach(function (st, j) { at(t + 150 + j * 850, function () { step.textContent = st; bar.style.width = Math.round((j + 1) / s.steps.length * 100) + '%'; }); });
    var t2 = t + 150 + s.steps.length * 850 + 150;
    at(t2, function () { on(think, 0); on(re, 1); react('yay'); spark.classList.remove('go'); void spark.offsetWidth; spark.classList.add('go'); });
    at(t2 + 3600, function () { box.classList.add('is-out'); });
    at(t2 + 4200, function () { play(i + 1); });
  }
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    fill(SCENES[0]); text.textContent = SCENES[0].ask; on(tag, 1); on(ask, 1); on(re, 1); ask.classList.add('typed'); return;
  }
  // start when the picture is on screen; pause the loop in a hidden tab
  var started = false;
  var go = function () { if (!started) { started = true; play(0); } };
  if ('IntersectionObserver' in window) new IntersectionObserver(function (es) { if (es[0].isIntersecting) go(); }).observe(box); else go();
  document.addEventListener('visibilitychange', function () { if (!document.hidden && started) play(0); else if (document.hidden) { timers.forEach(clearTimeout); timers = []; } });
})();
