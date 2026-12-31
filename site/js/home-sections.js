/* Home (31.12.2026): starts the 3D scenes of the story and the fake check when they are near. Without WebGL the sections keep their text. */
(function () {
  'use strict';
  function near(el, go) { if (el) new IntersectionObserver(function (es, io) { if (es.some(function (e) { return e.isIntersecting; })) { io.disconnect(); go(); } }, { rootMargin: '400px 0px' }).observe(el); }
  var story = document.getElementById('story'), check = document.getElementById('check'), bot = check && check.querySelector('.check-bot');
  near(story, function () { var pin = story.querySelector('.st3-pin'); import('/js/story-scene.js').then(function (m) { return m.startScene(pin, story.querySelector('.st3-stage'), story); }).then(function (s) { window.__st = s; story.classList.add('is-3d'); }).catch(function () {}); });
  near(check, function () { import('/js/check-scene.js').then(function (m) { return m.startScene(check, bot); }).then(function (s) {
    window.__ck = s; check.classList.add('is-3d'); var was = '';
    new MutationObserver(function () { var v = bot.classList.contains('ok') ? 'ok' : bot.classList.contains('bad') ? 'bad' : ''; if (v !== was) { was = v; s.set(v); } }).observe(bot, { attributes: true, attributeFilter: ['class'] });
  }).catch(function () {}); });
})();
