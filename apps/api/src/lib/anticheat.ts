/**
 * Server-side score validation.
 *
 * Browser games run on the player's device, so no client-side secret can be trusted. Instead every score
 * must belong to a server-issued session and pass plausibility checks measured on the server clock.
 * Sessions that fail are stored as 'flagged' or 'rejected' and never count for leaderboards, challenges,
 * battles or tournaments. Flagged sessions appear in the admin fraud queue for human review.
 */
export interface SessionCheckInput {
  startedAt: Date;
  now: Date;
  score: number;
  clientMs: number;
  game: { min_session_ms: number; max_score_per_second: number; max_score: number | null; score_time_unit_ms?: number | null };
  recentSessionsLastMinute: number;
  /** 99th percentile of valid scores for this game, if enough data exists */
  p99?: number | null;
}

export interface SessionVerdict {
  status: 'valid' | 'flagged' | 'rejected';
  reason?: string;
}

export const MAX_SESSION_MS = 2 * 60 * 60 * 1000;
const CLOCK_TOLERANCE_MS = 5000;

export function judgeSession(i: SessionCheckInput): SessionVerdict {
  const serverMs = i.now.getTime() - i.startedAt.getTime();
  if (!Number.isFinite(i.score) || i.score < 0 || !Number.isInteger(i.score)) return { status: 'rejected', reason: 'invalid_score' };
  if (serverMs > MAX_SESSION_MS) return { status: 'rejected', reason: 'session_expired' };
  if (serverMs < i.game.min_session_ms) return { status: 'rejected', reason: 'too_fast' };
  if (i.clientMs > serverMs + CLOCK_TOLERANCE_MS) return { status: 'rejected', reason: 'clock_mismatch' };
  if (i.game.max_score !== null && i.score > i.game.max_score) return { status: 'rejected', reason: 'above_max_score' };
  if (i.game.score_time_unit_ms) {
    // Time-scored game: the claimed time can't exceed the session, nor be much shorter than it
    // (allows up to 20 s of menus/loading inside the session).
    const claimedMs = i.score * i.game.score_time_unit_ms;
    if (claimedMs > serverMs + CLOCK_TOLERANCE_MS) return { status: 'rejected', reason: 'time_exceeds_session' };
    if (claimedMs < serverMs - 20_000) return { status: 'flagged', reason: 'time_shorter_than_session' };
    if (claimedMs < i.game.min_session_ms) return { status: 'rejected', reason: 'too_fast' };
    return { status: 'valid' };
  }
  const rate = i.score / Math.max(1, serverMs / 1000);
  if (rate > i.game.max_score_per_second) return { status: 'flagged', reason: 'implausible_rate' };
  if (i.recentSessionsLastMinute > 20) return { status: 'flagged', reason: 'session_flood' };
  if (i.p99 && i.p99 > 0 && i.score > i.p99 * 5) return { status: 'flagged', reason: 'statistical_outlier' };
  return { status: 'valid' };
}
