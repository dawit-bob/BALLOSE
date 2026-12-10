/*!
 * Ballose Game SDK v1
 * Include in any HTML5 game: <script src="https://ballose.example/sdk/ballose-sdk.js"></script>
 *
 * Games run inside a sandboxed iframe. The SDK talks to the Ballose player shell with postMessage;
 * the shell owns authentication, play sessions and score submission, so games never see tokens.
 *
 *   const ctx = await Ballose.init();         // { player, branding, mode, locale, standalone }
 *   Ballose.gameStart();                      // call when gameplay begins
 *   Ballose.gameOver(score);                  // integer score; resolves with the server verdict
 *   Ballose.achievement('first_win');         // optional, game-defined
 *   await Ballose.save({ level: 3 });         // cloud save (signed-in players)
 *   const data = await Ballose.load();
 *   const ok = await Ballose.rewardedAd();    // optional rewarded ad; resolves true if completed
 *   Ballose.inviteBattle();                   // asks the shell to open the "Battle a Friend" sheet
 *   Ballose.on('pause'|'resume'|'mute'|'unmute', fn)
 */
(function (global) {
  'use strict';
  var PROTOCOL = 'ballose.v1';
  var parentWin = global.parent !== global ? global.parent : null;
  var pending = {};
  var listeners = {};
  var seq = 0;
  var context = null;
  var started = false;

  function send(type, payload, expectReply) {
    if (!parentWin) return Promise.resolve(null);
    var id = ++seq;
    parentWin.postMessage({ protocol: PROTOCOL, id: id, type: type, payload: payload || {} }, '*');
    if (!expectReply) return Promise.resolve(null);
    return new Promise(function (resolve) {
      pending[id] = resolve;
      setTimeout(function () { if (pending[id]) { delete pending[id]; resolve(null); } }, 10000);
    });
  }

  global.addEventListener('message', function (e) {
    var m = e.data;
    if (!m || m.protocol !== PROTOCOL || e.source !== parentWin) return;
    if (m.replyTo && pending[m.replyTo]) { pending[m.replyTo](m.payload); delete pending[m.replyTo]; return; }
    if (m.type && listeners[m.type]) listeners[m.type].forEach(function (fn) { try { fn(m.payload); } catch (err) { console.error(err); } });
  });

  function localBestKey() { return 'ballose_best_' + location.pathname; }

  var Ballose = {
    version: '1.0.0',
    init: function () {
      if (context) return Promise.resolve(context);
      if (!parentWin) {
        context = { standalone: true, player: null, branding: {}, mode: 'free', locale: navigator.language || 'en' };
        return Promise.resolve(context);
      }
      return send('init', { sdk: Ballose.version }, true).then(function (ctx) {
        context = ctx || { standalone: true, player: null, branding: {}, mode: 'free' };
        return context;
      });
    },
    gameStart: function () { started = true; return send('gameStart'); },
    gameOver: function (score) {
      score = Math.max(0, Math.floor(Number(score) || 0));
      started = false;
      if (!parentWin) {
        try {
          var best = Number(localStorage.getItem(localBestKey()) || 0);
          if (score > best) localStorage.setItem(localBestKey(), String(score));
        } catch (e) { /* storage unavailable */ }
        return Promise.resolve({ status: 'local', score: score });
      }
      return send('gameOver', { score: score }, true);
    },
    achievement: function (code) { return send('achievement', { code: String(code).slice(0, 40) }); },
    save: function (data) { return send('save', { data: data }, true); },
    load: function () { return send('load', {}, true).then(function (r) { return r ? r.data : null; }); },
    rewardedAd: function () { return send('rewardedAd', {}, true).then(function (r) { return !!(r && r.completed); }); },
    inviteBattle: function () { return send('inviteBattle'); },
    isPlaying: function () { return started; },
    on: function (evt, fn) { (listeners[evt] = listeners[evt] || []).push(fn); },
    context: function () { return context; },
  };

  global.Ballose = Ballose;
})(typeof window !== 'undefined' ? window : this);
