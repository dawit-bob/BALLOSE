#!/usr/bin/env bash
# Builds the prebuilt runtime bundle for cPanel hosting and pushes it to the `deploy` branch.
# Usage: scripts/build-cpanel-bundle.sh [web-api-url]   (default https://ballose-api.elbasgateway.com)
set -euo pipefail
API=${1:-https://ballose-api.elbasgateway.com}
ROOT=$(cd "$(dirname "$0")/.." && pwd); OUT=$(mktemp -d)
cd "$ROOT"
npm run build -w @ballose/api
(cd apps/web && rm -rf .next && API_URL=$API NEXT_PUBLIC_API_WS_URL=${API/https/wss} npx next build)
git clone -q --depth 1 -b deploy "$(git remote get-url origin)" "$OUT"
rm -rf "$OUT/web" "$OUT/apps/api/dist" "$OUT/apps/api/migrations"
mkdir -p "$OUT/web"
cp -r apps/web/.next/standalone/. "$OUT/web/"
cp -r apps/web/.next/static "$OUT/web/apps/web/.next/static"
cp -r apps/web/public "$OUT/web/apps/web/public"
cp -r apps/api/dist apps/api/migrations "$OUT/apps/api/"
cp packages/games/catalog.json "$OUT/packages/games/"
node -e "const p=require('./apps/api/package.json');const f='$OUT/package.json';const o=require(f);o.dependencies=p.dependencies;require('fs').writeFileSync(f,JSON.stringify(o,null,2))"
(cd "$OUT" && npm install --omit=dev --no-audit --no-fund && git add -A && git commit -qm "Bundle from main $(git -C "$ROOT" rev-parse --short HEAD)" && git push -q)
echo "Pushed deploy bundle. On the server: cd ~/ballose && git pull && (cd apps/api && node seed.cjs) && restart both apps."
