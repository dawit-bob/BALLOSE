import { one, q } from '../db/pool.js';

export async function areFriends(a: string, b: string): Promise<boolean> {
  const r = await one(`SELECT 1 FROM friendships WHERE status='accepted' AND
    ((requester_id=$1 AND addressee_id=$2) OR (requester_id=$2 AND addressee_id=$1))`, [a, b]);
  return !!r;
}

export async function isBlockedEitherWay(a: string, b: string): Promise<boolean> {
  const r = await one('SELECT 1 FROM blocks WHERE (blocker_id=$1 AND blocked_id=$2) OR (blocker_id=$2 AND blocked_id=$1)', [a, b]);
  return !!r;
}

export async function friendIds(userId: string): Promise<string[]> {
  const rows = await q<{ id: string }>(`
    SELECT CASE WHEN requester_id=$1 THEN addressee_id ELSE requester_id END AS id
    FROM friendships WHERE status='accepted' AND (requester_id=$1 OR addressee_id=$1)`, [userId]);
  return rows.map((r) => r.id);
}

/** Very small profanity / contact-info filter used on user-generated text before it is shown to others. */
const BLOCKLIST = ['fuck', 'shit', 'bitch', 'cunt', 'nigger', 'faggot', 'whore', 'slut', 'retard'];
export function screenText(text: string): { clean: string; flagged: boolean; reasons: string[] } {
  const reasons: string[] = [];
  let clean = text;
  for (const w of BLOCKLIST) {
    const re = new RegExp(`\\b${w}\\w*`, 'gi');
    if (re.test(clean)) { reasons.push('profanity'); clean = clean.replace(re, (m) => '*'.repeat(m.length)); }
  }
  if (/(\+?\d[\d\s-]{7,}\d)/.test(text)) reasons.push('phone_number');
  if (/[\w.+-]+@[\w-]+\.[\w.]+/.test(text)) reasons.push('email_address');
  if (/(snap(chat)?|whatsapp|telegram|insta(gram)?|discord)\s*[:@]/i.test(text)) reasons.push('off_platform_contact');
  return { clean, flagged: reasons.length > 0, reasons: [...new Set(reasons)] };
}
