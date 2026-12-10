import pg from 'pg';
import { config } from '../config.js';
// Return bigint/numeric as JS numbers (safe for our ranges: scores < 2^53, money in minor units).
pg.types.setTypeParser(20, (v) => Number(v));
pg.types.setTypeParser(1700, (v) => Number(v));
// DATE columns stay 'YYYY-MM-DD' strings so the server's local time zone can never shift them.
pg.types.setTypeParser(1082, (v) => v);
export const pool = new pg.Pool({ connectionString: config.databaseUrl, max: Number(process.env.DB_POOL_MAX ?? 10) });
export async function q(text, params = [], db = pool) {
    const res = await db.query(text, params);
    return res.rows;
}
export async function one(text, params = [], db = pool) {
    const rows = await q(text, params, db);
    return rows[0];
}
export async function tx(fn) {
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        const out = await fn(client);
        await client.query('COMMIT');
        return out;
    }
    catch (e) {
        await client.query('ROLLBACK');
        throw e;
    }
    finally {
        client.release();
    }
}
//# sourceMappingURL=pool.js.map