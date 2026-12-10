// Number Ninja — solve as many arithmetic problems as you can in 60 seconds. Difficulty ramps up.
BG.game({
  title: 'Number Ninja',
  instructions: 'Solve each sum by tapping the correct answer. Wrong answers cost 3 seconds. Combos multiply your points!',
  init: function () { var s = { time: 60, score: 0, combo: 0, solved: 0, flash: 0 }; this.next(s); return s; },
  next: function (s) {
    var lvl = Math.min(5, Math.floor(s.solved / 5)), a, b, op, ans;
    var ops = lvl < 1 ? ['+'] : lvl < 2 ? ['+', '−'] : lvl < 3 ? ['+', '−', '×'] : ['+', '−', '×', '÷'];
    op = BG.pick(ops); var max = 10 + lvl * 15;
    if (op === '+') { a = BG.randInt(1, max); b = BG.randInt(1, max); ans = a + b; }
    else if (op === '−') { a = BG.randInt(5, max); b = BG.randInt(1, a); ans = a - b; }
    else if (op === '×') { a = BG.randInt(2, 5 + lvl * 2); b = BG.randInt(2, 9 + lvl); ans = a * b; }
    else { b = BG.randInt(2, 9 + lvl); ans = BG.randInt(2, 12); a = b * ans; }
    var opts = [ans]; while (opts.length < 4) { var o = ans + BG.randInt(-10, 10); if (o >= 0 && opts.indexOf(o) < 0) opts.push(o); }
    s.q = a + ' ' + op + ' ' + b; s.ans = ans; s.opts = BG.shuffle(opts);
  },
  pick: function (s, k) {
    if (s.opts[k] === s.ans) { s.combo++; s.solved++; s.score += 10 * Math.min(5, 1 + Math.floor(s.combo / 3)); BG.sfx(700 + s.combo * 20, 0.05, 'triangle'); }
    else { s.combo = 0; s.time -= 3; s.flash = 0.3; BG.sfx(150, 0.15, 'sawtooth', 0.04); }
    this.next(s);
  },
  onDown: function (x, y, s) { for (var k = 0; k < 4; k++) { var bx = k % 2 ? 250 : 30, by = 420 + Math.floor(k / 2) * 150; if (x > bx && x < bx + 200 && y > by && y < by + 130) return this.pick(s, k); } },
  onKey: function (k, s) { var n = Number(k); if (n >= 1 && n <= 4) this.pick(s, n - 1); },
  update: function (dt, s) { s.time -= dt; s.flash = Math.max(0, s.flash - dt); if (s.time <= 0) BG.over(s.score); },
  draw: function (c, s) {
    c.fillStyle = s.flash > 0 ? '#450a0a' : '#0b1324'; c.fillRect(0, 0, BG.W, BG.H);
    if (!s.opts) return;
    BG.text(Math.ceil(Math.max(0, s.time)) + 's', 30, 50, 28, s.time < 10 ? BG.theme.bad : '#fff', 'left', '800');
    BG.text(String(s.score), BG.W - 30, 50, 30, '#fff', 'right', '800');
    if (s.combo >= 3) BG.text('Combo x' + Math.min(5, 1 + Math.floor(s.combo / 3)), BG.W / 2, 50, 20, BG.theme.warn);
    BG.text(s.q + ' = ?', BG.W / 2, 260, 60, '#fff', 'center', '900');
    for (var k = 0; k < 4; k++) { var bx = k % 2 ? 250 : 30, by = 420 + Math.floor(k / 2) * 150; BG.roundRect(bx, by, 200, 130, 20, BG.theme.primary); BG.text(String(s.opts[k]), bx + 100, by + 65, 44, '#fff', 'center', '800'); }
  },
});
