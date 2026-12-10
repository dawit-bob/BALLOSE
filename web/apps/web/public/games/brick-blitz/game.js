// Brick Blitz — classic paddle-and-ball brick breaker with levels.
BG.game({
  title: 'Brick Blitz',
  instructions: 'Move the paddle with your finger, mouse or arrow keys. Break every brick. You have 3 lives.',
  init: function () { var s = { px: 240, score: 0, lives: 3, level: 1 }; this.setup(s); return s; },
  setup: function (s) {
    s.bricks = []; var cols = 8, rows = Math.min(4 + s.level, 9);
    var colors = ['#f87171', '#fb923c', '#fbbf24', '#34d399', '#22d3ee', '#818cf8', '#c084fc', '#f472b6', '#a3e635'];
    for (var r = 0; r < rows; r++) for (var c = 0; c < cols; c++) s.bricks.push({ x: 20 + c * 55, y: 110 + r * 28, w: 50, h: 22, hp: r < s.level - 1 ? 2 : 1, color: colors[r % colors.length] });
    this.resetBall(s);
  },
  resetBall: function (s) { s.bx = s.px; s.by = 660; var sp = 330 + s.level * 30; var a = BG.rand(-0.6, 0.6) - Math.PI / 2; s.vx = Math.cos(a) * sp; s.vy = Math.sin(a) * sp; s.stuck = 1.0; },
  onMove: function (x, y, s) { s.px = BG.clamp(x, 50, BG.W - 50); },
  onDown: function (x, y, s) { s.px = BG.clamp(x, 50, BG.W - 50); },
  update: function (dt, s) {
    if (BG.keys.ArrowLeft) s.px -= 520 * dt; if (BG.keys.ArrowRight) s.px += 520 * dt;
    s.px = BG.clamp(s.px, 50, BG.W - 50);
    if (s.stuck > 0) { s.stuck -= dt; s.bx = s.px; return; }
    s.bx += s.vx * dt; s.by += s.vy * dt;
    if (s.bx < 8 || s.bx > BG.W - 8) { s.vx *= -1; s.bx = BG.clamp(s.bx, 8, BG.W - 8); BG.sfx(300, 0.03); }
    if (s.by < 60) { s.vy = Math.abs(s.vy); BG.sfx(300, 0.03); }
    if (s.vy > 0 && s.by > 684 && s.by < 704 && Math.abs(s.bx - s.px) < 58) {
      var off = (s.bx - s.px) / 58; var sp = Math.hypot(s.vx, s.vy) * 1.01;
      var ang = -Math.PI / 2 + off * 1.05; s.vx = Math.cos(ang) * sp; s.vy = Math.sin(ang) * sp; BG.sfx(440, 0.04, 'triangle');
    }
    for (var i = s.bricks.length - 1; i >= 0; i--) {
      var b = s.bricks[i];
      if (s.bx > b.x - 8 && s.bx < b.x + b.w + 8 && s.by > b.y - 8 && s.by < b.y + b.h + 8) {
        var overlapX = Math.min(s.bx - (b.x - 8), b.x + b.w + 8 - s.bx), overlapY = Math.min(s.by - (b.y - 8), b.y + b.h + 8 - s.by);
        if (overlapX < overlapY) s.vx *= -1; else s.vy *= -1;
        b.hp--; if (b.hp <= 0) { s.bricks.splice(i, 1); s.score += 10 * s.level; } else s.score += 2;
        BG.sfx(600 + Math.random() * 200, 0.04); break;
      }
    }
    if (!s.bricks.length) { s.level++; s.score += 100; this.setup(s); BG.sfx(990, 0.2, 'triangle'); }
    if (s.by > BG.H + 20) { s.lives--; if (s.lives <= 0) return BG.over(s.score); this.resetBall(s); }
  },
  draw: function (c, s) {
    c.fillStyle = '#0b0a1c'; c.fillRect(0, 0, BG.W, BG.H);
    (s.bricks || []).forEach(function (b) { BG.roundRect(b.x, b.y, b.w, b.h, 6, b.hp > 1 ? '#e5e7eb' : b.color); });
    BG.roundRect(s.px - 55, 690, 110, 16, 8, BG.theme.primary);
    c.fillStyle = '#fff'; c.beginPath(); c.arc(s.bx || 240, s.by || 660, 8, 0, 7); c.fill();
    BG.text('Score ' + (s.score || 0), 20, 30, 20, '#fff', 'left');
    BG.text('Level ' + (s.level || 1), BG.W / 2, 30, 20, BG.theme.accent);
    BG.text('♥'.repeat(Math.max(0, s.lives || 0)), BG.W - 20, 30, 22, BG.theme.bad, 'right');
  },
});
