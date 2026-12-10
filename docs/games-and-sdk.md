# Game portfolio & SDK

## Original portfolio (22 games, all Ballose Studio originals)
| Category | Games |
|---|---|
| Arcade / action (6) | Sky Hopper, Brick Blitz, Astro Drift, Snake Rush, Neon Stack, Star Dash |
| Puzzle / brain / word (6) | Tile Fusion, Pair Up, Color Flood, Slide 15, Mine Sweep, Word Scramble |
| Sports (3) | Penalty Pro, Hoop Shot, Highland Sprint |
| Trivia / educational (3) | Brain Blitz, Number Ninja, Capital Quest |
| Simulation (1) | Coffee Tycoon |
| Party / board (3) | Reaction Duel, Tap Frenzy, Four in a Row (minimax AI) |

Each game is plain JavaScript on Canvas 2D on top of `packages/games/shared/engine.js`. That engine handles DPR-aware scaling, touch, mouse and keyboard input, title and game-over screens, sound and branding hooks. Games are tiny (most under 10 KB), load instantly on 3G, and can be **reskinned for sponsors** through `Ballose.init().branding` (primary/accent colours and brand name).

`packages/games/catalog.json` holds metadata and per-game anti-cheat bounds (`sps` = max score per second, `minMs`, `max`, `direction`, `timeUnitMs`). `node packages/games/build.mjs` generates `index.html`, a `cover.svg` and the SDK copy into `apps/web/public`.

Next 18 titles toward the 40-game target are on the roadmap (racing, music/rhythm, idle, card games, real-time 2-player).

## Ballose SDK (`packages/sdk/ballose-sdk.js`)
```html
<script src="/sdk/ballose-sdk.js"></script>
<script>
  const ctx = await Ballose.init();          // { player, branding, mode, locale, standalone }
  Ballose.gameStart();                       // gameplay begins → server session created
  const verdict = await Ballose.gameOver(1234);  // { status: valid|flagged|rejected|local, xpGained, personalBest, ... }
  await Ballose.save({ level: 3 }); const data = await Ballose.load();
  const watched = await Ballose.rewardedAd();
  Ballose.inviteBattle();
  Ballose.on('pause', fn); Ballose.on('resume', fn); Ballose.on('mute', fn);
</script>
```
Protocol: `postMessage({ protocol: 'ballose.v1', id, type, payload })`; replies carry `replyTo`. The shell (web player) validates `event.source === iframe.contentWindow`. Outside Ballose (standalone), the SDK falls back to local best scores, so a game can be tested by opening its `index.html` directly.

## Developer submission rules
See the Developer portal → "SDK & guidelines" tab: zip with root `index.html`, ≤100 MB, allowed file types only, mobile and desktop support, no external ads/trackers/links, age-appropriate content, rights confirmation, realistic anti-cheat bounds.
