// Runs migrations + idempotent seed (games, badges, plans, quizzes). Usage: node seed.cjs
require('./env.cjs');
import('./dist/db/seed.js').then((m) => m.seed()).then(() => process.exit(0)).catch((e) => { console.error(e); process.exit(1); });
