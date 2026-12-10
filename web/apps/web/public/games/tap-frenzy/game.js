// Tap Frenzy — whack the pop-up targets in 30 seconds. Avoid the bombs! Great party game: pass the phone.
BG.game({
  title: 'Tap Frenzy',
  instructions: 'Tap the glowing targets before they vanish. Gold targets are worth triple. Never tap a bomb! 30 seconds.',
  init: function () { return { time: 30, score: 0, targets: [], spawn: 0.4, hits: 0, misses: 0, pops: [] }; },
  onDown: function (x, y, s) {
    for (var i = s.targets.length - 1; i >= 0; i--) {
      var t = s.targets[i];
      if (BG.dist(x, y, t.x, t.y) < t.r + 6) {
        s.targets.splice(i, 1);
        if (t.bomb) { s.score = Math.max(0, s.score - 50); s.time -= 3; BG.sfx(100, 0.3, 'sawtooth', 0.05); s.pops.push({ x: t.x, y: t.y, txt: '−50', c: BG.theme.bad, l: 0.6 }); }
        else { var pts = (t.gold ? 30 : 10) + Math.round(t.life * 5); s.score += pts; s.hits++; BG.sfx(t.gold ? 1200 : 800, 0.04, 'triangle'); s.pops.push({ x: t.x, y: t.y, txt: '+' + pts, c: t.gold ? BG.theme.warn : '#fff', l: 0.6 }); }
        return;
      }
    }
    s.misses++;
  },
  update: function (dt, s) {
    s.time -= dt; if (s.time <= 0) return BG.over(s.score);
    var speed = 1 + (30 - s.time) / 20;
    s.spawn -= dt; if (s.spawn <= 0) { var r = BG.rand(26, 42); s.targets.push({ x: BG.rand(50, BG.W - 50), y: BG.rand(160, BG.H - 80), r: r, life: 1.6 / speed, max: 1.6 / speed, gold: Math.random() < 0.1, bomb: Math.random() < 0.15 }); s.spawn = BG.rand(0.25, 0.6) / speed; }
    s.targets.forEach(function (t) { t.life -= dt; }); s.targets = s.targets.filter(function (t) { return t.life > 0; });
    s.pops.forEach(function (p) { p.l -= dt; p.y -= 40 * dt; }); s.pops = s.pops.filter(function (p) { return p.l > 0; });
  },
  draw: function (c, s) {
    c.fillStyle = '#170b2e'; c.fillRect(0, 0, BG.W, BG.H);
    if (!s.targets) return;
    BG.text(Math.ceil(Math.max(0, s.time)) + 's', 30, 60, 30, s.time < 6 ? BG.theme.bad : '#fff', 'left', '800');
    BG.text(String(s.score), BG.W - 30, 60, 36, '#fff', 'right', '900');
    s.targets.forEach(function (t) {
      var k = t.life / t.max, r = t.r * (0.6 + 0.4 * Math.min(1, (1 - k) * 6));
      if (t.bomb) { c.fillStyle = '#111'; c.beginPath(); c.arc(t.x, t.y, r, 0, 7); c.fill(); c.strokeStyle = BG.theme.bad; c.lineWidth = 3; c.stroke(); BG.text('✸', t.x, t.y, r, BG.theme.bad); }
      else { c.fillStyle = t.gold ? BG.theme.warn : BG.theme.accent; c.globalAlpha = 0.25; c.beginPath(); c.arc(t.x, t.y, r + 10, 0, 7); c.fill(); c.globalAlpha = 1; c.beginPath(); c.arc(t.x, t.y, r, 0, 7); c.fill(); c.fillStyle = '#fff'; c.beginPath(); c.arc(t.x, t.y, r * 0.35, 0, 7); c.fill(); }
      c.strokeStyle = 'rgba(255,255,255,.6)'; c.lineWidth = 3; c.beginPath(); c.arc(t.x, t.y, t.r + 4, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * k); c.stroke();
    });
    s.pops.forEach(function (p) { c.globalAlpha = p.l / 0.6; BG.text(p.txt, p.x, p.y, 22, p.c, 'center', '800'); c.globalAlpha = 1; });
  },
});
