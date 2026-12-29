/* svagbot.com home, launchpad block (20.12.2026): replays the REAL first launch on X (18.12.2026):
   the post flies in whole, Claude is "cooking…", then @svag_bot's real reply with the o1 card flies in.
   Both posts always keep their space (only opacity/transform change), so the page never jumps. */
(function () {
  'use strict';
  var st = document.querySelector('[data-xlp]'); if (!st) return;
  var ask = st.querySelector('[data-xlp-ask]'), rep = st.querySelector('[data-xlp-reply]'), pill = st.querySelector('[data-xlp-pill]'), bot = st.querySelector('[data-xlp-bot]');
  var DONE = '$BLOCKY is live on Base ✓';
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { ask.classList.add('on'); rep.classList.add('on'); pill.classList.add('ok'); pill.textContent = DONE; return; }
  var wait = function (ms) { return new Promise(function (ok) { setTimeout(ok, ms); }); };
  var SPIN = ['·', '✢', '✳', '✶', '✻', '✽', '✻', '✶', '✳', '✢'];
  function hop() { bot.classList.remove('xlp-hop'); void bot.offsetWidth; bot.classList.add('xlp-hop'); }
  async function play() {
    for (;;) {
      ask.classList.remove('on'); rep.classList.remove('on'); pill.classList.remove('ok'); pill.textContent = '· waiting…';
      await wait(800);
      ask.classList.add('on'); await wait(900);
      for (var k = 0; k < 26; k++) { pill.textContent = SPIN[k % SPIN.length] + ' Claude is cooking…'; await wait(110); }
      pill.classList.add('ok'); pill.textContent = DONE; hop();
      rep.classList.add('on');
      await wait(6500);
    }
  }
  var started = false;
  new IntersectionObserver(function (es) { if (es[0].isIntersecting && !started) { started = true; play(); } }, { threshold: 0.3 }).observe(st);
})();
