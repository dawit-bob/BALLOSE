# Ballose — prebuilt runtime bundle (deploy branch)

Generated from `main` for cPanel / CloudLinux "Setup Node.js App" hosting. Do not edit by hand.

- `apps/api/app.cjs` — API entry (app root `apps/api`). `node seed.cjs` runs migrations + seed.
- `web/apps/web/server.js` — website entry (app root `web/apps/web`), built for https://ballose-api.elbasgateway.com.
- `node_modules/` — API runtime dependencies; `web/node_modules/` — website dependencies.
Configuration comes from environment variables (see `.env.example` on main). Secrets are never committed.
