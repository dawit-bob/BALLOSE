// Sky Hopper — tap to flap through the gaps.
BG.game({
  title: 'Sky Hopper',
  instructions: 'Tap, click or press Space to flap. Fly through the gaps between the towers.',
  init: function () {
    return { y: 380, vy: 0, pipes: [], t: 0, score: 0, spawn: 0, clouds: [0, 1, 2, 3].map(function (i) { return { x: i * 140, y: BG.rand(60, 300), s: BG.rand(0.6, 1.2) }; }) };
  },
  flap: function (s) { s.vy = -430; BG.sfx(520, 0.06, 'triangle'); },
  onDown: function (x, y, s) { this.flap(s); },
  onKey: function (k, s) { if (k === ' ' || k === 'ArrowUp') this.flap(s); },
  update: function (dt, s) {
    s.t += dt; s.vy += 1250 * dt; s.y += s.vy * dt;
    var speed = 170 + Math.min(140, s.score * 4);
    s.spawn -= dt;
    if (s.spawn <= 0) {
      var gap = Math.max(150, 210 - s.score * 2);
      s.pipes.push({ x: BG.W + 40, top: BG.rand(120, BG.H - 220 - gap), gap: gap, passed: false });
      s.spawn = 1.55;
    }
    s.clouds.forEach(function (c) { c.x -= speed * 0.2 * c.s * dt; if (c.x < -120) { c.x = BG.W + 60; c.y = BG.rand(60, 300); } });
    for (var i = s.pipes.length - 1; i >= 0; i--) {
      var p = s.pipes[i]; p.x -= speed * dt;
      if (!p.passed && p.x + 30 < 120) { p.passed = true; s.score++; BG.sfx(880, 0.05, 'square'); }
      if (p.x < -80) s.pipes.splice(i, 1);
      if (p.x < 120 + 18 && p.x + 64 > 120 - 18 && (s.y - 16 < p.top || s.y + 16 > p.top + p.gap)) return BG.over(s.score);
    }
    if (s.y > BG.H - 70 || s.y < -40) BG.over(s.score);
  },
  draw: function (c, s) {
    var g = c.createLinearGradient(0, 0, 0, BG.H); g.addColorStop(0, '#3b2f8f'); g.addColorStop(1, '#f472b6');
    c.fillStyle = g; c.fillRect(0, 0, BG.W, BG.H);
    c.fillStyle = 'rgba(255,255,255,.25)';
    (s.clouds || []).forEach(function (cl) { c.beginPath(); c.ellipse(cl.x, cl.y, 50 * cl.s, 18 * cl.s, 0, 0, 7); c.fill(); });
    (s.pipes || []).forEach(function (p) {
      BG.roundRect(p.x, -10, 64, p.top + 10, 10, '#22d3ee');
      BG.roundRect(p.x, p.top + p.gap, 64, BG.H, 10, '#22d3ee');
      c.fillStyle = 'rgba(0,0,0,.15)'; c.fillRect(p.x + 46, 0, 18, p.top); c.fillRect(p.x + 46, p.top + p.gap, 18, BG.H);
    });
    c.fillStyle = '#1e1b4b'; c.fillRect(0, BG.H - 70, BG.W, 70);
    c.save(); c.translate(120, s.y || 380); c.rotate(BG.clamp((s.vy || 0) / 900, -0.5, 0.9));
    c.fillStyle = BG.theme.warn; c.beginPath(); c.arc(0, 0, 18, 0, 7); c.fill();
    c.fillStyle = '#fff'; c.beginPath(); c.arc(7, -5, 6, 0, 7); c.fill();
    c.fillStyle = '#111'; c.beginPath(); c.arc(9, -5, 3, 0, 7); c.fill();
    c.fillStyle = '#fb923c'; c.beginPath(); c.moveTo(16, 0); c.lineTo(28, 4); c.lineTo(16, 8); c.fill();
    c.restore();
    BG.text(String(s.score || 0), BG.W / 2, 70, 54, '#fff', 'center', '800');
  },
  drawBackground: function (c) { var g = c.createLinearGradient(0, 0, 0, BG.H); g.addColorStop(0, '#3b2f8f'); g.addColorStop(1, '#f472b6'); c.fillStyle = g; c.fillRect(0, 0, BG.W, BG.H); },
});
