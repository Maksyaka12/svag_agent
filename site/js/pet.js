/* svagbot page mascot (23.12.2026): your svagbot sits on the window. Not connected → asleep, connect X wakes him up.
   Connected → awake, working on his laptop. Looks after the cursor, hops on a tap. Reads the page status only. */
(function () {
  'use strict';
  var pet = document.querySelector('[data-pet]'), st = document.querySelector('[data-cab-status]'); if (!pet || !st) return;
  var RM = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var say = pet.querySelector('[data-pet-say]'), hit = pet.querySelector('[data-pet-hit]'), signin = document.querySelector('[data-cab-signin]');
  var top = pet.querySelector('.r-top');
  if (top) top.insertAdjacentHTML('afterend', '<g class="pet-lap"><rect x="34" y="81" width="52" height="25" rx="2.5" fill="#9DBDFF"/><rect x="29" y="105" width="62" height="4.5" rx="1.5" fill="#5C86EE"/><rect class="pet-led" x="55.5" y="89" width="9" height="9" rx=".5" fill="#0A1650"/></g>');
  var on = null, i = 0;
  function lines() { var u = (st.textContent.match(/@\S+/) || [''])[0]; return [u ? 'gm ' + u : 'gm', 'tag me on X, i do the rest', 'on it']; }
  function paint() {
    var now = st.classList.contains('on'); if (now === on) return; on = now; i = 0;
    pet.classList.toggle('awake', on); say.textContent = on ? lines()[0] : 'connect X to wake me up';
  }
  new MutationObserver(paint).observe(st, { attributes: true, childList: true }); paint();
  function stir(v) { if (!on) pet.classList.toggle('stir', v); }
  [signin, hit].forEach(function (b) { if (!b) return; b.addEventListener('pointerenter', function () { stir(true); }); b.addEventListener('pointerleave', function () { stir(false); }); });
  hit.addEventListener('click', function () {
    pet.classList.remove('hop'); void pet.offsetWidth; pet.classList.add('hop');
    if (on) { var l = lines(); i = (i + 1) % l.length; say.textContent = l[i]; } else if (signin) signin.click();
  });
  if (!RM) window.addEventListener('pointermove', function (e) {
    var b = pet.getBoundingClientRect(), dx = e.clientX - (b.left + b.width / 2), dy = e.clientY - (b.top + b.height / 2), d = Math.hypot(dx, dy) || 1;
    pet.style.setProperty('--ex', (dx / d * 4).toFixed(1) + 'px'); pet.style.setProperty('--ey', (dy / d * 3).toFixed(1) + 'px');
  }, { passive: true });
})();
