// Word Scramble — unscramble as many words as you can in 90 seconds.
BG.game({
  title: 'Word Scramble',
  instructions: 'Tap the letters in the right order to spell the word. Longer words score more. You have 90 seconds.',
  words: ['PLANET', 'GARDEN', 'ROCKET', 'PUZZLE', 'COFFEE', 'SOCCER', 'JUNGLE', 'BRIDGE', 'CASTLE', 'DRAGON', 'MARKET', 'WINTER', 'SUMMER', 'ORANGE', 'BANANA', 'GUITAR', 'PENCIL', 'ISLAND', 'TRAVEL', 'FOREST', 'TIGER', 'MANGO', 'RIVER', 'CLOUD', 'LIGHT', 'MUSIC', 'HAPPY', 'SMILE', 'BEACH', 'HONEY', 'STORM', 'FLAME', 'CHESS', 'TRAIN', 'PIZZA', 'ZEBRA', 'LEMON', 'PIANO', 'OCEAN', 'EAGLE', 'COMPUTER', 'MOUNTAIN', 'ELEPHANT', 'BASKETBALL', 'ADVENTURE', 'CHAMPION', 'TREASURE', 'SUNSHINE'],
  init: function () { var s = { time: 90, score: 0, solved: 0 }; this.next(s); return s; },
  next: function (s) {
    var w = BG.pick(this.words); var letters = w.split(''); var sh;
    do { sh = BG.shuffle(letters.slice()); } while (sh.join('') === w && w.length > 1);
    s.word = w; s.tiles = sh.map(function (ch) { return { ch: ch, used: false }; }); s.typed = []; s.flash = 0;
  },
  tap: function (s, idx) {
    var t = s.tiles[idx]; if (!t || t.used) return; t.used = true; s.typed.push(idx); BG.sfx(500 + s.typed.length * 40, 0.03, 'triangle');
    if (s.typed.length === s.word.length) {
      var guess = s.typed.map(function (i) { return s.tiles[i].ch; }).join('');
      if (guess === s.word) { s.score += s.word.length * 10 + 5; s.solved++; s.time = Math.min(90, s.time + 2); BG.sfx(990, 0.12, 'sine'); this.next(s); }
      else { s.flash = 0.4; BG.sfx(160, 0.15, 'sawtooth', 0.04); s.tiles.forEach(function (x) { x.used = false; }); s.typed = []; }
    }
  },
  layout: function (s) { var n = s.tiles.length, size = Math.min(70, (BG.W - 40) / n - 8); return { size: size, ox: (BG.W - n * (size + 8) + 8) / 2, y: 520 }; },
  onDown: function (x, y, s) {
    var L = this.layout(s);
    if (y > L.y && y < L.y + L.size) { var i = Math.floor((x - L.ox) / (L.size + 8)); if (i >= 0 && i < s.tiles.length) this.tap(s, i); }
    if (y > 650 && y < 706) { if (x < BG.W / 2) { var last = s.typed.pop(); if (last !== undefined) s.tiles[last].used = false; } else { s.time -= 5; this.next(s); } }
  },
  onKey: function (k, s) {
    if (k === 'Backspace') { var last = s.typed.pop(); if (last !== undefined) s.tiles[last].used = false; return; }
    var ch = k.toUpperCase(); for (var i = 0; i < s.tiles.length; i++) if (!s.tiles[i].used && s.tiles[i].ch === ch) return this.tap(s, i);
  },
  update: function (dt, s) { s.time -= dt; s.flash = Math.max(0, s.flash - dt); if (s.time <= 0) BG.over(s.score); },
  draw: function (c, s) {
    c.fillStyle = s.flash > 0 ? '#3b0d14' : '#14112b'; c.fillRect(0, 0, BG.W, BG.H);
    if (!s.tiles) return;
    BG.text(Math.ceil(Math.max(0, s.time)) + 's', BG.W / 2, 90, 44, s.time < 10 ? BG.theme.bad : '#fff', 'center', '800');
    BG.text('Score ' + s.score + '  •  Solved ' + s.solved, BG.W / 2, 140, 20, BG.theme.muted);
    var L = this.layout(s);
    for (var i = 0; i < s.word.length; i++) { var x = L.ox + i * (L.size + 8); BG.roundRect(x, 360, L.size, L.size, 10, '#241f4a'); var ti = s.typed[i]; if (ti !== undefined) BG.text(s.tiles[ti].ch, x + L.size / 2, 360 + L.size / 2, L.size * 0.5, '#fff', 'center', '800'); }
    s.tiles.forEach(function (t, i) { var x = L.ox + i * (L.size + 8); BG.roundRect(x, L.y, L.size, L.size, 10, t.used ? '#2d2a45' : BG.theme.primary); if (!t.used) BG.text(t.ch, x + L.size / 2, L.y + L.size / 2, L.size * 0.5, '#fff', 'center', '800'); });
    BG.button('⌫ Undo', BG.W / 4 + 10, 678, 170, 52, '#334155'); BG.button('Skip (−5s)', BG.W * 3 / 4 - 10, 678, 170, 52, '#334155');
  },
});
