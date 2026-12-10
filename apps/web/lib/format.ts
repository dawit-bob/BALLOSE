export function money(minor: number | null | undefined, currency = 'USD') {
  if (minor === null || minor === undefined) return '—';
  try { return new Intl.NumberFormat(undefined, { style: 'currency', currency, maximumFractionDigits: minor % 100 === 0 ? 0 : 2 }).format(minor / 100); }
  catch { return `${(minor / 100).toFixed(2)} ${currency}`; }
}
export function num(n: number | null | undefined) { return n === null || n === undefined ? '—' : new Intl.NumberFormat().format(n); }
export function ago(d: string | Date | null | undefined) {
  if (!d) return '';
  const s = (Date.now() - new Date(d).getTime()) / 1000;
  if (s < 0) return until(d);
  if (s < 60) return 'just now'; if (s < 3600) return `${Math.floor(s / 60)}m ago`; if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}
export function until(d: string | Date) {
  const s = (new Date(d).getTime() - Date.now()) / 1000;
  if (s <= 0) return 'now';
  if (s < 3600) return `in ${Math.ceil(s / 60)}m`; if (s < 86400) return `in ${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m`;
  return `in ${Math.floor(s / 86400)}d`;
}
export function dateTime(d: string | Date) { return new Date(d).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }); }
export function scoreFmt(score: any, slug?: string) {
  if (score === 'hidden') return '🔒 hidden';
  if (score === null || score === undefined) return '—';
  if (slug === 'highland-sprint') return (score / 100).toFixed(2) + 's';
  if (slug === 'slide-15') return score + 's';
  return num(score);
}
export const flag = (cc?: string | null) => cc && cc.length === 2 ? String.fromCodePoint(...[...cc.toUpperCase()].map((c) => 127397 + c.charCodeAt(0))) : '';
export const CATEGORY_ICONS: Record<string, string> = { arcade: '🕹️', action: '⚡', puzzle: '🧩', memory: '🧠', word: '🔤', football: '⚽', basketball: '🏀', sports: '🏃', trivia: '❓', brain: '🧮', educational: '🎓', simulation: '🏪', party: '🎉', board: '♟️', racing: '🏎️', strategy: '🗺️', casual: '🎈' };
