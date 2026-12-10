// Coffee Tycoon — run a coffee house for 5 in-game days. Serve customers, buy upgrades, grow your earnings.
BG.game({
  title: 'Coffee Tycoon',
  instructions: 'Tap waiting customers to serve them before they leave. Spend earnings on upgrades between rushes. Highest total earnings after 5 days wins.',
  battle: true,
  init: function () {
    return { day: 1, dayT: 45, cash: 0, total: 0, queue: [], spawn: 1, served: 0, lost: 0, shop: false,
      up: { baristas: 1, speed: 1, price: 1, decor: 1 }, brewing: [] };
  },
  price: function (s) { return 3 + (s.up.price - 1) * 1.5; },
  costs: function (s) { return { baristas: 40 * s.up.baristas * s.up.baristas, speed: 30 * s.up.speed * s.up.speed, price: 35 * s.up.price * s.up.price, decor: 25 * s.up.decor * s.up.decor }; },
  onDown: function (x, y, s) {
    if (s.shop) {
      var keys = ['baristas', 'speed', 'price', 'decor'], cost = this.costs(s);
      for (var i = 0; i < 4; i++) { var by = 260 + i * 100; if (y > by && y < by + 84 && s.up[keys[i]] < 6 && s.cash >= cost[keys[i]]) { s.cash -= cost[keys[i]]; s.up[keys[i]]++; BG.sfx(990, 0.1, 'sine'); return; } }
      if (y > 680 && y < 740) { s.shop = false; s.day++; s.dayT = 45; s.queue = []; s.brewing = []; }
      return;
    }
    for (var j = 0; j < s.queue.length; j++) {
      var c = s.queue[j], cx = 60 + j * 72;
      if (!c.served && x > cx - 30 && x < cx + 30 && y > 470 && y < 580) {
        if (s.brewing.length >= s.up.baristas) { BG.sfx(200, 0.05); return; }
        c.served = true; s.brewing.push({ c: c, t: 2.2 / (1 + (s.up.speed - 1) * 0.35) }); BG.sfx(600, 0.05, 'triangle'); return;
      }
    }
  },
  update: function (dt, s) {
    if (s.shop) return;
    s.dayT -= dt;
    s.spawn -= dt;
    if (s.spawn <= 0 && s.queue.length < 6) { s.queue.push({ patience: 9 + s.up.decor * 1.5, max: 9 + s.up.decor * 1.5, kind: BG.randInt(0, 3) }); s.spawn = BG.rand(0.8, 2.0) / (1 + s.day * 0.15 + s.up.decor * 0.05); }
    for (var i = s.queue.length - 1; i >= 0; i--) { var c = s.queue[i]; if (c.served) continue; c.patience -= dt; if (c.patience <= 0) { s.queue.splice(i, 1); s.lost++; } }
    for (var k = s.brewing.length - 1; k >= 0; k--) {
      var b = s.brewing[k]; b.t -= dt;
      if (b.t <= 0) { var tip = b.c.patience / b.c.max > 0.6 ? 1 : 0; var earn = this.price(s) + tip; s.cash += earn; s.total += earn; s.served++; s.brewing.splice(k, 1); var qi = s.queue.indexOf(b.c); if (qi >= 0) s.queue.splice(qi, 1); BG.sfx(1200, 0.05, 'sine'); }
    }
    if (s.dayT <= 0) { if (s.day >= 5) return BG.over(Math.round(s.total * 10)); s.shop = true; }
  },
  drawShop: function (c, s) {
    BG.text('Day ' + s.day + ' complete!', BG.W / 2, 120, 34, '#fff', 'center', '800');
    BG.text('Cash: ' + s.cash.toFixed(0) + '  •  Total earned: ' + s.total.toFixed(0), BG.W / 2, 170, 18, BG.theme.warn);
    var keys = ['baristas', 'speed', 'price', 'decor'], names = ['Hire barista', 'Faster machine', 'Premium beans (+price)', 'Cosy décor (+patience)'], cost = this.costs(s);
    for (var i = 0; i < 4; i++) {
      var by = 260 + i * 100, k = keys[i], maxed = s.up[k] >= 6, can = !maxed && s.cash >= cost[k];
      BG.roundRect(30, by, BG.W - 60, 84, 16, can ? '#3f2a1d' : '#241a13');
      BG.text(names[i] + '  (Lv ' + s.up[k] + ')', 50, by + 30, 20, '#fff', 'left', '700');
      BG.text(maxed ? 'MAX' : 'Cost ' + cost[k], 50, by + 58, 16, can ? BG.theme.good : BG.theme.muted, 'left', '600');
    }
    BG.button('Open day ' + (s.day + 1) + ' →', BG.W / 2, 710, 240, 56);
  },
  draw: function (c, s) {
    c.fillStyle = '#1c120c'; c.fillRect(0, 0, BG.W, BG.H);
    if (!s.up) return;
    if (s.shop) return this.drawShop(c, s);
    BG.text('Day ' + s.day + '/5', 24, 40, 22, '#fff', 'left', '800'); BG.text('☕ ' + s.cash.toFixed(0), BG.W - 24, 40, 24, BG.theme.warn, 'right', '800');
    BG.roundRect(24, 66, BG.W - 48, 10, 5, '#3b2a20'); BG.roundRect(24, 66, (BG.W - 48) * Math.max(0, s.dayT) / 45, 10, 5, BG.theme.accent);
    BG.roundRect(20, 150, BG.W - 40, 200, 20, '#3f2a1d');
    for (var b = 0; b < s.up.baristas; b++) {
      var bx = 60 + b * 72, brew = s.brewing[b];
      c.fillStyle = '#e7c9a9'; c.beginPath(); c.arc(bx, 210, 18, 0, 7); c.fill(); BG.roundRect(bx - 18, 228, 36, 50, 8, BG.theme.primary);
      if (brew) { BG.roundRect(bx - 24, 290, 48, 8, 4, '#222'); BG.roundRect(bx - 24, 290, 48 * (1 - brew.t / (2.2 / (1 + (s.up.speed - 1) * 0.35))), 8, 4, BG.theme.good); }
    }
    BG.text('Baristas busy: ' + s.brewing.length + '/' + s.up.baristas, BG.W / 2, 330, 16, BG.theme.muted);
    c.fillStyle = '#5c3d2e'; c.fillRect(0, 400, BG.W, 30);
    var cols = ['#f87171', '#60a5fa', '#34d399', '#fbbf24'];
    s.queue.forEach(function (cu, j) {
      var cx = 60 + j * 72;
      c.fillStyle = '#f1d3b3'; c.beginPath(); c.arc(cx, 490, 18, 0, 7); c.fill(); BG.roundRect(cx - 20, 508, 40, 60, 10, cols[cu.kind]);
      if (!cu.served) { var p = cu.patience / cu.max; BG.roundRect(cx - 24, 580, 48, 8, 4, '#222'); BG.roundRect(cx - 24, 580, 48 * p, 8, 4, p > 0.5 ? BG.theme.good : p > 0.25 ? BG.theme.warn : BG.theme.bad); }
      else BG.text('☕', cx, 452, 22);
    });
    BG.text('Served ' + s.served + '   •   Walked out ' + s.lost, BG.W / 2, 650, 18, '#fff', 'center', '600');
    BG.text('Tap a customer to start their order', BG.W / 2, 700, 16, BG.theme.muted);
  },
});
