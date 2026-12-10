import { readdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { pool } from './pool.js';
const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../migrations');
export async function migrate(log = true) {
    await pool.query(`CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())`);
    const files = (await readdir(dir)).filter((f) => f.endsWith('.sql')).sort();
    const applied = new Set((await pool.query('SELECT name FROM schema_migrations')).rows.map((r) => r.name));
    for (const f of files) {
        if (applied.has(f))
            continue;
        const sql = await readFile(path.join(dir, f), 'utf8');
        const client = await pool.connect();
        try {
            await client.query('BEGIN');
            await client.query(sql);
            await client.query('INSERT INTO schema_migrations(name) VALUES ($1)', [f]);
            await client.query('COMMIT');
            if (log)
                console.log(`applied ${f}`);
        }
        catch (e) {
            await client.query('ROLLBACK');
            throw new Error(`Migration ${f} failed: ${e.message}`);
        }
        finally {
            client.release();
        }
    }
}
if (import.meta.url === `file://${process.argv[1]}`) {
    migrate().then(() => pool.end()).catch((e) => { console.error(e); process.exit(1); });
}
//# sourceMappingURL=migrate.js.map