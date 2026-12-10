FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
RUN npm ci -w @ballose/api --include-workspace-root
COPY apps/api apps/api
COPY packages packages
RUN npm run build -w @ballose/api

FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
RUN npm ci -w @ballose/api --omit=dev --include-workspace-root && npm cache clean --force
COPY --from=build /app/apps/api/dist apps/api/dist
COPY apps/api/migrations apps/api/migrations
COPY packages/games/catalog.json packages/games/catalog.json
USER node
WORKDIR /app/apps/api
EXPOSE 4000
# Seed is idempotent (catalog, badges, plans); enable with SEED_ON_START=true
CMD ["sh", "-c", "if [ \"$SEED_ON_START\" = \"true\" ]; then node dist/db/seed.js; fi && exec node dist/server.js"]
