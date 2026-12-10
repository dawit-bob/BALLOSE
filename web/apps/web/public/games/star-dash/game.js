// Star Dash — endless runner: jump obstacles, double-jump, collect stars.
BG.game({
  title: 'Star Dash',
  instructions: 'Tap or press Space to jump — tap again in the air to double-jump. Collect stars, avoid spikes.',
  width: 800, height: 450,
  init: function () { return { y: 0, vy: 0, jumps: 0, obs: [], stars: [], dist: 0, score: 0, spawn: 1, speed: 320, t: 0 }; },
  jump: function (s) { if (s.jumps < 2) { s.vy = s.jumps ? 560 : 640; s.jumps++; BG.sfx(s.jumps === 1 ? 500 : 700, 0.07, 'triangle'); } },
  onDown: function (x, y, s) { this.jump(s); },
  onKey: function (k, s) { if (k === ' ' || k === 'ArrowUp') this.jump(s); },
  update: function (dt, s) {
    s.t += dt; s.speed = 320 + s.t * 8; s.dist += s.speed * dt;
    s.vy -= 1800 * dt; s.y += s.vy * dt; if (s.y <= 0) { s.y = 0; s.vy = 0; s.jumps = 0; }
    s.spawn -= dt;
    if (s.spawn <= 0) {
      var kind = Math.random() < 0.25 && s.t > 10 ? 'bird' : 'spike';
      s.obs.push({ x: BG.W + 20, w: kind === 'spike' ? BG.randInt(1, 3) * 26 : 40, kind: kind, h: kind === 'bird' ? BG.rand(70, 110) : 0 });
      if (Math.random() < 0.6) for (var i = 0; i < 4; i++) s.stars.push({ x: BG.W + 200 + i * 40, h: BG.rand(30, 160) });
      s.spawn = BG.rand(0.9, 1.6) * 320 / s.speed + 0.35;
    }
    var px = 120, py = s.y;
    s.obs.forEach(function (o) { o.x -= s.speed * dt; });
    for (var i2 = 0; i2 < s.obs.length; i2++) {
      var o = s.obs[i2];
      if (o.kind === 'spike' && px + 18 > o.x + 6 && px - 18 < o.x + o.w - 6 && py < 26) return BG.over(Math.floor(s.dist / 10) + s.score);
      if (o.kind === 'bird' && Math.abs(px - (o.x + 20)) < 30 && Math.abs(py + 22 - o.h) < 26) return BG.over(Math.floor(s.dist / 10) + s.score);
    }
    s.obs = s.obs.filter(function (o) { return o.x > -100; });
    s.stars.forEach(function (st) { st.x -= s.speed * dt; if (!st.got && Math.abs(st.x - px) < 24 && Math.abs(st.h - (py + 22)) < 30) { st.got = true; s.score += 10; BG.sfx(1100, 0.05, 'sine'); } });
    s.stars = s.stars.filter(function (st) { return st.x > -20 && !st.got; });
  },
  draw: function (c, s) {
    var g = c.createLinearGradient(0, 0, 0, BG.H); g.addColorStop(0, '#1e1b4b'); g.addColorStop(1, '#7c3aed'); c.fillStyle = g; c.fillRect(0, 0, BG.W, BG.H);
    var ground = BG.H - 70;
    c.fillStyle = 'rgba(255,255,255,.08)'; for (var i = 0; i < 6; i++) { var mx = ((i * 200 - (s.dist || 0) * 0.2) % 1200 + 1200) % 1200 - 200; c.beginPath(); c.moveTo(mx, ground); c.lineTo(mx + 120, ground - 140); c.lineTo(mx + 240, ground); c.fill(); }
    c.fillStyle = '#0f0a2e'; c.fillRect(0, ground, BG.W, 70);
    c.fillStyle = BG.theme.accent; c.fillRect(0, ground, BG.W, 3);
    (s.obs || []).forEach(function (o) {
      if (o.kind === 'spike') { c.fillStyle = BG.theme.bad; for (var k = 0; k < o.w / 26; k++) { c.beginPath(); c.moveTo(o.x + k * 26, ground); c.lineTo(o.x + k * 26 + 13, ground - 30); c.lineTo(o.x + k * 26 + 26, ground); c.fill(); } }
      else { c.fillStyle = '#f97316'; c.beginPath(); c.ellipse(o.x + 20, ground - o.h, 20, 10, 0, 0, 7); c.fill(); c.fillRect(o.x + 10, ground - o.h - 14 + Math.sin((s.t || 0) * 20) * 6, 20, 4); }
    });
    c.fillStyle = BG.theme.warn; (s.stars || []).forEach(function (st) { c.save(); c.translate(st.x, ground - st.h); c.rotate((s.t || 0) * 3); c.beginPath(); for (var a = 0; a < 10; a++) { var r = a % 2 ? 5 : 11; c.lineTo(Math.cos(a * 0.628) * r, Math.sin(a * 0.628) * r); } c.fill(); c.restore(); });
    var py = ground - (s.y || 0);
    BG.roundRect(102, py - 44, 36, 44, 10, BG.theme.primary);
    c.fillStyle = '#fff'; c.fillRect(124, py - 36, 8, 8);
    BG.text(String(Math.floor((s.dist || 0) / 10) + (s.score || 0)), BG.W - 24, 34, 30, '#fff', 'right', '800');
  },
});
