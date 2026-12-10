// Mine Sweep — reveal safe squares; flags with long-press or the flag toggle.
BG.game({
  title: 'Mine Sweep',
  instructions: 'Tap to reveal a square. Numbers show nearby mines. Use the flag button to mark mines. Clear the board fast for a big score.',
  N: 10, MINES: 15,
  init: function () { var s = { cells: [], started: false, flagMode: false, time: 0, revealed: 0 }; for (var i = 0; i < 100; i++) s.cells.push({ mine: false, open: false, flag: false, n: 0 }); return s; },
  plant: function (s, safe) {
    var N = this.N, placed = 0;
    while (placed < this.MINES) { var i = BG.randInt(0, 99); var sr = Math.floor(safe / N), sc = safe % N, r = Math.floor(i / N), c = i % N; if (s.cells[i].mine || (Math.abs(r - sr) <= 1 && Math.abs(c - sc) <= 1)) continue; s.cells[i].mine = true; placed++; }
    for (var k = 0; k < 100; k++) this.nb(k).forEach(function (j) { if (s.cells[j].mine) s.cells[k].n++; });
  },
  nb: function (i) { var N = this.N, r = Math.floor(i / N), c = i % N, out = []; for (var dr = -1; dr <= 1; dr++) for (var dc = -1; dc <= 1; dc++) { if (!dr && !dc) continue; var rr = r + dr, cc = c + dc; if (rr >= 0 && rr < N && cc >= 0 && cc < N) out.push(rr * N + cc); } return out; },
  reveal: function (s, i) {
    var self = this, stack = [i];
    while (stack.length) { var k = stack.pop(), cell = s.cells[k]; if (cell.open || cell.flag) continue; cell.open = true; s.revealed++; if (!cell.n && !cell.mine) self.nb(k).forEach(function (j) { stack.push(j); }); }
  },
  scoreOf: function (s, won) { return Math.max(0, s.revealed * 10 + (won ? Math.max(200, 2000 - Math.round(s.time) * 10) : 0)); },
  onDown: function (x, y, s) {
    if (y > 690 && y < 750 && x > BG.W / 2 - 90 && x < BG.W / 2 + 90) { s.flagMode = !s.flagMode; return; }
    var size = 44, ox = (BG.W - 10 * size) / 2, oy = 180, c = Math.floor((x - ox) / size), r = Math.floor((y - oy) / size);
    if (c < 0 || c > 9 || r < 0 || r > 9) return; var i = r * 10 + c, cell = s.cells[i];
    if (s.flagMode) { if (!cell.open) cell.flag = !cell.flag; return; }
    if (!s.started) { this.plant(s, i); s.started = true; }
    if (cell.flag || cell.open) return;
    if (cell.mine) { cell.open = true; s.boom = i; BG.sfx(120, 0.4, 'sawtooth', 0.06); s.cells.forEach(function (x) { if (x.mine) x.open = true; }); return BG.over(this.scoreOf(s, false)); }
    this.reveal(s, i); BG.sfx(520, 0.03, 'triangle');
    if (s.revealed === 100 - this.MINES) BG.over(this.scoreOf(s, true));
  },
  update: function (dt, s) { if (s.started) s.time += dt; },
  draw: function (c, s) {
    c.fillStyle = '#0f172a'; c.fillRect(0, 0, BG.W, BG.H);
    if (!s.cells) return;
    BG.text('⏱ ' + Math.floor(s.time), 30, 120, 24, '#fff', 'left'); BG.text('Mines ' + this.MINES, BG.W - 30, 120, 22, BG.theme.bad, 'right');
    var size = 44, ox = (BG.W - 10 * size) / 2, oy = 180, cols = ['', '#60a5fa', '#34d399', '#f87171', '#a78bfa', '#fb923c', '#22d3ee', '#fff', '#999'];
    s.cells.forEach(function (cell, i) {
      var x = ox + (i % 10) * size, y = oy + Math.floor(i / 10) * size;
      BG.roundRect(x + 2, y + 2, size - 4, size - 4, 6, cell.open ? (cell.mine ? (i === s.boom ? '#dc2626' : '#7f1d1d') : '#1e293b') : '#475569');
      if (cell.open && cell.mine) BG.text('✹', x + size / 2, y + size / 2, 24, '#fff');
      else if (cell.open && cell.n) BG.text(String(cell.n), x + size / 2, y + size / 2, 22, cols[cell.n]);
      else if (cell.flag) BG.text('⚑', x + size / 2, y + size / 2, 22, BG.theme.warn);
    });
    BG.button(s.flagMode ? '⚑ Flag mode ON' : '⚑ Flag mode', BG.W / 2, 720, 180, 52, s.flagMode ? BG.theme.warn : '#334155');
  },
});
