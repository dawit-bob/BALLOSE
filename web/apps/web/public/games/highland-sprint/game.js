// Highland Sprint — rhythm-tap distance race against pacers. Score = time in centiseconds (lower is better).
BG.game({
  title: 'Highland Sprint',
  instructions: 'Alternate tapping the LEFT and RIGHT pads (or ← → keys) to run 400 m. Steady rhythm beats mashing. Beat the pacers!',
  scoreDirection: 'asc',
  width: 800, height: 450,
  formatScore: function (v) { return (v / 100).toFixed(2) + 's'; },
  overTitle: 'Finished!',
  init: function () { return { d: 0, v: 0, last: null, lastT: 0, time: 0, go: -1.5, pacers: [{ d: 0, v: 7.4, c: '#f87171' }, { d: 0, v: 7.9, c: '#fbbf24' }, { d: 0, v: 8.3, c: '#34d399' }], step: 0 }; },
  tap: function (s, side) {
    if (s.go < 0) return;
    var now = s.time;
    if (s.last === side) { s.v *= 0.82; BG.sfx(140, 0.04); return; } // stumbling: same foot twice
    var gap = now - s.lastT; s.lastT = now; s.last = side;
    var rhythm = gap > 0.09 && gap < 0.3 ? 1 : 0.55; // too fast = sloppy, too slow = low cadence
    s.v = Math.min(10.4, s.v + 0.85 * rhythm); s.step++; BG.sfx(side === 'L' ? 330 : 392, 0.03, 'triangle');
  },
  onDown: function (x, y, s) { this.tap(s, x < BG.W / 2 ? 'L' : 'R'); },
  onKey: function (k, s) { if (k === 'ArrowLeft' || k === 'a') this.tap(s, 'L'); if (k === 'ArrowRight' || k === 'd') this.tap(s, 'R'); },
  update: function (dt, s) {
    if (s.go < 0) { s.go += dt; if (s.go >= 0) BG.sfx(880, 0.2, 'square'); return; }
    s.time += dt; s.v = Math.max(0, s.v - 2.1 * dt); s.d += s.v * dt;
    s.pacers.forEach(function (p) { p.d += p.v * dt * (s.time < 2 ? s.time / 2 : 1); });
    if (s.d >= 400) BG.over(Math.round(s.time * 100));
    if (s.time > 180) BG.over(18000);
  },
  draw: function (c, s) {
    c.fillStyle = '#1e3a8a'; c.fillRect(0, 0, BG.W, 140);
    c.fillStyle = '#b45309'; c.fillRect(0, 140, BG.W, 230);
    for (var l = 0; l < 4; l++) { c.fillStyle = 'rgba(255,255,255,.6)'; c.fillRect(0, 150 + l * 55, BG.W, 2); }
    var cam = (s.d || 0) - 150;
    c.fillStyle = 'rgba(255,255,255,.35)'; for (var m = Math.floor(cam / 25) * 25; m < cam + BG.W / 2.4; m += 25) { var mx = (m - cam) * 2.4; c.fillRect(mx, 150, 2, 220); if (m % 100 === 0 && m >= 0) BG.text(m + 'm', mx + 4, 130, 14, '#fff', 'left'); }
    var fx = (400 - cam) * 2.4; c.fillStyle = '#fff'; c.fillRect(fx, 150, 6, 220);
    var runners = (s.pacers || []).map(function (p, i) { return { d: p.d, c: p.c, lane: i }; }).concat([{ d: s.d || 0, c: BG.theme.primary, lane: 3, me: true }]);
    runners.forEach(function (r) {
      var x = (r.d - cam) * 2.4, y = 175 + r.lane * 55, leg = Math.sin((r.d || 0) * 2.2) * 8;
      c.fillStyle = r.c; c.beginPath(); c.arc(x, y - 12, 8, 0, 7); c.fill(); c.fillRect(x - 4, y - 4, 8, 18);
      c.strokeStyle = r.c; c.lineWidth = 4; c.beginPath(); c.moveTo(x, y + 14); c.lineTo(x + leg, y + 28); c.moveTo(x, y + 14); c.lineTo(x - leg, y + 28); c.stroke();
      if (r.me) BG.text('YOU', x, y - 32, 12, '#fff');
    });
    c.fillStyle = '#0f172a'; c.fillRect(0, 370, BG.W, 80);
    BG.roundRect(20, 380, 360, 60, 14, s.last === 'L' ? '#334155' : BG.theme.primary); BG.text('LEFT', 200, 410, 24);
    BG.roundRect(420, 380, 360, 60, 14, s.last === 'R' ? '#334155' : BG.theme.primary); BG.text('RIGHT', 600, 410, 24);
    BG.text((s.time || 0).toFixed(2) + 's', 20, 30, 24, '#fff', 'left', '800');
    BG.text(Math.floor(s.d || 0) + ' / 400 m', BG.W - 20, 30, 22, '#fff', 'right');
    BG.text((s.v || 0).toFixed(1) + ' m/s', BG.W / 2, 30, 20, BG.theme.accent);
    if (s.go < 0) BG.text(s.go < -1 ? 'Ready…' : 'Set…', BG.W / 2, 90, 40, '#fff', 'center', '900');
  },
});
