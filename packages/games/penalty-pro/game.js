// Penalty Pro — swipe to shoot past a moving keeper. 10 kicks; corners score extra.
BG.game({
  title: 'Penalty Pro',
  instructions: 'Swipe from the ball toward the goal to shoot. Aim for the corners and beat the keeper. 10 kicks — streaks score bonus points.',
  init: function () { return { kick: 0, goals: 0, score: 0, streak: 0, ball: null, kx: 240, kdir: 1, msg: '', msgT: 0 }; },
  onDown: function (x, y, s) { if (!s.ball && y > 500) { s.sx = x; s.sy = y; s.st = performance.now(); } },
  onUp: function (x, y, s) {
    if (s.sx === undefined || s.ball) return;
    var dx = x - s.sx, dy = y - s.sy, ms = Math.max(60, performance.now() - s.st); s.sx = undefined;
    if (dy > -40) return;
    var power = BG.clamp(-dy / ms * 3.2, 0.6, 2.2);
    var tx = 240 + dx * (330 / -dy) * 0.9, ty = 180 + (1 - power / 2.2) * 120 - 40;
    s.ball = { x: 240, y: 640, tx: tx, ty: ty, t: 0, dur: 0.55 / power * 1.2, r: 16 };
    // keeper commits to a side shortly after the shot (difficulty rises with kicks)
    s.dive = { target: Math.random() < 0.35 + s.kick * 0.03 ? tx : BG.rand(110, 370), t: 0.12 };
    BG.sfx(200, 0.08, 'square');
  },
  update: function (dt, s) {
    s.msgT = Math.max(0, s.msgT - dt);
    if (!s.ball) { s.kx += s.kdir * (60 + s.kick * 12) * dt; if (s.kx > 330 || s.kx < 150) s.kdir *= -1; return; }
    var b = s.ball; b.t += dt;
    if (s.dive) { s.dive.t -= dt; if (s.dive.t <= 0) s.kx += BG.clamp(s.dive.target - s.kx, -700 * dt, 700 * dt); }
    var p = Math.min(1, b.t / b.dur); b.x = 240 + (b.tx - 240) * p; b.y = 640 + (b.ty - 640) * p - Math.sin(p * Math.PI) * 40; b.r = 16 - p * 7;
    if (p >= 1) {
      var inGoal = b.tx > 70 && b.tx < 410 && b.ty > 120 && b.ty < 290;
      var saved = inGoal && Math.abs(b.tx - s.kx) < 58 && b.ty > 150;
      s.kick++;
      if (inGoal && !saved) { s.goals++; s.streak++; var corner = Math.abs(b.tx - 240) > 110 ? 50 : 0; s.score += 100 + corner + (s.streak - 1) * 25; s.msg = corner ? 'TOP BINS!' : 'GOAL!'; BG.sfx(880, 0.25, 'triangle'); }
      else { s.streak = 0; s.msg = saved ? 'Saved!' : 'Missed!'; BG.sfx(150, 0.2, 'sawtooth', 0.04); }
      s.msgT = 1; s.ball = null; s.dive = null; s.kx = 240;
      if (s.kick >= 10) BG.over(s.score);
    }
  },
  draw: function (c, s) {
    c.fillStyle = '#14532d'; c.fillRect(0, 0, BG.W, BG.H);
    for (var i = 0; i < 8; i++) { c.fillStyle = i % 2 ? '#166534' : '#15803d'; c.fillRect(0, 300 + i * 70, BG.W, 70); }
    c.fillStyle = '#0b3d1f'; c.fillRect(60, 110, 360, 190);
    c.strokeStyle = '#fff'; c.lineWidth = 6; c.strokeRect(60, 110, 360, 190);
    c.strokeStyle = 'rgba(255,255,255,.15)'; c.lineWidth = 1; for (var nx = 70; nx < 420; nx += 18) { c.beginPath(); c.moveTo(nx, 110); c.lineTo(nx, 300); c.stroke(); } for (var ny = 120; ny < 300; ny += 18) { c.beginPath(); c.moveTo(60, ny); c.lineTo(420, ny); c.stroke(); }
    if (!s.msg && s.kick === undefined) return;
    BG.roundRect((s.kx || 240) - 50, 200, 100, 90, 20, BG.theme.warn); c.fillStyle = '#fde68a'; c.beginPath(); c.arc(s.kx || 240, 185, 18, 0, 7); c.fill();
    var b = s.ball || { x: 240, y: 640, r: 16 };
    c.fillStyle = 'rgba(0,0,0,.3)'; c.beginPath(); c.ellipse(b.x, Math.max(b.y + b.r, 300), b.r, b.r / 3, 0, 0, 7); c.fill();
    c.fillStyle = '#fff'; c.beginPath(); c.arc(b.x, b.y, b.r, 0, 7); c.fill(); c.fillStyle = '#111'; c.beginPath(); c.arc(b.x, b.y, b.r * 0.35, 0, 7); c.fill();
    BG.text('Kick ' + Math.min(10, (s.kick || 0) + 1) + '/10', 20, 40, 20, '#fff', 'left'); BG.text('Score ' + (s.score || 0), BG.W - 20, 40, 22, '#fff', 'right', '800');
    if (s.streak > 1) BG.text('Streak x' + s.streak, BG.W / 2, 40, 18, BG.theme.warn);
    if (s.msgT > 0) BG.text(s.msg, BG.W / 2, 420, 52, '#fff', 'center', '900');
    if (!s.ball && s.msgT <= 0) BG.text('Swipe up from the ball ↑', BG.W / 2, 720, 18, 'rgba(255,255,255,.7)');
  },
});
