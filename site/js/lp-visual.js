/* launchpad hero: the picture on the right is static (20.12.2026), only the stats count up. */
/* stats count up once when the first real number lands (Magic UI "Number Ticker" idea, own code) */
(function () {
  'use strict';
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches || !window.MutationObserver) return;
  Array.prototype.forEach.call(document.querySelectorAll('.lp5 [data-stat]'), function (el) {
    var done = false, last = null, stop = false;
    new MutationObserver(function () {
      if (el.textContent === last) return; if (done) { stop = true; return; }
      var m = /^(\$?)([\d,]*\.?\d+)([KMB]?)$/.exec(el.textContent.trim()); if (!m) return;
      done = true;
      var target = parseFloat(m[2].replace(/,/g, '')), dec = (m[2].split('.')[1] || '').length, t0 = performance.now(), D = 1100;
      (function tick(now) {
        if (stop) return;
        var k = Math.min(1, (now - t0) / D), e = 1 - Math.pow(1 - k, 4);
        last = k < 1 ? m[1] + (target * e).toFixed(dec) + m[3] : m[0]; el.textContent = last;
        if (k < 1) requestAnimationFrame(tick);
      })(t0);
    }).observe(el, { childList: true, characterData: true, subtree: true });
  });
})();
