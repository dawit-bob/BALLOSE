// Slide 15 — classic sliding puzzle. Score is the time in seconds (lower is better).
BG.game({
  title: 'Slide 15',
  instructions: 'Tap a tile next to the gap to slide it. Put the tiles in order 1–15 as fast as you can.',
  scoreDirection: 'asc',
  formatScore: function (v) { return v + 's'; },
  overTitle: 'Solved!',
  init: function () {
    var t = []; for (var i = 1; i < 16; i++) t.push(i); t.push(0);
    var gap = 15, last = -1;
    for (var k = 0; k < 220; k++) { // random legal moves guarantee solvability
      var r = Math.floor(gap / 4), c = gap % 4, opts = [];
      if (r > 0) opts.push(gap - 4); if (r < 3) opts.push(gap + 4); if (c > 0) opts.push(gap - 1); if (c < 3) opts.push(gap + 1);
      opts = opts.filter(function (o) { return o !== last; }); var m = BG.pick(opts); t[gap] = t[m]; t[m] = 0; last = gap; gap = m;
    }
    return { t: t, time: 0, moves: 0 };
  },
  tryMove: function (s, i) {
    var g = s.t.indexOf(0), r = Math.floor(i / 4), c = i % 4, gr = Math.floor(g / 4), gc = g % 4;
    if (Math.abs(r - gr) + Math.abs(c - gc) !== 1) return;
    s.t[g] = s.t[i]; s.t[i] = 0; s.moves++; BG.sfx(440, 0.03, 'triangle');
    for (var k = 0; k < 15; k++) if (s.t[k] !== k + 1) return;
    BG.over(Math.max(1, Math.round(s.time)));
  },
  onDown: function (x, y, s) { var size = 104, ox = (BG.W - 4 * size) / 2, oy = 220; var c = Math.floor((x - ox) / size), r = Math.floor((y - oy) / size); if (c >= 0 && c < 4 && r >= 0 && r < 4) this.tryMove(s, r * 4 + c); },
  onKey: function (k, s) { var g = s.t.indexOf(0), m = { ArrowLeft: g + 1, ArrowRight: g - 1, ArrowUp: g + 4, ArrowDown: g - 4 }[k]; if (m !== undefined && m >= 0 && m < 16) this.tryMove(s, m); },
  update: function (dt, s) { s.time += dt; },
  draw: function (c, s) {
    c.fillStyle = '#0c1222'; c.fillRect(0, 0, BG.W, BG.H);
    if (!s.t) return;
    BG.text(s.time.toFixed(1) + 's', BG.W / 2, 120, 40, '#fff', 'center', '800');
    BG.text(s.moves + ' moves', BG.W / 2, 165, 18, BG.theme.muted);
    var size = 104, ox = (BG.W - 4 * size) / 2, oy = 220;
    s.t.forEach(function (v, i) { if (!v) return; var x = ox + (i % 4) * size, y = oy + Math.floor(i / 4) * size; BG.roundRect(x + 4, y + 4, size - 8, size - 8, 14, v === i + 1 ? '#0e7490' : BG.theme.primary); BG.text(String(v), x + size / 2, y + size / 2, 38, '#fff', 'center', '800'); });
  },
});
