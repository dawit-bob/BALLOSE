// Capital Quest — name the capital city. Three lives; the streak multiplier keeps climbing.
BG.game({
  title: 'Capital Quest',
  instructions: 'Pick the capital city of each country. You have 3 lives. Keep your streak alive for bonus points!',
  data: [['Ethiopia', 'Addis Ababa'], ['Kenya', 'Nairobi'], ['Nigeria', 'Abuja'], ['Egypt', 'Cairo'], ['Ghana', 'Accra'], ['South Africa', 'Pretoria'], ['Morocco', 'Rabat'], ['Tanzania', 'Dodoma'],
    ['Uganda', 'Kampala'], ['Rwanda', 'Kigali'], ['Senegal', 'Dakar'], ['Japan', 'Tokyo'], ['France', 'Paris'], ['Brazil', 'Brasília'], ['Canada', 'Ottawa'], ['Australia', 'Canberra'],
    ['India', 'New Delhi'], ['Germany', 'Berlin'], ['Italy', 'Rome'], ['Spain', 'Madrid'], ['Mexico', 'Mexico City'], ['Argentina', 'Buenos Aires'], ['China', 'Beijing'], ['Turkey', 'Ankara'],
    ['Saudi Arabia', 'Riyadh'], ['Sudan', 'Khartoum'], ['Somalia', 'Mogadishu'], ['Eritrea', 'Asmara'], ['Djibouti', 'Djibouti'], ['Zambia', 'Lusaka'], ['Zimbabwe', 'Harare'], ['Angola', 'Luanda'],
    ['Cameroon', 'Yaoundé'], ['Ivory Coast', 'Yamoussoukro'], ['Norway', 'Oslo'], ['Sweden', 'Stockholm'], ['Peru', 'Lima'], ['Chile', 'Santiago'], ['South Korea', 'Seoul'], ['Indonesia', 'Jakarta'],
    ['Vietnam', 'Hanoi'], ['Thailand', 'Bangkok'], ['Portugal', 'Lisbon'], ['Greece', 'Athens'], ['Poland', 'Warsaw'], ['Ukraine', 'Kyiv'], ['New Zealand', 'Wellington'], ['Pakistan', 'Islamabad']],
  init: function () { var s = { lives: 3, score: 0, streak: 0, order: BG.shuffle(this.data.slice()), i: 0, reveal: 0 }; this.setQ(s); return s; },
  setQ: function (s) {
    if (s.i >= s.order.length) { s.order = BG.shuffle(this.data.slice()); s.i = 0; }
    var q = s.order[s.i], wrong = BG.shuffle(this.data.filter(function (d) { return d[1] !== q[1]; })).slice(0, 3).map(function (d) { return d[1]; });
    s.q = q; s.opts = BG.shuffle(wrong.concat([q[1]])); s.picked = -1;
  },
  pick: function (s, k) {
    if (s.reveal > 0) return; s.picked = k; s.reveal = 0.9;
    if (s.opts[k] === s.q[1]) { s.streak++; s.score += 10 * Math.min(10, s.streak); BG.sfx(880, 0.08, 'sine'); }
    else { s.streak = 0; s.lives--; BG.sfx(150, 0.2, 'sawtooth', 0.04); }
  },
  onDown: function (x, y, s) { for (var k = 0; k < 4; k++) { var by = 380 + k * 92; if (y > by && y < by + 78) return this.pick(s, k); } },
  onKey: function (k, s) { var n = Number(k); if (n >= 1 && n <= 4) this.pick(s, n - 1); },
  update: function (dt, s) { if (s.reveal > 0) { s.reveal -= dt; if (s.reveal <= 0) { if (s.lives <= 0) return BG.over(s.score); s.i++; this.setQ(s); } } },
  draw: function (c, s) {
    c.fillStyle = '#062c30'; c.fillRect(0, 0, BG.W, BG.H);
    if (!s.q) return;
    BG.text('♥'.repeat(Math.max(0, s.lives)), 30, 50, 26, BG.theme.bad, 'left'); BG.text(String(s.score), BG.W - 30, 50, 30, '#fff', 'right', '800');
    if (s.streak > 1) BG.text('Streak ' + s.streak, BG.W / 2, 50, 18, BG.theme.warn);
    BG.text('What is the capital of', BG.W / 2, 190, 22, BG.theme.muted, 'center', '500');
    BG.text(s.q[0] + '?', BG.W / 2, 250, s.q[0].length > 12 ? 36 : 46, '#fff', 'center', '900');
    for (var k = 0; k < 4; k++) {
      var by = 380 + k * 92, col = '#0f4c52';
      if (s.reveal > 0) col = s.opts[k] === s.q[1] ? '#15803d' : k === s.picked ? '#b91c1c' : '#0f4c52';
      BG.roundRect(40, by, BG.W - 80, 78, 18, col); BG.text(s.opts[k], BG.W / 2, by + 39, 24, '#fff', 'center', '700');
    }
  },
});
