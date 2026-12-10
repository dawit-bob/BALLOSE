// Passenger / cPanel "Setup Node.js App" entry point (app root: apps/api).
require('./env.cjs');
import('./dist/server.js').catch((e) => { console.error(e); process.exit(1); });
