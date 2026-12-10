// Reaction Duel — best of 7 quick-draw against a rival bot. Tap the moment the light turns green.
BG.game({
  title: 'Reaction Duel',
  instructions: 'Wait for GREEN, then tap as fast as you can. Tap too early and you lose the round. First to 4 wins. Faster wins score more.',
  init: function () { var s = { me: 0, bot: 0, round: 0, times: [], phase: 'wait', msg: '' }; this.arm(s); return s; },
  arm: function (s) { s.phase = 'wait'; s.t = BG.rand(1.2, 3.5); s.botTime = BG.rand(0.24, 0.42) - Math.min(0.08, s.round * 0.01); s.go = 0; },
  onDown: function (x, y, s) {
    if (s.phase === 'wait') { s.bot++; s.phase = 'result'; s.msg = 'Too early!'; s.rt = 1.2; BG.sfx(140, 0.2, 'sawtooth', 0.04); return; }
    if (s.phase === 'go') {
      var my = s.go; s.times.push(my);
      if (my < s.botTime) { s.me++; s.msg = 'You win! ' + Math.round(my * 1000) + ' ms'; BG.sfx(990, 0.12, 'sine'); }
      else { s.bot++; s.msg = 'Too slow! Bot: ' + Math.round(s.botTime * 1000) + ' ms'; BG.sfx(200, 0.15); }
      s.phase = 'result'; s.rt = 1.3;
    }
  },
  onKey: function (k, s) { if (k === ' ') this.onDown(0, 0, s); },
  update: function (dt, s) {
    if (s.phase === 'wait') { s.t -= dt; if (s.t <= 0) { s.phase = 'go'; BG.sfx(660, 0.05, 'square'); } }
    else if (s.phase === 'go') { s.go += dt; if (s.go > s.botTime + 0.02) { s.bot++; s.times.push(s.go); s.msg = 'Bot was faster: ' + Math.round(s.botTime * 1000) + ' ms'; s.phase = 'result'; s.rt = 1.3; } }
    else if (s.phase === 'result') {
      s.rt -= dt;
      if (s.rt <= 0) {
        s.round++;
        if (s.me >= 4 || s.bot >= 4) {
          var avg = s.times.length ? s.times.reduce(function (a, b) { return a + b; }, 0) / s.times.length : 1;
          return BG.over(s.me * 500 + Math.max(0, Math.round(1000 - avg * 1000)) + (s.me >= 4 ? 1000 : 0));
        }
        this.arm(s);
      }
    }
  },
  draw: function (c, s) {
    var bg = s.phase === 'go' ? '#15803d' : s.phase === 'wait' ? '#7f1d1d' : '#1e1b4b';
    c.fillStyle = bg; c.fillRect(0, 0, BG.W, BG.H);
    if (!s.phase) return;
    BG.text('You ' + s.me + '  –  ' + s.bot + ' Bot', BG.W / 2, 80, 34, '#fff', 'center', '800');
    BG.text('First to 4', BG.W / 2, 120, 16, 'rgba(255,255,255,.7)');
    if (s.phase === 'wait') BG.text('Wait for green…', BG.W / 2, BG.H / 2, 40, '#fff', 'center', '800');
    if (s.phase === 'go') BG.text('TAP!', BG.W / 2, BG.H / 2, 96, '#fff', 'center', '900');
    if (s.phase === 'result') BG.text(s.msg, BG.W / 2, BG.H / 2, 28, '#fff', 'center', '800');
  },
});
