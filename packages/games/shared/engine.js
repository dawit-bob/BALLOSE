/*!
 * Ballose Studio mini-engine: canvas scaling, input, loop, title/game-over screens, sound, theming.
 * Each original game calls BG.game({...}). Branded campaigns can recolour any game through Ballose.init().branding.
 */
(function (global) {
  'use strict';
  var BG = {};
  var theme = { primary: '#7c5cff', accent: '#22d3ee', bg: '#0e0b1f', text: '#ffffff', muted: '#9a96b8', good: '#34d399', bad: '#f87171', warn: '#fbbf24' };
  var canvas, ctx, W, H, scale = 1, dpr = 1;
  var state = 'title', game = null, last = 0, paused = false, muted = false, best = 0, lastScore = 0, verdict = null, brandName = '';
  var keys = {};

  BG.theme = theme;
  BG.rand = function (a, b) { return a + Math.random() * (b - a); };
  BG.randInt = function (a, b) { return Math.floor(BG.rand(a, b + 1)); };
  BG.clamp = function (v, a, b) { return Math.max(a, Math.min(b, v)); };
  BG.pick = function (arr) { return arr[Math.floor(Math.random() * arr.length)]; };
  BG.dist = function (ax, ay, bx, by) { return Math.hypot(ax - bx, ay - by); };
  BG.keys = keys;
  BG.shuffle = function (a) { for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; } return a; };

  var audio = null;
  BG.sfx = function (freq, dur, type, vol) {
    if (muted) return;
    try {
      audio = audio || new (global.AudioContext || global.webkitAudioContext)();
      var o = audio.createOscillator(), g = audio.createGain();
      o.type = type || 'square'; o.frequency.value = freq;
      g.gain.value = vol || 0.05;
      g.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + (dur || 0.1));
      o.connect(g); g.connect(audio.destination); o.start(); o.stop(audio.currentTime + (dur || 0.1));
    } catch (e) { /* audio unavailable */ }
  };

  BG.text = function (str, x, y, size, color, align, weight) {
    ctx.font = (weight || '700') + ' ' + (size || 20) + 'px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
    ctx.fillStyle = color || theme.text; ctx.textAlign = align || 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(str, x, y);
  };
  BG.wrapText = function (str, x, y, maxW, lh, size, color) {
    ctx.font = '500 ' + size + 'px system-ui, sans-serif'; ctx.fillStyle = color || theme.muted; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    var words = String(str).split(' '), line = '', yy = y;
    for (var i = 0; i < words.length; i++) {
      var test = line + words[i] + ' ';
      if (ctx.measureText(test).width > maxW && line) { ctx.fillText(line.trim(), x, yy); line = words[i] + ' '; yy += lh; } else line = test;
    }
    ctx.fillText(line.trim(), x, yy);
    return yy;
  };
  BG.roundRect = function (x, y, w, h, r, fill, stroke) {
    ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 2; ctx.stroke(); }
  };
  BG.button = function (label, x, y, w, h, color) {
    BG.roundRect(x - w / 2, y - h / 2, w, h, h / 2, color || theme.primary);
    BG.text(label, x, y + 1, Math.round(h * 0.42), '#fff');
    return { x: x - w / 2, y: y - h / 2, w: w, h: h };
  };
  BG.hit = function (r, x, y) { return r && x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h; };

  function resize() {
    dpr = Math.min(global.devicePixelRatio || 1, 2);
    var vw = global.innerWidth, vh = global.innerHeight;
    scale = Math.min(vw / W, vh / H);
    canvas.style.width = Math.floor(W * scale) + 'px';
    canvas.style.height = Math.floor(H * scale) + 'px';
    canvas.width = Math.floor(W * scale * dpr); canvas.height = Math.floor(H * scale * dpr);
    ctx.setTransform(scale * dpr, 0, 0, scale * dpr, 0, 0);
  }

  function toLogical(e) {
    var r = canvas.getBoundingClientRect();
    var p = e.touches ? e.touches[0] || e.changedTouches[0] : e;
    return { x: (p.clientX - r.left) / scale, y: (p.clientY - r.top) / scale };
  }

  var playBtn = null, againBtn = null, battleBtn = null;
  function begin() {
    state = 'play'; verdict = null;
    game.state = game.init ? game.init() || {} : {};
    BG.score = 0;
    if (global.Ballose) global.Ballose.gameStart();
    BG.sfx(660, 0.08, 'triangle');
  }

  BG.over = function (score) {
    if (state !== 'play') return;
    state = 'over'; lastScore = Math.floor(score);
    var higherIsBetter = game.scoreDirection !== 'asc';
    if (!best || (higherIsBetter ? lastScore > best : lastScore < best)) best = lastScore;
    BG.sfx(220, 0.3, 'sawtooth', 0.04);
    if (global.Ballose) global.Ballose.gameOver(lastScore).then(function (v) { verdict = v; });
  };

  function drawTitle() {
    ctx.fillStyle = theme.bg; ctx.fillRect(0, 0, W, H);
    if (game.drawBackground) game.drawBackground(ctx);
    ctx.fillStyle = 'rgba(0,0,0,0.45)'; ctx.fillRect(0, 0, W, H);
    if (brandName) BG.text(brandName + ' presents', W / 2, H * 0.2, 16, theme.accent, 'center', '600');
    BG.text(game.title, W / 2, H * 0.28, Math.min(48, W / (game.title.length * 0.55)), '#fff', 'center', '800');
    BG.wrapText(game.instructions || '', W / 2, H * 0.4, W * 0.8, 22, 16);
    playBtn = BG.button('Play', W / 2, H * 0.62, 180, 56);
    if (best) BG.text('Best: ' + best, W / 2, H * 0.74, 18, theme.muted, 'center', '600');
  }

  function drawOver() {
    ctx.fillStyle = 'rgba(8,6,20,0.78)'; ctx.fillRect(0, 0, W, H);
    BG.text(game.overTitle || 'Game over', W / 2, H * 0.26, 38, '#fff', 'center', '800');
    BG.text(game.formatScore ? game.formatScore(lastScore) : String(lastScore), W / 2, H * 0.38, 56, theme.accent, 'center', '800');
    var msg = '';
    if (verdict) {
      if (verdict.status === 'valid') msg = (verdict.personalBest ? 'New personal best! ' : '') + (verdict.xpGained ? '+' + verdict.xpGained + ' XP' : 'Score saved');
      else if (verdict.status === 'local') msg = 'Sign in on Ballose to save scores';
      else if (verdict.status) msg = 'Score not counted (' + (verdict.reason || verdict.status) + ')';
    } else if (global.Ballose && !global.Ballose.context()?.standalone) msg = 'Saving score...';
    if (msg) BG.text(msg, W / 2, H * 0.48, 17, theme.good, 'center', '600');
    againBtn = BG.button('Play again', W / 2, H * 0.62, 200, 54);
    battleBtn = global.Ballose && global.Ballose.context() && !global.Ballose.context().standalone && game.battle !== false ? BG.button('Challenge a friend', W / 2, H * 0.74, 240, 46, theme.accent) : null;
  }

  function frame(t) {
    var dt = Math.min(0.05, (t - last) / 1000 || 0); last = t;
    if (state === 'title') drawTitle();
    else {
      if (state === 'play' && !paused && game.update) game.update(dt, game.state);
      ctx.fillStyle = theme.bg; ctx.fillRect(0, 0, W, H);
      if (game.draw) game.draw(ctx, game.state);
      if (state === 'over') drawOver();
      if (paused && state === 'play') { ctx.fillStyle = 'rgba(0,0,0,.6)'; ctx.fillRect(0, 0, W, H); BG.text('Paused', W / 2, H / 2, 36); }
    }
    requestAnimationFrame(frame);
  }

  BG.game = function (def) {
    game = def; W = def.width || 480; H = def.height || 800;
    BG.W = W; BG.H = H;
    document.body.style.cssText = 'margin:0;background:#05040d;display:flex;align-items:center;justify-content:center;height:100vh;overflow:hidden;touch-action:none;user-select:none;-webkit-user-select:none';
    canvas = document.createElement('canvas'); ctx = canvas.getContext('2d');
    BG.ctx = ctx; BG.canvas = canvas;
    document.body.appendChild(canvas);
    resize(); global.addEventListener('resize', resize);

    var down = function (e) {
      e.preventDefault();
      var p = toLogical(e);
      if (state === 'title') { if (BG.hit(playBtn, p.x, p.y)) begin(); return; }
      if (state === 'over') {
        if (BG.hit(againBtn, p.x, p.y)) begin();
        else if (BG.hit(battleBtn, p.x, p.y) && global.Ballose) global.Ballose.inviteBattle();
        return;
      }
      if (game.onDown) game.onDown(p.x, p.y, game.state);
    };
    canvas.addEventListener('mousedown', down);
    canvas.addEventListener('touchstart', down, { passive: false });
    var move = function (e) { if (state === 'play' && game.onMove) { var p = toLogical(e); game.onMove(p.x, p.y, game.state); } };
    canvas.addEventListener('mousemove', move);
    canvas.addEventListener('touchmove', function (e) { e.preventDefault(); move(e); }, { passive: false });
    var up = function (e) { if (state === 'play' && game.onUp) { var p = toLogical(e); game.onUp(p.x, p.y, game.state); } };
    canvas.addEventListener('mouseup', up);
    canvas.addEventListener('touchend', up);
    global.addEventListener('keydown', function (e) {
      keys[e.key] = true;
      if ((e.key === ' ' || e.key === 'Enter') && state !== 'play') { e.preventDefault(); begin(); return; }
      if (e.key === 'p' || e.key === 'Escape') paused = !paused;
      if (state === 'play' && game.onKey) { if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].indexOf(e.key) >= 0) e.preventDefault(); game.onKey(e.key, game.state); }
    });
    global.addEventListener('keyup', function (e) { keys[e.key] = false; if (state === 'play' && game.onKeyUp) game.onKeyUp(e.key, game.state); });
    document.addEventListener('visibilitychange', function () { if (document.hidden && state === 'play') paused = true; });

    if (global.Ballose) {
      global.Ballose.on('pause', function () { paused = true; });
      global.Ballose.on('resume', function () { paused = false; });
      global.Ballose.on('mute', function () { muted = true; });
      global.Ballose.on('unmute', function () { muted = false; });
      global.Ballose.init().then(function (c) {
        var b = (c && c.branding) || {};
        if (b.primaryColor) theme.primary = b.primaryColor;
        if (b.secondaryColor) theme.accent = b.secondaryColor;
        if (b.brandName) brandName = b.brandName;
        if (def.onBranding) def.onBranding(b);
      });
    }
    requestAnimationFrame(frame);
  };

  BG.isPlaying = function () { return state === 'play'; };
  global.BG = BG;
})(window);
