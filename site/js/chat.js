/* svagbot chat (preview): plays example replies with action cards. Later: same agent as on X, behind sign in with X. */
(function () {
  'use strict';
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var log = $('[data-chat-log]'); if (!log) return;
  var RM = window.matchMedia('(prefers-reduced-motion: reduce)').matches, busy = false;

  function esc(t) { return t.replace(/[&<>]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]; }); }
  function fmt(t) { return esc(t).replace(/(\$[A-Z0-9]{2,10})/g, '<b class="ch-tk">$1</b>').replace(/(0x[0-9a-fA-F]{4})[0-9a-fA-F]{32}([0-9a-fA-F]{4})/g, '<code>$1…$2</code>').replace(/\n/g, '<br>'); }
  function msg(who, html) {
    var el = document.createElement('div'); el.className = 'ch-msg is-' + who;
    el.innerHTML = (who === 'bot' ? '<span class="ch-av"><span class="bot" data-bot="white boss"></span></span>' : '') + '<div class="ch-bub">' + html + '</div>';
    log.appendChild(el); var b = el.querySelector('.bot'); if (b && window.svagRobot) b.innerHTML = window.svagRobot(true);
    requestAnimationFrame(function () { el.classList.add('in'); }); log.scrollTop = log.scrollHeight; return el;
  }
  var wait = function (ms) { return new Promise(function (r) { setTimeout(r, RM ? 0 : ms); }); };

  var SCRIPTS = [
    { re: /holders?.*(rewards?|%)|(rewards?|%).*holders?/i, reply: 'nice, a token that pays its holders. here is the setup:', card: function () { return '<div class="ac"><div class="ac-tok"><img src="img/demo-frog.png" alt=""><div><b>Pickaxe Frog</b><span>$PICKS · paired with ETH · o1 · Base</span></div></div>' +
        '<div class="ac-split"><i style="--w:50%;--c:#B6F569">you 50%</i><i style="--w:30%;--c:#FFD12F">holders 30%</i><i style="--w:20%;--c:#FC401F">burn 20%</i></div>' +
        '<ul class="ac-list"><li><span>tax</span><b>3% on buys and sells</b></li><li><span>holders earn</span><b>ETH, if they hold 10K+ $PICKS</b></li><li><span>from</span><b>your wallet 0x4a85…</b></li></ul>' + act('launch it'); },
      steps: ['drawing the picture', 'creating the token on o1', 'waiting for Base'], done: 'Pickaxe Frog $PICKS is live on Base\nholders earn ETH from every trade and claim on its page\nCA: 0x7a3f…c41e' },
    { re: /my rewards|holder rewards|claim.*rewards/i, reply: 'you hold 2 tokens that pay holders. waiting for you:', card: function () { return '<div class="ac"><ul class="ac-list"><li><span>$PICKS</span><b>0.0031 ETH</b></li><li><span>$DOGEFI</span><b>0.0007 ETH</b></li></ul>' + act('claim both'); },
      steps: ['claiming $PICKS rewards', 'claiming $DOGEFI rewards'], done: 'claimed 0.0038 ETH of holder rewards to your wallet' },
    { re: /launch/i, reply: 'got it. here is what i will launch from your wallet:', card: function () { return '<div class="ac"><div class="ac-tok"><img src="img/demo-wojak.png" alt=""><div><b>Moon Plunger</b><span>$PLUNGE · paired with ETH · o1 · Base</span></div></div>' +
        '<ul class="ac-list"><li><span>tax</span><b>1.5% · all fees to you</b></li><li><span>picture</span><b>drawn by me</b></li><li><span>from</span><b>your wallet 0x4a85…</b></li><li><span>gas</span><b>~0.0004 ETH</b></li></ul>' + act('launch it'); },
      steps: ['uploading the picture', 'creating the token on o1', 'waiting for Base'], done: 'Moon Plunger $PLUNGE is live on Base\nCA: 0x7b21…9e0c' },
    { re: /claim/i, reply: 'you have fees waiting. plan:', card: function () { return '<div class="ac"><ul class="ac-list"><li><span>1 · claim</span><b>0.0409 ETH</b></li><li><span>2 · send half</span><b>0.02045 ETH → 0x19aa…ba58</b></li></ul>' + act('claim and send'); },
      steps: ['claiming fees', 'sending 0.02045 ETH'], done: 'done. claimed 0.0409 ETH, sent 0.02045 ETH to 0x19aa…ba58' },
    { re: /swap|buy/i, reply: 'best route i found:', card: function () { return '<div class="ac"><div class="ac-swap"><div><span>you pay</span><b>0.01 ETH</b></div><i>→</i><div><span>you get ~</span><b>458K $SVAG</b></div></div><ul class="ac-list"><li><span>route</span><b>KyberSwap · 3% max slippage</b></li></ul>' + act('swap'); },
      steps: ['approving', 'swapping'], done: 'swapped 0.01 ETH → 461,203 $SVAG' },
    { re: /burn/i, reply: 'burning means sending to 0x…dEaD. it can not be undone.', card: function () { return '<div class="ac"><ul class="ac-list"><li><span>burn</span><b>1,000,000 $PLUNGE</b></li><li><span>to</span><b>0x000…dEaD</b></li></ul>' + act('burn it', true); },
      steps: ['sending to 0x…dEaD'], done: 'burned 1,000,000 $PLUNGE. gone for good' },
    { re: /.*/, reply: 'your wallet 0x4a85…: 0.0021 ETH · 461,203 $SVAG · 1,240,000 $PLUNGE\nfees waiting: 0.0409 ETH. want me to claim them?' }
  ];
  function act(label, red) { return '<button class="ac-go' + (red ? ' red' : '') + '" type="button">' + label + '</button><span class="ac-fine mono">preview · nothing is sent</span></div>'; }

  function run(text) {
    if (busy) return; busy = true;
    var s = SCRIPTS.filter(function (x) { return x.re.test(text); })[0];
    msg('me', fmt(text));
    wait(500).then(function () {
      var t = msg('bot', '<span class="xd-dots"><i></i><i></i><i></i></span>');
      return wait(1300).then(function () {
        var bub = t.querySelector('.ch-bub'); bub.innerHTML = fmt(s.reply) + (s.card ? s.card() : ''); log.scrollTop = log.scrollHeight;
        var go = bub.querySelector('.ac-go'); if (!go) { busy = false; return; }
        busy = false;
        go.addEventListener('click', function () {
          go.disabled = true; go.textContent = 'working…';
          var ul = document.createElement('ol'); ul.className = 'ac-steps'; go.parentNode.appendChild(ul);
          s.steps.reduce(function (p, st) {
            return p.then(function () { var li = document.createElement('li'); li.textContent = st; ul.appendChild(li); log.scrollTop = log.scrollHeight; return wait(900).then(function () { li.classList.add('ok'); }); });
          }, Promise.resolve()).then(function () {
            go.textContent = 'done ✓'; go.classList.add('ok');
            msg('bot', fmt(s.done) + '<div class="ac-tx"><a href="#" onclick="return false">basescan ↗</a><span class="mono">example tx</span></div>');
          });
        });
      });
    });
  }

  $$('[data-ask]').forEach(function (b) { b.addEventListener('click', function () { run(b.getAttribute('data-ask')); }); });
  msg('bot', fmt('gm. i am the same agent you tag on X as @svag_bot.\nhere i can launch tokens for you and move money in your own wallet: claim fees, swap, send, burn. every money move waits for your confirm.\ntap an example on the left to see how it works.'));
})();
