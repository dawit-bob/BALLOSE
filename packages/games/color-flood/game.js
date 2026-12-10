// Color Flood — flood the board from the top-left corner in as few moves as possible. Three boards per run.
BG.game({
  title: 'Color Flood',
  instructions: 'Pick a colour to flood from the top-left. Fill the whole board in 25 moves or fewer. Clear 3 boards for max points.',
  palette: ['#f87171', '#fbbf24', '#34d399', '#22d3ee', '#818cf8', '#f472b6'],
  N: 12, LIMIT: 25,
  init: function () { var s = { board: 1, score: 0 }; this.newBoard(s); return s; },
  newBoard: function (s) { s.g = []; for (var i = 0; i < this.N * this.N; i++) s.g.push(BG.randInt(0, 5)); s.moves = 0; },
  flood: function (s, color) {
    var N = this.N, old = s.g[0]; if (old === color) return;
    var stack = [0], seen = {};
    while (stack.length) { var i = stack.pop(); if (seen[i] || s.g[i] !== old) continue; seen[i] = 1; s.g[i] = color; var r = Math.floor(i / N), c = i % N; if (c > 0) stack.push(i - 1); if (c < N - 1) stack.push(i + 1); if (r > 0) stack.push(i - N); if (r < N - 1) stack.push(i + N); }
    s.moves++; BG.sfx(300 + color * 80, 0.05, 'triangle');
    if (s.g.every(function (v) { return v === s.g[0]; })) {
      s.score += 200 + (this.LIMIT - s.moves) * 40; BG.sfx(990, 0.2, 'sine');
      if (s.board >= 3) return BG.over(s.score); s.board++; this.newBoard(s);
    } else if (s.moves >= this.LIMIT) {
      var filled = 0, c0 = s.g[0]; s.g.forEach(function (v) { if (v === c0) filled++; });
      BG.over(s.score + Math.round(filled / s.g.length * 100));
    }
  },
  onDown: function (x, y, s) {
    for (var i = 0; i < 6; i++) { var bx = 40 + i * 70; if (x > bx && x < bx + 60 && y > 650 && y < 710) return this.flood(s, i); }
  },
  onKey: function (k, s) { var n = Number(k); if (n >= 1 && n <= 6) this.flood(s, n - 1); },
  draw: function (c, s) {
    c.fillStyle = '#111827'; c.fillRect(0, 0, BG.W, BG.H);
    if (!s.g) return;
    var N = this.N, size = 36, ox = (BG.W - N * size) / 2, oy = 160, P = this.palette;
    BG.text('Board ' + s.board + '/3', 24, 70, 22, '#fff', 'left');
    BG.text('Moves ' + s.moves + '/' + this.LIMIT, BG.W - 24, 70, 22, s.moves > 20 ? BG.theme.bad : '#fff', 'right');
    BG.text('Score ' + s.score, BG.W / 2, 115, 20, BG.theme.accent);
    s.g.forEach(function (v, i) { c.fillStyle = P[v]; c.fillRect(ox + (i % N) * size, oy + Math.floor(i / N) * size, size, size); });
    for (var i = 0; i < 6; i++) { BG.roundRect(40 + i * 70, 650, 60, 60, 14, P[i]); if (s.g[0] === i) BG.roundRect(40 + i * 70, 650, 60, 60, 14, null, '#fff'); }
  },
});
