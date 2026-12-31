/* Leaderboard (31.12.2026): starts the 3D podium when the section is near. The old flat podium stays in the page as the fallback without WebGL. */
(function () {
  'use strict';
  var sec = document.getElementById('stocks'), box = sec && sec.querySelector('.lb-stage'), started = false; if (!box) return;
  new IntersectionObserver(function (es, io) {
    if (!es[0].isIntersecting || started) return; started = true; io.disconnect();
    import('/js/leader-scene.js').then(function (m) { return m.startScene(sec, box); }).then(function (s) { window.__lb = s; sec.classList.add('is-3d'); }).catch(function () { sec.classList.add('is-flat'); });
  }, { rootMargin: '300px 0px' }).observe(sec);
})();
