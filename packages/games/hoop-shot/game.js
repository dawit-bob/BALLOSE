// Hoop Shot — drag back and release to shoot. The hoop moves after 5 baskets. 60 seconds.
BG.game({
  title: 'Hoop Shot',
  instructions: 'Drag back from the ball and release to shoot — like a slingshot. Swishes score extra. 60 seconds on the clock!',
  init: function () { return { time: 60, score: 0, made: 0, ball: this.fresh(), hoop: { x: 300, y: 260, dir: 1 }, msg: '', msgT: 0 }; },
  fresh: function () { return { x: BG.rand(120, 360), y: 650, vx: 0, vy: 0, flying: false, touched: false, scored: false }; },
  onDown: function (x, y, s) { if (!s.ball.flying && BG.dist(x, y, s.ball.x, s.ball.y) < 80) s.drag = { x: x, y: y }; },
  onMove: function (x, y, s) { if (s.drag) s.aim = { x: x, y: y }; },
  onUp: function (x, y, s) {
    if (!s.drag) return; var dx = s.drag.x - x, dy = s.drag.y - y; s.drag = null; s.aim = null;
    if (Math.hypot(dx, dy) < 20) return;
    s.ball.vx = dx * 4.2; s.ball.vy = dy * 4.2; s.ball.flying = true; BG.sfx(300, 0.05, 'triangle');
  },
  update: function (dt, s) {
    s.time -= dt; s.msgT = Math.max(0, s.msgT - dt); if (s.time <= 0) return BG.over(s.score);
    var h = s.hoop; if (s.made >= 5) { h.x += h.dir * (50 + s.made * 6) * dt; if (h.x > 400 || h.x < 80) h.dir *= -1; }
    var b = s.ball; if (!b.flying) return;
    b.vy += 1400 * dt; b.x += b.vx * dt; b.y += b.vy * dt;
    // rim collisions (two rim points)
    [h.x - 42, h.x + 42].forEach(function (rx) { var d = BG.dist(b.x, b.y, rx, h.y); if (d < 20) { var nx = (b.x - rx) / d, ny = (b.y - h.y) / d, dot = b.vx * nx + b.vy * ny; if (dot < 0) { b.vx -= 1.6 * dot * nx; b.vy -= 1.6 * dot * ny; b.touched = true; BG.sfx(180, 0.04); } } });
    // backboard
    if (b.x > h.x + 58 && b.x < h.x + 70 && b.y > h.y - 90 && b.y < h.y + 10) { b.vx = -Math.abs(b.vx) * 0.6; b.touched = true; }
    if (!b.scored && b.vy > 0 && Math.abs(b.x - h.x) < 32 && b.y > h.y && b.y < h.y + 25) {
      b.scored = true; s.made++; var pts = b.touched ? 2 : 3; s.score += pts; s.msg = b.touched ? '+2' : 'SWISH +3'; s.msgT = 0.8; BG.sfx(880, 0.15, 'sine');
    }
    if (b.y > BG.H + 40 || b.x < -40 || b.x > BG.W + 40) s.ball = this.fresh();
  },
  draw: function (c, s) {
    c.fillStyle = '#1c1917'; c.fillRect(0, 0, BG.W, BG.H);
    c.fillStyle = '#92400e'; c.fillRect(0, 700, BG.W, 100); c.strokeStyle = '#fbbf24'; c.lineWidth = 2; c.beginPath(); c.arc(240, 800, 200, Math.PI, 0); c.stroke();
    if (!s.hoop) return;
    var h = s.hoop;
    BG.roundRect(h.x + 58, h.y - 100, 12, 120, 4, '#e5e7eb'); c.fillStyle = 'rgba(255,255,255,.5)'; c.fillRect(h.x + 56, h.y - 60, 2, 40);
    c.strokeStyle = 'rgba(255,255,255,.6)'; c.lineWidth = 2; for (var i = 0; i < 6; i++) { c.beginPath(); c.moveTo(h.x - 40 + i * 16, h.y); c.lineTo(h.x - 26 + i * 10, h.y + 46); c.stroke(); }
    c.strokeStyle = '#f97316'; c.lineWidth = 6; c.beginPath(); c.moveTo(h.x - 44, h.y); c.lineTo(h.x + 44, h.y); c.stroke();
    var b = s.ball;
    if (s.drag && s.aim) { c.strokeStyle = 'rgba(255,255,255,.5)'; c.setLineDash([6, 6]); c.beginPath(); c.moveTo(b.x, b.y); c.lineTo(b.x + (s.drag.x - s.aim.x) * 0.8, b.y + (s.drag.y - s.aim.y) * 0.8); c.stroke(); c.setLineDash([]); }
    c.fillStyle = '#ea580c'; c.beginPath(); c.arc(b.x, b.y, 20, 0, 7); c.fill(); c.strokeStyle = '#431407'; c.lineWidth = 2; c.beginPath(); c.moveTo(b.x - 20, b.y); c.lineTo(b.x + 20, b.y); c.moveTo(b.x, b.y - 20); c.lineTo(b.x, b.y + 20); c.stroke();
    BG.text(Math.ceil(Math.max(0, s.time)) + 's', 24, 40, 26, s.time < 10 ? BG.theme.bad : '#fff', 'left', '800');
    BG.text(String(s.score), BG.W - 24, 40, 34, '#fff', 'right', '800');
    if (s.msgT > 0) BG.text(s.msg, BG.W / 2, 160, 40, BG.theme.warn, 'center', '900');
  },
});
