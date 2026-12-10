import { pool, q } from '../db/pool.js';
import { finishTournament, seedKnockout } from '../modules/tournaments.js';
import { notify } from '../lib/audit.js';
const LOCK_ID = 74210091; // pg advisory lock: only one API instance runs jobs at a time
export async function runJobs(log) {
    const client = await pool.connect();
    try {
        const { rows: [{ locked }] } = await client.query('SELECT pg_try_advisory_lock($1) AS locked', [LOCK_ID]);
        if (!locked)
            return;
        try {
            // Tournaments: go live
            const starting = await q(`UPDATE tournaments SET status='live' WHERE status='scheduled' AND starts_at <= now() RETURNING id, format`);
            for (const t of starting)
                if (t.format === 'knockout')
                    await seedKnockout(t.id);
            // Tournaments: finish, and roll recurring ones forward
            const ending = await q(`SELECT * FROM tournaments WHERE status='live' AND ends_at <= now()`);
            for (const t of ending) {
                await finishTournament(t.id);
                const step = { daily: '1 day', weekly: '7 days', monthly: '1 month' }[t.cadence];
                if (step) {
                    await q(`INSERT INTO tournaments (tenant_id, title, description, game_id, format, cadence, team_based, visibility, region, max_participants, attempts_allowed,
              starts_at, ends_at, status, rules, prize_type, prize_description, eligibility, legal_reviewed, sponsor_campaign_id, created_by)
            SELECT tenant_id, title, description, game_id, format, cadence, team_based, visibility, region, max_participants, attempts_allowed,
              starts_at + $2::interval, ends_at + $2::interval, 'scheduled', rules, prize_type, prize_description, eligibility, legal_reviewed, sponsor_campaign_id, created_by
            FROM tournaments WHERE id=$1`, [t.id, step]);
                }
            }
            // Battles expire after 48h
            const expired = await q(`UPDATE battles SET status='expired' WHERE status IN ('pending','active') AND expires_at < now() RETURNING id, challenger_id`);
            for (const b of expired)
                await notify(b.challenger_id, 'battle_expired', { battleId: b.id });
            // Subscriptions: end at period end (3-day grace for mobile-money renewals)
            await q(`UPDATE subscriptions SET status='expired' WHERE status='active' AND current_period_end < now() - interval '3 days'`);
            await q(`UPDATE subscriptions SET status='cancelled' WHERE status='active' AND cancel_at_period_end AND current_period_end < now()`);
            await q(`UPDATE users u SET is_premium=false WHERE is_premium AND NOT EXISTS (SELECT 1 FROM subscriptions s WHERE s.user_id=u.id AND s.status='active')`);
            // Renewal reminders 3 days before period end
            const renew = await q(`SELECT s.id, s.user_id, s.plan_code FROM subscriptions s WHERE s.status='active' AND NOT s.cancel_at_period_end AND s.user_id IS NOT NULL
        AND s.current_period_end BETWEEN now() + interval '3 days' AND now() + interval '3 days 1 minute'`);
            for (const s of renew)
                await notify(s.user_id, 'renewal_reminder', { subscriptionId: s.id, plan: s.plan_code });
            // Campaigns: schedule → active → completed
            await q(`UPDATE campaigns SET status='active' WHERE status='scheduled' AND starts_at <= now()`);
            await q(`UPDATE campaigns SET status='completed' WHERE status='active' AND ends_at IS NOT NULL AND ends_at < now()`);
            // Abandoned sessions
            await q(`UPDATE play_sessions SET status='expired' WHERE status='open' AND started_at < now() - interval '2 hours'`);
        }
        finally {
            await client.query('SELECT pg_advisory_unlock($1)', [LOCK_ID]);
        }
    }
    catch (e) {
        log?.error(e, 'scheduler failed');
    }
    finally {
        client.release();
    }
}
export function startScheduler(log, everyMs = 60_000) {
    if (process.env.DISABLE_SCHEDULER === 'true')
        return;
    const tick = () => runJobs(log).catch(() => undefined);
    setTimeout(tick, 5_000);
    return setInterval(tick, everyMs);
}
//# sourceMappingURL=scheduler.js.map