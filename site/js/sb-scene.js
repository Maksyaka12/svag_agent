/* svagbot page, right side (20.12.2026): the setup as a little film. The robot waits ("connect your X to start"),
   each row runs and gets its check (X connected → your wallet → topped up), then "all set" and a rocket takes off.
   Decoration only: the real setup is the list on the left (js/cabinet.js). Loops only while on screen. */
(function () {
  'use strict';
  var box = document.querySelector('[data-sbs]'); if (!box) return;
  var rows = Array.prototype.slice.call(box.querySelectorAll('[data-sbs-row]')), pill = box.querySelector('[data-sbs-pill]');
  var SAY = ['connecting your X…', 'making your wallet…', 'waiting for a top-up…'];
  function txt(r, k) { var s = r.querySelector('small'); s.textContent = s.getAttribute(k); }
  function all() { rows.forEach(function (r) { r.classList.add('ok'); txt(r, 'data-b'); }); box.classList.add('done'); pill.classList.add('ok'); pill.textContent = 'all set ✓ tag @svag_bot on X'; }
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { all(); return; }
  var timers = [], running = false;
  var later = function (fn, ms) { timers.push(setTimeout(fn, ms)); };
  function cycle() {
    running = true;
    box.classList.remove('alert', 'cook', 'go', 'done'); pill.classList.remove('ok'); pill.textContent = 'connect your X to start';
    rows.forEach(function (r) { r.classList.remove('run', 'ok'); txt(r, 'data-a'); });
    rows.forEach(function (r, i) {
      var t0 = 1800 + i * 2200;
      later(function () { r.classList.add('run'); box.classList.add('cook'); pill.textContent = SAY[i]; }, t0);
      later(function () { r.classList.remove('run'); r.classList.add('ok'); txt(r, 'data-b'); box.classList.remove('cook'); box.classList.add('alert'); }, t0 + 1500);
      later(function () { box.classList.remove('alert'); }, t0 + 2150);
    });
    var tEnd = 1800 + rows.length * 2200;
    later(function () { box.classList.add('done', 'go'); pill.classList.add('ok'); pill.textContent = 'all set ✓ tag @svag_bot on X'; }, tEnd);
    later(cycle, tEnd + 5200);
  }
  function stop() { timers.forEach(clearTimeout); timers = []; running = false; }
  var seen = false;
  function check() { var on = seen && !document.hidden; if (on && !running) cycle(); else if (!on && running) stop(); }
  new IntersectionObserver(function (es) { seen = es[0].isIntersecting; check(); }, { threshold: .2 }).observe(box);
  document.addEventListener('visibilitychange', check);
})();
