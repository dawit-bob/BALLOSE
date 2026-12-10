// Brain Blitz — rapid-fire general knowledge. 12 questions, faster answers earn more points.
BG.game({
  title: 'Brain Blitz',
  instructions: 'Answer 12 trivia questions. Each has 10 seconds — the faster you answer correctly, the more points you score.',
  bank: [
    ['Which planet is called the Red Planet?', ['Mars', 'Venus', 'Jupiter', 'Mercury']], ['How many continents are there?', ['7', '5', '6', '8']],
    ['What is the largest ocean?', ['Pacific', 'Atlantic', 'Indian', 'Arctic']], ['What is the capital of Ethiopia?', ['Addis Ababa', 'Nairobi', 'Asmara', 'Djibouti']],
    ['How many players are on a football team on the pitch?', ['11', '10', '9', '12']], ['Which gas do plants absorb?', ['Carbon dioxide', 'Oxygen', 'Nitrogen', 'Hydrogen']],
    ['What is 9 × 7?', ['63', '56', '72', '81']], ['Which animal is the fastest on land?', ['Cheetah', 'Lion', 'Horse', 'Gazelle']],
    ['Which is the longest river in Africa?', ['Nile', 'Congo', 'Niger', 'Zambezi']], ['How many sides does a hexagon have?', ['6', '5', '7', '8']],
    ['What does a thermometer measure?', ['Temperature', 'Pressure', 'Speed', 'Weight']], ['Which organ pumps blood?', ['Heart', 'Lungs', 'Liver', 'Brain']],
    ['How many days are in a leap year?', ['366', '365', '364', '360']], ['Which instrument has 88 keys?', ['Piano', 'Guitar', 'Violin', 'Drum']],
    ['What colour do blue and yellow make?', ['Green', 'Purple', 'Orange', 'Brown']], ['Which is the smallest prime number?', ['2', '1', '3', '0']],
    ['What is frozen water called?', ['Ice', 'Steam', 'Dew', 'Fog']], ['Mount Kilimanjaro is in which country?', ['Tanzania', 'Kenya', 'Uganda', 'Ethiopia']],
    ['How many hours are in a day?', ['24', '12', '48', '20']], ['What is the boiling point of water in °C?', ['100', '90', '80', '120']],
    ['Which bird is a symbol of peace?', ['Dove', 'Eagle', 'Crow', 'Owl']], ['Which shape has three sides?', ['Triangle', 'Square', 'Circle', 'Pentagon']],
    ['What is the tallest animal?', ['Giraffe', 'Elephant', 'Camel', 'Ostrich']], ['Which sport uses a shuttlecock?', ['Badminton', 'Tennis', 'Squash', 'Volleyball']],
    ['What is 15 + 27?', ['42', '41', '43', '32']], ['Which is the hottest planet?', ['Venus', 'Mercury', 'Mars', 'Saturn']],
  ],
  init: function () {
    var qs = BG.shuffle(this.bank.slice()).slice(0, 12).map(function (q) { var correct = q[1][0]; var ch = BG.shuffle(q[1].slice()); return { p: q[0], ch: ch, ok: ch.indexOf(correct) }; });
    return { qs: qs, i: 0, t: 10, score: 0, right: 0, reveal: 0, picked: -1 };
  },
  answer: function (s, k) {
    if (s.reveal > 0) return; s.picked = k; s.reveal = 1.1;
    var q = s.qs[s.i]; if (k === q.ok) { s.score += 100 + Math.round(s.t * 40); s.right++; BG.sfx(880, 0.1, 'sine'); } else BG.sfx(160, 0.2, 'sawtooth', 0.04);
  },
  onDown: function (x, y, s) { for (var k = 0; k < 4; k++) { var by = 400 + k * 90; if (y > by && y < by + 76 && x > 30 && x < BG.W - 30) return this.answer(s, k); } },
  onKey: function (k, s) { var n = Number(k); if (n >= 1 && n <= 4) this.answer(s, n - 1); },
  update: function (dt, s) {
    if (s.reveal > 0) { s.reveal -= dt; if (s.reveal <= 0) { s.i++; s.t = 10; s.picked = -1; if (s.i >= s.qs.length) BG.over(s.score); } return; }
    s.t -= dt; if (s.t <= 0) { s.t = 0; this.answer(s, -1); }
  },
  draw: function (c, s) {
    c.fillStyle = '#1a1038'; c.fillRect(0, 0, BG.W, BG.H);
    if (!s.qs || s.i >= s.qs.length) return;
    var q = s.qs[s.i];
    BG.text('Question ' + (s.i + 1) + ' / ' + s.qs.length, 30, 50, 18, BG.theme.muted, 'left', '600');
    BG.text(String(s.score), BG.W - 30, 50, 26, '#fff', 'right', '800');
    BG.roundRect(30, 80, BG.W - 60, 10, 5, '#2e2357'); BG.roundRect(30, 80, (BG.W - 60) * (s.t / 10), 10, 5, s.t < 3 ? BG.theme.bad : BG.theme.accent);
    BG.wrapText(q.p, BG.W / 2, 200, BG.W - 70, 36, 28, '#fff');
    for (var k = 0; k < 4; k++) {
      var by = 400 + k * 90, col = '#2e2357';
      if (s.reveal > 0) col = k === q.ok ? '#15803d' : k === s.picked ? '#b91c1c' : '#2e2357';
      BG.roundRect(30, by, BG.W - 60, 76, 16, col); BG.text((k + 1) + '.  ' + q.ch[k], 56, by + 38, 22, '#fff', 'left', '700');
    }
  },
});
