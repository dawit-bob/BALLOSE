// Neon Stack — drop sliding blocks to build the tallest tower. Overhang gets sliced off.
BG.game({
  title: 'Neon Stack',
  instructions: 'Tap or press Space to drop the moving block. Line it up perfectly to keep it wide.',
  init: function () { return { blocks: [{ x: 140, w: 200 }], cur: { x: 0, w: 200, dir: 1 }, speed: 220, score: 0, cam: 0, perfect: 0, falling: [] }; },
  drop: function (s) {
    var top = s.blocks[s.blocks.length - 1], c = s.cur;
    var l = Math.max(top.x, c.x), r = Math.min(top.x + top.w, c.x + c.w), w = r - l;
    if (w <= 0) return BG.over(s.score);
    if (Math.abs(c.x - top.x) < 5) { l = top.x; w = top.w; s.perfect++; BG.sfx(700 + s.perfect * 60, 0.1, 'triangle'); if (s.perfect >= 3) { w = Math.min(240, w + 10); l = Math.max(0, l - 5); } }
    else { s.perfect = 0; BG.sfx(400, 0.06); s.falling.push({ x: c.x < top.x ? c.x : r, w: c.w - w, y: 0, vy: 0, lvl: s.blocks.length }); }
    s.blocks.push({ x: l, w: w }); s.score++;
    s.speed = Math.min(520, 220 + s.score * 9);
    s.cur = { x: s.score % 2 ? BG.W - w : 0, w: w, dir: s.score % 2 ? -1 : 1 };
  },
  onDown: function (x, y, s) { this.drop(s); },
  onKey: function (k, s) { if (k === ' ') this.drop(s); },
  update: function (dt, s) {
    s.cur.x += s.cur.dir * s.speed * dt;
    if (s.cur.x + s.cur.w > BG.W) { s.cur.x = BG.W - s.cur.w; s.cur.dir = -1; } if (s.cur.x < 0) { s.cur.x = 0; s.cur.dir = 1; }
    var target = Math.max(0, (s.blocks.length - 10) * 34); s.cam += (target - s.cam) * Math.min(1, dt * 5);
    s.falling.forEach(function (f) { f.vy += 1200 * dt; f.y += f.vy * dt; }); s.falling = s.falling.filter(function (f) { return f.y < 900; });
  },
  draw: function (c, s) {
    var g = c.createLinearGradient(0, 0, 0, BG.H); g.addColorStop(0, '#0f0726'); g.addColorStop(1, '#2a0b4a'); c.fillStyle = g; c.fillRect(0, 0, BG.W, BG.H);
    if (!s.blocks) return;
    var base = BG.H - 80 + s.cam;
    function col(i) { return 'hsl(' + ((i * 14 + 260) % 360) + ',85%,62%)'; }
    s.blocks.forEach(function (b, i) { var y = base - i * 34; if (y < -40 || y > BG.H + 40) return; BG.roundRect(b.x, y, b.w, 32, 4, col(i)); });
    s.falling.forEach(function (f) { BG.roundRect(f.x, base - f.lvl * 34 + f.y, f.w, 32, 4, 'rgba(255,255,255,.35)'); });
    BG.roundRect(s.cur.x, base - s.blocks.length * 34, s.cur.w, 32, 4, col(s.blocks.length));
    BG.text(String(s.score), BG.W / 2, 90, 64, '#fff', 'center', '800');
    if (s.perfect >= 2) BG.text('Perfect x' + s.perfect, BG.W / 2, 140, 20, BG.theme.accent);
  },
});
