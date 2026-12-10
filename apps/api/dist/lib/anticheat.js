export const MAX_SESSION_MS = 2 * 60 * 60 * 1000;
const CLOCK_TOLERANCE_MS = 5000;
export function judgeSession(i) {
    const serverMs = i.now.getTime() - i.startedAt.getTime();
    if (!Number.isFinite(i.score) || i.score < 0 || !Number.isInteger(i.score))
        return { status: 'rejected', reason: 'invalid_score' };
    if (serverMs > MAX_SESSION_MS)
        return { status: 'rejected', reason: 'session_expired' };
    if (serverMs < i.game.min_session_ms)
        return { status: 'rejected', reason: 'too_fast' };
    if (i.clientMs > serverMs + CLOCK_TOLERANCE_MS)
        return { status: 'rejected', reason: 'clock_mismatch' };
    if (i.game.max_score !== null && i.score > i.game.max_score)
        return { status: 'rejected', reason: 'above_max_score' };
    if (i.game.score_time_unit_ms) {
        // Time-scored game: the claimed time can't exceed the session, nor be much shorter than it
        // (allows up to 20 s of menus/loading inside the session).
        const claimedMs = i.score * i.game.score_time_unit_ms;
        if (claimedMs > serverMs + CLOCK_TOLERANCE_MS)
            return { status: 'rejected', reason: 'time_exceeds_session' };
        if (claimedMs < serverMs - 20_000)
            return { status: 'flagged', reason: 'time_shorter_than_session' };
        if (claimedMs < i.game.min_session_ms)
            return { status: 'rejected', reason: 'too_fast' };
        return { status: 'valid' };
    }
    const rate = i.score / Math.max(1, serverMs / 1000);
    if (rate > i.game.max_score_per_second)
        return { status: 'flagged', reason: 'implausible_rate' };
    if (i.recentSessionsLastMinute > 20)
        return { status: 'flagged', reason: 'session_flood' };
    if (i.p99 && i.p99 > 0 && i.score > i.p99 * 5)
        return { status: 'flagged', reason: 'statistical_outlier' };
    return { status: 'valid' };
}
//# sourceMappingURL=anticheat.js.map