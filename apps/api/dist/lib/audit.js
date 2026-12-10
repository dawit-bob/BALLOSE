import { q, pool } from '../db/pool.js';
export async function audit(req, action, targetType, targetId, meta = {}, db = pool) {
    await q('INSERT INTO audit_logs (actor_id, action, target_type, target_id, meta, ip) VALUES ($1,$2,$3,$4,$5,$6)', [req?.user?.id ?? null, action, targetType ?? null, targetId ?? null, JSON.stringify(meta), req?.ip ?? null], db);
}
export async function track(name, data) {
    await q('INSERT INTO analytics_events (tenant_id, user_id, anon_id, name, game_id, campaign_id, props, country, device) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)', [data.tenantId ?? null, data.userId ?? null, data.anonId ?? null, name, data.gameId ?? null, data.campaignId ?? null, JSON.stringify(data.props ?? {}), data.country ?? null, data.device ?? null]);
}
export async function notify(userId, kind, payload, db = pool) {
    await q('INSERT INTO notifications (user_id, kind, payload) VALUES ($1,$2,$3)', [userId, kind, JSON.stringify(payload)], db);
}
export async function activity(userId, kind, payload, visibility = 'friends', db = pool) {
    await q('INSERT INTO activity (user_id, kind, payload, visibility) VALUES ($1,$2,$3,$4)', [userId, kind, JSON.stringify(payload), visibility], db);
}
//# sourceMappingURL=audit.js.map