// Four in a Row — connect four discs against a minimax AI. Wins in fewer moves score higher.
BG.game({
  title: 'Four in a Row',
  instructions: 'Tap a column to drop your disc. Connect four in a row — across, down or diagonally — before the computer does.',
  init: function () { return { b: Array.from({ length: 6 }, function () { return [0, 0, 0, 0, 0, 0, 0]; }), turn: 1, moves: 0, think: 0, end: 0, drop: null }; },
  win: function (b, p) {
    for (var r = 0; r < 6; r++) for (var c = 0; c < 7; c++) {
      if (b[r][c] !== p) continue;
      if (c + 3 < 7 && b[r][c + 1] === p && b[r][c + 2] === p && b[r][c + 3] === p) return true;
      if (r + 3 < 6 && b[r + 1][c] === p && b[r + 2][c] === p && b[r + 3][c] === p) return true;
      if (r + 3 < 6 && c + 3 < 7 && b[r + 1][c + 1] === p && b[r + 2][c + 2] === p && b[r + 3][c + 3] === p) return true;
      if (r + 3 < 6 && c - 3 >= 0 && b[r + 1][c - 1] === p && b[r + 2][c - 2] === p && b[r + 3][c - 3] === p) return true;
    }
    return false;
  },
  rowFor: function (b, c) { for (var r = 5; r >= 0; r--) if (!b[r][c]) return r; return -1; },
  evalLine: function (w, p) { var me = 0, op = 0; for (var i = 0; i < 4; i++) { if (w[i] === p) me++; else if (w[i]) op++; } if (me && op) return 0; if (me === 3) return 5; if (me === 2) return 2; if (op === 3) return -4; return 0; },
  score: function (b, p) {
    var s = 0; for (var r = 0; r < 6; r++) if (b[r][3] === p) s += 3;
    for (var r2 = 0; r2 < 6; r2++) for (var c = 0; c < 7; c++) {
      if (c + 3 < 7) s += this.evalLine([b[r2][c], b[r2][c + 1], b[r2][c + 2], b[r2][c + 3]], p);
      if (r2 + 3 < 6) s += this.evalLine([b[r2][c], b[r2 + 1][c], b[r2 + 2][c], b[r2 + 3][c]], p);
      if (r2 + 3 < 6 && c + 3 < 7) s += this.evalLine([b[r2][c], b[r2 + 1][c + 1], b[r2 + 2][c + 2], b[r2 + 3][c + 3]], p);
      if (r2 + 3 < 6 && c - 3 >= 0) s += this.evalLine([b[r2][c], b[r2 + 1][c - 1], b[r2 + 2][c - 2], b[r2 + 3][c - 3]], p);
    }
    return s;
  },
  minimax: function (b, depth, a, beta, max) {
    if (this.win(b, 2)) return 100000 + depth; if (this.win(b, 1)) return -100000 - depth;
    var cols = [3, 2, 4, 1, 5, 0, 6].filter(function (c) { return !b[0][c]; }, this);
    if (!depth || !cols.length) return this.score(b, 2);
    var best = max ? -Infinity : Infinity;
    for (var i = 0; i < cols.length; i++) {
      var r = this.rowFor(b, cols[i]); b[r][cols[i]] = max ? 2 : 1;
      var v = this.minimax(b, depth - 1, a, beta, !max); b[r][cols[i]] = 0;
      if (max) { best = Math.max(best, v); a = Math.max(a, v); } else { best = Math.min(best, v); beta = Math.min(beta, v); }
      if (beta <= a) break;
    }
    return best;
  },
  aiMove: function (s) {
    var best = -Infinity, pick = 3, self = this;
    [3, 2, 4, 1, 5, 0, 6].forEach(function (c) { if (s.b[0][c]) return; var r = self.rowFor(s.b, c); s.b[r][c] = 2; var v = self.minimax(s.b, 4, -Infinity, Infinity, false) + Math.random(); s.b[r][c] = 0; if (v > best) { best = v; pick = c; } });
    this.place(s, pick, 2);
  },
  place: function (s, c, p) {
    var r = this.rowFor(s.b, c); if (r < 0) return false; s.b[r][c] = p; s.moves++; BG.sfx(p === 1 ? 500 : 350, 0.05, 'triangle');
    if (this.win(s.b, p)) { s.end = 1; s.winner = p; return true; }
    if (s.b[0].every(Boolean)) { s.end = 1; s.winner = 0; }
    return true;
  },
  onDown: function (x, y, s) {
    if (s.turn !== 1 || s.end) return;
    var size = 62, ox = (BG.W - 7 * size) / 2, c = Math.floor((x - ox) / size);
    if (c < 0 || c > 6) return;
    if (this.place(s, c, 1) && !s.end) { s.turn = 2; s.think = 0.45; }
  },
  update: function (dt, s) {
    if (s.end) { s.end += dt; if (s.end > 1.6) BG.over(s.winner === 1 ? 1000 + (42 - s.moves) * 20 : s.winner === 0 ? 400 : Math.min(300, s.moves * 8)); return; }
    if (s.turn === 2) { s.think -= dt; if (s.think <= 0) { this.aiMove(s); s.turn = 1; } }
  },
  draw: function (c, s) {
    c.fillStyle = '#0b1020'; c.fillRect(0, 0, BG.W, BG.H);
    if (!s.b) return;
    var size = 62, ox = (BG.W - 7 * size) / 2, oy = 220;
    BG.roundRect(ox - 10, oy - 10, 7 * size + 20, 6 * size + 20, 20, '#1d4ed8');
    for (var r = 0; r < 6; r++) for (var col = 0; col < 7; col++) { var v = s.b[r][col]; c.fillStyle = v === 1 ? BG.theme.warn : v === 2 ? BG.theme.bad : '#0b1020'; c.beginPath(); c.arc(ox + col * size + size / 2, oy + r * size + size / 2, size * 0.4, 0, 7); c.fill(); }
    var msg = s.end ? (s.winner === 1 ? 'You win!' : s.winner === 2 ? 'Computer wins' : 'Draw') : s.turn === 1 ? 'Your move (yellow)' : 'Computer is thinking…';
    BG.text(msg, BG.W / 2, 140, 28, '#fff', 'center', '800');
    BG.text('Moves: ' + s.moves, BG.W / 2, 640, 18, BG.theme.muted);
  },
});
