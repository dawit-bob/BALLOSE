// Snake Rush — eat, grow, don't bite yourself. Speeds up as you grow.
BG.game({
  title: 'Snake Rush',
  instructions: 'Swipe or use arrow keys to turn. Eat the fruit to grow. Golden fruit is worth 5.',
  width: 480, height: 800,
  init: function () {
    var s = { cols: 20, rows: 28, cell: 22, snake: [{ x: 10, y: 14 }, { x: 9, y: 14 }, { x: 8, y: 14 }], dir: { x: 1, y: 0 }, next: { x: 1, y: 0 }, tick: 0, score: 0, ox: 20, oy: 120 };
    this.food(s); return s;
  },
  food: function (s) {
    do { s.f = { x: BG.randInt(0, s.cols - 1), y: BG.randInt(0, s.rows - 1), gold: Math.random() < 0.12 }; } while (s.snake.some(function (p) { return p.x === s.f.x && p.y === s.f.y; }));
  },
  turn: function (s, dx, dy) { if (dx !== -s.dir.x || dy !== -s.dir.y) s.next = { x: dx, y: dy }; },
  onKey: function (k, s) { if (k === 'ArrowUp') this.turn(s, 0, -1); if (k === 'ArrowDown') this.turn(s, 0, 1); if (k === 'ArrowLeft') this.turn(s, -1, 0); if (k === 'ArrowRight') this.turn(s, 1, 0); },
  onDown: function (x, y, s) { s.sx = x; s.sy = y; },
  onUp: function (x, y, s) {
    if (s.sx === undefined) return; var dx = x - s.sx, dy = y - s.sy;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 15) { // tap: turn relative to head position
      var h = s.snake[0], hx = s.ox + h.x * s.cell, hy = s.oy + h.y * s.cell;
      if (s.dir.x) this.turn(s, 0, y < hy ? -1 : 1); else this.turn(s, x < hx ? -1 : 1, 0);
    } else if (Math.abs(dx) > Math.abs(dy)) this.turn(s, dx > 0 ? 1 : -1, 0); else this.turn(s, 0, dy > 0 ? 1 : -1);
    s.sx = undefined;
  },
  update: function (dt, s) {
    s.tick += dt; var interval = Math.max(0.055, 0.14 - s.snake.length * 0.0018);
    if (s.tick < interval) return; s.tick = 0; s.dir = s.next;
    var h = { x: s.snake[0].x + s.dir.x, y: s.snake[0].y + s.dir.y };
    if (h.x < 0 || h.y < 0 || h.x >= s.cols || h.y >= s.rows || s.snake.some(function (p) { return p.x === h.x && p.y === h.y; })) return BG.over(s.score);
    s.snake.unshift(h);
    if (h.x === s.f.x && h.y === s.f.y) { s.score += s.f.gold ? 5 : 1; BG.sfx(s.f.gold ? 990 : 660, 0.06, 'triangle'); if (s.f.gold) s.snake.push({ x: -1, y: -1 }); this.food(s); }
    else s.snake.pop();
  },
  draw: function (c, s) {
    c.fillStyle = '#0a1a14'; c.fillRect(0, 0, BG.W, BG.H);
    if (!s.snake) return;
    BG.roundRect(s.ox - 4, s.oy - 4, s.cols * s.cell + 8, s.rows * s.cell + 8, 10, '#0f2a20');
    for (var i = 0; i < s.cols; i++) for (var j = 0; j < s.rows; j++) if ((i + j) % 2) { c.fillStyle = '#123326'; c.fillRect(s.ox + i * s.cell, s.oy + j * s.cell, s.cell, s.cell); }
    c.fillStyle = s.f.gold ? BG.theme.warn : BG.theme.bad; c.beginPath(); c.arc(s.ox + s.f.x * s.cell + 11, s.oy + s.f.y * s.cell + 11, 8, 0, 7); c.fill();
    s.snake.forEach(function (p, i) { if (p.x < 0) return; BG.roundRect(s.ox + p.x * s.cell + 1, s.oy + p.y * s.cell + 1, s.cell - 2, s.cell - 2, 6, i === 0 ? '#a3e635' : (i % 2 ? '#4ade80' : '#22c55e')); });
    BG.text('Score ' + s.score, 20, 60, 26, '#fff', 'left', '800');
    BG.text('Length ' + s.snake.length, BG.W - 20, 60, 18, BG.theme.muted, 'right');
  },
});
