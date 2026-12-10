// Builds the original game portfolio into a static folder: index.html + cover.svg per game, shared engine, SDK.
// Usage: node packages/games/build.mjs [outDir]   (default: apps/web/public)
import { readFileSync, writeFileSync, mkdirSync, copyFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const out = path.resolve(process.argv[2] ?? path.join(here, '../../apps/web/public'));
const catalog = JSON.parse(readFileSync(path.join(here, 'catalog.json'), 'utf8'));

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

function hash(s) { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; }

function cover(g) {
  const [a, b] = g.palette; const h = hash(g.slug);
  const shapes = [];
  for (let i = 0; i < 7; i++) {
    const x = (h >> (i * 3)) % 400, y = (h >> (i * 2)) % 300, r = 20 + ((h >> i) % 70);
    shapes.push(i % 2 ? `<circle cx="${x}" cy="${y}" r="${r}" fill="#fff" opacity="${0.05 + (i % 3) * 0.03}"/>` : `<rect x="${x}" y="${y}" width="${r * 1.4}" height="${r * 1.4}" rx="${r / 3}" transform="rotate(${(h >> i) % 45} ${x} ${y})" fill="${b}" opacity="0.35"/>`);
  }
  const words = g.title.split(' ');
  const lines = words.length > 1 && g.title.length > 11 ? [words.slice(0, Math.ceil(words.length / 2)).join(' '), words.slice(Math.ceil(words.length / 2)).join(' ')] : [g.title];
  const text = lines.map((l, i) => `<text x="200" y="${150 + (i - (lines.length - 1) / 2) * 54}" text-anchor="middle" dominant-baseline="middle" font-family="system-ui,Segoe UI,Roboto,sans-serif" font-weight="900" font-size="${l.length > 10 ? 44 : 52}" fill="#fff" stroke="rgba(0,0,0,.25)" stroke-width="2" paint-order="stroke">${esc(l)}</text>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300" width="400" height="300">
<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs>
<rect width="400" height="300" fill="url(#g)"/>${shapes.join('')}${text}
<text x="200" y="272" text-anchor="middle" font-family="system-ui,sans-serif" font-weight="700" font-size="14" fill="rgba(255,255,255,.75)" letter-spacing="3">${esc(g.category.toUpperCase())}</text>
</svg>`;
}

function html(g) {
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no">
<title>${esc(g.title)} — Ballose</title>
<meta name="description" content="${esc(g.short)}">
<meta http-equiv="Content-Security-Policy" content="default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'none'; media-src 'self' data:">
</head><body>
<script src="/sdk/ballose-sdk.js"></script>
<script src="/games/shared/engine.js"></script>
<script src="/games/${g.slug}/game.js"></script>
</body></html>`;
}

mkdirSync(path.join(out, 'games/shared'), { recursive: true });
mkdirSync(path.join(out, 'sdk'), { recursive: true });
copyFileSync(path.join(here, 'shared/engine.js'), path.join(out, 'games/shared/engine.js'));
copyFileSync(path.join(here, '../sdk/ballose-sdk.js'), path.join(out, 'sdk/ballose-sdk.js'));
for (const g of catalog) {
  const dir = path.join(out, 'games', g.slug);
  mkdirSync(dir, { recursive: true });
  const src = path.join(here, g.slug, 'game.js');
  if (!existsSync(src)) throw new Error(`Missing ${src}`);
  copyFileSync(src, path.join(dir, 'game.js'));
  writeFileSync(path.join(dir, 'index.html'), html(g));
  writeFileSync(path.join(dir, 'cover.svg'), cover(g));
}
console.log(`Built ${catalog.length} games into ${out}`);
