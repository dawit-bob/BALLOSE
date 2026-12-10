// Tile Fusion — slide to merge matching tiles (2048-style).
BG.game({
  title: 'Tile Fusion',
  instructions: 'Swipe or use arrow keys to slide all tiles. Matching tiles fuse into one. Reach 2048!',
  init: function () { var s = { g: [[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]], score: 0, pop: {} }; this.add(s); this.add(s); return s; },
  add: function (s) {
    var empty = []; for (var r = 0; r < 4; r++) for (var c = 0; c < 4; c++) if (!s.g[r][c]) empty.push([r, c]);
    if (!empty.length) return; var e = BG.pick(empty); s.g[e[0]][e[1]] = Math.random() < 0.9 ? 2 : 4; s.pop[e[0] + ',' + e[1]] = 0.15;
  },
  move: function (s, dir) {
    var moved = false, self = this;
    function line(i) { var a = []; for (var j = 0; j < 4; j++) a.push(dir === 'L' ? s.g[i][j] : dir === 'R' ? s.g[i][3 - j] : dir === 'U' ? s.g[j][i] : s.g[3 - j][i]); return a; }
    function put(i, a) { for (var j = 0; j < 4; j++) { if (dir === 'L') s.g[i][j] = a[j]; else if (dir === 'R') s.g[i][3 - j] = a[j]; else if (dir === 'U') s.g[j][i] = a[j]; else s.g[3 - j][i] = a[j]; } }
    for (var i = 0; i < 4; i++) {
      var a = line(i), b = a.filter(Boolean), out = [];
      for (var k = 0; k < b.length; k++) { if (b[k] === b[k + 1]) { out.push(b[k] * 2); s.score += b[k] * 2; k++; } else out.push(b[k]); }
      while (out.length < 4) out.push(0);
      if (out.join() !== a.join()) moved = true; put(i, out);
    }
    if (moved) { self.add(s); BG.sfx(500, 0.04, 'triangle'); if (!self.canMove(s)) BG.over(s.score); }
  },
  canMove: function (s) { for (var r = 0; r < 4; r++) for (var c = 0; c < 4; c++) { var v = s.g[r][c]; if (!v || (c < 3 && v === s.g[r][c + 1]) || (r < 3 && v === s.g[r + 1][c])) return true; } return false; },
  onKey: function (k, s) { var m = { ArrowLeft: 'L', ArrowRight: 'R', ArrowUp: 'U', ArrowDown: 'D' }[k]; if (m) this.move(s, m); },
  onDown: function (x, y, s) { s.sx = x; s.sy = y; },
  onUp: function (x, y, s) { if (s.sx === undefined) return; var dx = x - s.sx, dy = y - s.sy; s.sx = undefined; if (Math.max(Math.abs(dx), Math.abs(dy)) < 25) return; this.move(s, Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'R' : 'L') : (dy > 0 ? 'D' : 'U')); },
  update: function (dt, s) { for (var k in s.pop) { s.pop[k] -= dt; if (s.pop[k] <= 0) delete s.pop[k]; } },
  colors: { 2: '#3f3a63', 4: '#4c4580', 8: '#f59e0b', 16: '#f97316', 32: '#ef4444', 64: '#dc2626', 128: '#22d3ee', 256: '#06b6d4', 512: '#8b5cf6', 1024: '#7c3aed', 2048: '#facc15' },
  draw: function (c, s) {
    c.fillStyle = '#120f26'; c.fillRect(0, 0, BG.W, BG.H);
    if (!s.g) return;
    BG.text('Score ' + s.score, BG.W / 2, 140, 32, '#fff', 'center', '800');
    var size = 100, gap = 10, ox = (BG.W - 4 * size - 3 * gap) / 2, oy = 230;
    BG.roundRect(ox - 12, oy - 12, 4 * size + 3 * gap + 24, 4 * size + 3 * gap + 24, 16, '#1f1b3a');
    for (var r = 0; r < 4; r++) for (var col = 0; col < 4; col++) {
      var v = s.g[r][col], p = s.pop[r + ',' + col] ? 0.85 : 1, x = ox + col * (size + gap), y = oy + r * (size + gap);
      if (!v) { BG.roundRect(x, y, size, size, 12, '#2a2550'); continue; }
      var d = size * p; BG.roundRect(x + (size - d) / 2, y + (size - d) / 2, d, d, 12, this.colors[v] || '#facc15');
      BG.text(String(v), x + size / 2, y + size / 2 + 2, v >= 1024 ? 30 : v >= 128 ? 36 : 42, '#fff', 'center', '800');
    }
  },
});
