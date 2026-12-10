// Astro Drift — steer your ship, auto-fire, dodge and blast meteors.
BG.game({
  title: 'Astro Drift',
  instructions: 'Drag or use arrow keys to steer. Your ship fires automatically. Grab blue orbs for shields.',
  init: function () {
    return { x: 240, y: 680, tx: 240, ty: 680, bullets: [], rocks: [], orbs: [], parts: [], score: 0, t: 0, fire: 0, spawn: 0, shield: 0, stars: Array.from({ length: 60 }, function () { return { x: BG.rand(0, 480), y: BG.rand(0, 800), v: BG.rand(30, 120) }; }) };
  },
  onDown: function (x, y, s) { s.tx = x; s.ty = y - 60; },
  onMove: function (x, y, s) { s.tx = x; s.ty = y - 60; },
  update: function (dt, s) {
    s.t += dt;
    if (BG.keys.ArrowLeft) s.tx = s.x - 300; if (BG.keys.ArrowRight) s.tx = s.x + 300;
    if (BG.keys.ArrowUp) s.ty = s.y - 300; if (BG.keys.ArrowDown) s.ty = s.y + 300;
    s.x += BG.clamp(s.tx - s.x, -500 * dt, 500 * dt); s.y += BG.clamp(s.ty - s.y, -500 * dt, 500 * dt);
    s.x = BG.clamp(s.x, 20, BG.W - 20); s.y = BG.clamp(s.y, 200, BG.H - 30);
    s.stars.forEach(function (st) { st.y += st.v * dt; if (st.y > BG.H) { st.y = 0; st.x = BG.rand(0, BG.W); } });
    s.fire -= dt; if (s.fire <= 0) { s.bullets.push({ x: s.x, y: s.y - 20 }); s.fire = 0.18; BG.sfx(1200, 0.02, 'square', 0.02); }
    s.bullets.forEach(function (b) { b.y -= 700 * dt; }); s.bullets = s.bullets.filter(function (b) { return b.y > -10; });
    var diff = 1 + s.t / 30;
    s.spawn -= dt; if (s.spawn <= 0) { var r = BG.rand(14, 34); s.rocks.push({ x: BG.rand(20, BG.W - 20), y: -40, r: r, hp: Math.ceil(r / 12), vy: BG.rand(90, 170) * diff, vx: BG.rand(-40, 40), rot: 0 }); s.spawn = BG.rand(0.35, 0.8) / diff; if (Math.random() < 0.05) s.orbs.push({ x: BG.rand(30, BG.W - 30), y: -20 }); }
    s.orbs.forEach(function (o) { o.y += 120 * dt; });
    s.orbs = s.orbs.filter(function (o) { if (BG.dist(o.x, o.y, s.x, s.y) < 30) { s.shield = 5; BG.sfx(700, 0.15, 'sine'); return false; } return o.y < BG.H + 20; });
    s.shield = Math.max(0, s.shield - dt);
    for (var i = s.rocks.length - 1; i >= 0; i--) {
      var rk = s.rocks[i]; rk.y += rk.vy * dt; rk.x += rk.vx * dt; rk.rot += dt;
      for (var j = s.bullets.length - 1; j >= 0; j--) {
        if (BG.dist(rk.x, rk.y, s.bullets[j].x, s.bullets[j].y) < rk.r) { s.bullets.splice(j, 1); rk.hp--; if (rk.hp <= 0) { s.score += Math.round(rk.r); for (var k = 0; k < 8; k++) s.parts.push({ x: rk.x, y: rk.y, vx: BG.rand(-150, 150), vy: BG.rand(-150, 150), l: 0.5 }); BG.sfx(180, 0.08, 'sawtooth', 0.03); rk.dead = true; } break; }
      }
      if (!rk.dead && BG.dist(rk.x, rk.y, s.x, s.y) < rk.r + 14) { if (s.shield > 0) { rk.dead = true; s.score += 5; } else return BG.over(s.score + Math.floor(s.t * 2)); }
      if (rk.dead || rk.y > BG.H + 50) s.rocks.splice(i, 1);
    }
    s.parts.forEach(function (p) { p.x += p.vx * dt; p.y += p.vy * dt; p.l -= dt; }); s.parts = s.parts.filter(function (p) { return p.l > 0; });
  },
  draw: function (c, s) {
    c.fillStyle = '#050314'; c.fillRect(0, 0, BG.W, BG.H);
    c.fillStyle = 'rgba(255,255,255,.7)'; (s.stars || []).forEach(function (st) { c.fillRect(st.x, st.y, 2, 2); });
    c.fillStyle = BG.theme.accent; (s.bullets || []).forEach(function (b) { c.fillRect(b.x - 2, b.y - 8, 4, 12); });
    (s.rocks || []).forEach(function (r) { c.save(); c.translate(r.x, r.y); c.rotate(r.rot); c.fillStyle = '#8b7355'; c.beginPath(); for (var a = 0; a < 8; a++) { var rr = r.r * (0.8 + ((a * 37) % 5) / 20); c.lineTo(Math.cos(a * 0.785) * rr, Math.sin(a * 0.785) * rr); } c.closePath(); c.fill(); c.restore(); });
    c.fillStyle = '#60a5fa'; (s.orbs || []).forEach(function (o) { c.beginPath(); c.arc(o.x, o.y, 10, 0, 7); c.fill(); });
    c.fillStyle = BG.theme.warn; (s.parts || []).forEach(function (p) { c.globalAlpha = p.l * 2; c.fillRect(p.x, p.y, 3, 3); }); c.globalAlpha = 1;
    c.save(); c.translate(s.x || 240, s.y || 680);
    c.fillStyle = BG.theme.primary; c.beginPath(); c.moveTo(0, -22); c.lineTo(16, 16); c.lineTo(0, 8); c.lineTo(-16, 16); c.closePath(); c.fill();
    c.fillStyle = '#fb923c'; c.fillRect(-4, 10, 8, 8 + Math.random() * 8);
    if (s.shield > 0) { c.strokeStyle = 'rgba(96,165,250,.8)'; c.lineWidth = 3; c.beginPath(); c.arc(0, 0, 30, 0, 7); c.stroke(); }
    c.restore();
    BG.text(String((s.score || 0) + Math.floor((s.t || 0) * 2)), BG.W / 2, 40, 34, '#fff', 'center', '800');
  },
});
