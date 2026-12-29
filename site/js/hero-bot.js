/* svagbot.com home (20.12.2026): the one mascot — white voxel robot, blue square eyes, no glasses.
   window.svagVoxel(el) builds a deep voxel 3D bot into el: sways on its own, turns to the cursor, blinks, nods (flash('happy')).
   Used by the hero (with the "✻ Thinking…" status) and by the launchpad block (js/home-lp.js). */
(function () {
  'use strict';
  var RM = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var Rc = function (x, y, w, h, c) { return '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '"' + (c ? ' class="' + c + '"' : '') + '/>'; };
  var SIL = Rc(25, 82, 8, 21, 'b') + Rc(41, 82, 8, 21, 'b') + Rc(71, 82, 8, 21, 'b') + Rc(87, 82, 8, 21, 'b') + Rc(25, 32, 70, 53.4, 'b') + Rc(58.5, 25, 3, 7.5, 'b') +
    '<g class="arm arm-l">' + Rc(17, 49.5, 8.4, 18, 'b') + '</g><g class="arm arm-r">' + Rc(94.6, 49.5, 8.4, 18, 'b') + '</g><g class="ant">' + Rc(55.5, 17, 9, 8.5, 'b') + '</g>';
  var FACE = '<g class="eyes">' + Rc(32, 48.5, 11.5, 11.5, 'f eye') + Rc(76.5, 48.5, 11.5, 11.5, 'f eye') + '</g>' +
    '<path class="f" d="M40.85 66.5h2.8a.35.35 0 0 1 .35.35V70h5.15a.35.35 0 0 1 .35.35v8.3a.35.35 0 0 1-.35.35h-8.3a.35.35 0 0 1-.35-.35v-11.8a.35.35 0 0 1 .35-.35z"/>' +
    Rc(50.5, 70, 9, 9, 'f') + Rc(60.5, 70, 9, 9, 'f') + Rc(70.5, 70, 9, 9, 'f');
  window.svagVoxel = function (botEl) {
    var html = '<div class="vbox">', N = 26;
    for (var i = N - 1; i >= 0; i--) {
      var cls = i === 0 ? 'vx-front' : (i === N - 1 ? 'vx-back' : 'vx-side');
      html += '<svg viewBox="0 0 120 120" class="' + cls + '" style="transform:translateZ(' + (-i * 2.2) + 'px)">' + SIL + (i === 0 ? FACE : '') + '</svg>';
    }
    botEl.innerHTML = html + '</div>';
    var vbox = botEl.querySelector('.vbox'), eyes = botEl.querySelector('.eyes'), tgx = 0, tgy = 0, tx = 0, ty = 0, lastMove = 0;
    window.addEventListener('pointermove', function (e) {
      var b = botEl.getBoundingClientRect(); if (b.bottom < 0 || b.top > innerHeight) return;
      tgx = Math.max(-1, Math.min(1, (e.clientX - b.left - b.width / 2) / (innerWidth / 2) * 1.6));
      tgy = Math.max(-1, Math.min(1, (e.clientY - b.top - b.height / 2) / (innerHeight / 2) * 1.6));
      lastMove = Date.now();
      eyes.setAttribute('transform', 'translate(' + (tgx * 3.5).toFixed(2) + ' ' + (tgy * 2.5).toFixed(2) + ')');
    }, { passive: true });
    function flash(c, ms) { botEl.classList.remove(c); void botEl.offsetWidth; botEl.classList.add(c); setTimeout(function () { botEl.classList.remove(c); }, ms); }
    botEl.addEventListener('click', function () { flash('happy', 700); });
    if (!RM) {
      (function bl() { setTimeout(function () { flash('blink', 140); bl(); }, 2200 + Math.random() * 2600); })();
      var vis = true;
      new IntersectionObserver(function (es) { vis = es[0].isIntersecting; }).observe(botEl);
      (function frame(now) {
        if (vis) {
          var idle = Date.now() - lastMove > 1800, sway = Math.sin(now / 1700) * 24;
          tx += ((idle ? sway : tgx * 28) - tx) * .05; ty += ((idle ? -5 + Math.sin(now / 2300) * 4 : tgy * -14) - ty) * .05;
          vbox.style.transform = 'rotateY(' + tx.toFixed(2) + 'deg) rotateX(' + ty.toFixed(2) + 'deg)';
        }
        requestAnimationFrame(frame);
      })(0);
    }
    return { flash: flash };
  };

  var side = document.querySelector('[data-hero-side]'); if (!side) return;
  var hero = window.svagVoxel(side.querySelector('[data-vbot]'));
  document.querySelectorAll('.h-ca-btn[data-copy]').forEach(function (b) {
    b.addEventListener('click', function () {
      var done = function () { b.textContent = 'copied ✓'; b.classList.add('ok'); hero.flash('happy', 700); setTimeout(function () { b.textContent = 'copy'; b.classList.remove('ok'); }, 1500); };
      if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(b.getAttribute('data-copy')).then(done, function () {});
    });
  });
  var status = side.querySelector('[data-status]'), sIcon = status.querySelector('i'), sText = status.querySelector('span');
  var SPIN = ['·', '✢', '✳', '✶', '✻', '✽', '✻', '✶', '✳', '✢'], si = 0;
  var VERBS = ['Syncing…', 'Thinking…', 'Launching tokens…', 'Claiming revenue…', 'Buyback & burn…', 'Paying holders in ANTc…', 'Signing tx…', 'Watching Base…'], vi = 0;
  if (RM) return;
  setInterval(function () { sIcon.textContent = SPIN[si++ % SPIN.length]; }, 120);
  setInterval(function () { sText.textContent = VERBS[++vi % VERBS.length]; if (vi % 3 === 0) hero.flash('happy', 600); }, 2600);
})();
