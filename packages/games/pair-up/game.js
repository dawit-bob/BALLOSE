// Pair Up — memory matching against the clock. Faster + fewer misses = higher score.
BG.game({
  title: 'Pair Up',
  instructions: 'Flip two cards at a time and find all the matching pairs. Be quick — every miss costs points.',
  symbols: ['★', '♥', '♦', '♣', '♠', '☀', '☂', '♫', '⚑', '✿', '☘', '⚡'],
  init: function () {
    var sym = BG.shuffle(this.symbols.slice()).slice(0, 10);
    var deck = BG.shuffle(sym.concat(sym)).map(function (v) { return { v: v, open: false, done: false, flip: 0 }; });
    return { deck: deck, first: null, lock: 0, misses: 0, t: 0, pairs: 0 };
  },
  onDown: function (x, y, s) {
    if (s.lock > 0) return;
    var cols = 4, w = 100, h = 118, gap = 12, ox = (BG.W - cols * w - (cols - 1) * gap) / 2, oy = 150;
    var c = Math.floor((x - ox) / (w + gap)), r = Math.floor((y - oy) / (h + gap));
    if (c < 0 || c >= cols || r < 0 || r >= 5) return;
    var i = r * cols + c, card = s.deck[i]; if (!card || card.open || card.done) return;
    card.open = true; BG.sfx(600, 0.04, 'triangle');
    if (s.first === null) { s.first = i; return; }
    var a = s.deck[s.first];
    if (a.v === card.v) { a.done = card.done = true; s.pairs++; BG.sfx(900, 0.1, 'sine'); if (s.pairs === 10) BG.over(this.score(s)); }
    else { s.misses++; s.lock = 0.8; s.pending = [s.first, i]; }
    s.first = null;
  },
  score: function (s) { return Math.max(100, Math.round(3000 - s.t * 25 - s.misses * 60)); },
  update: function (dt, s) {
    s.t += dt;
    if (s.lock > 0) { s.lock -= dt; if (s.lock <= 0 && s.pending) { s.deck[s.pending[0]].open = s.deck[s.pending[1]].open = false; s.pending = null; } }
  },
  draw: function (c, s) {
    c.fillStyle = '#0f1630'; c.fillRect(0, 0, BG.W, BG.H);
    if (!s.deck) return;
    BG.text('Time ' + s.t.toFixed(1) + 's', 24, 80, 22, '#fff', 'left', '700');
    BG.text('Misses ' + s.misses, BG.W - 24, 80, 22, BG.theme.bad, 'right', '700');
    var cols = 4, w = 100, h = 118, gap = 12, ox = (BG.W - cols * w - (cols - 1) * gap) / 2, oy = 150;
    s.deck.forEach(function (card, i) {
      var x = ox + (i % cols) * (w + gap), y = oy + Math.floor(i / cols) * (h + gap);
      if (card.open || card.done) { BG.roundRect(x, y, w, h, 14, card.done ? '#14532d' : '#f8fafc'); BG.text(card.v, x + w / 2, y + h / 2, 48, card.done ? '#4ade80' : BG.theme.primary); }
      else { BG.roundRect(x, y, w, h, 14, BG.theme.primary); BG.text('?', x + w / 2, y + h / 2, 40, 'rgba(255,255,255,.5)'); }
    });
  },
});
