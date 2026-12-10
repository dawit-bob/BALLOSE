import { config } from '../config.js';
import { screenText } from './social.js';

/**
 * AI provider abstraction.
 * - 'anthropic': calls the Anthropic Messages API (set ANTHROPIC_API_KEY).
 * - 'local': deterministic templates and a curated question bank. Used in dev/test and as a fallback if the API fails.
 * Every AI-generated quiz is stored as pending review; a human moderator approves it before players see it.
 */

export interface TriviaQuestion { prompt: string; choices: string[]; correctIndex: number; explanation?: string }

async function anthropic(system: string, user: string, maxTokens = 1500): Promise<string> {
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': config.ai.anthropicKey!, 'anthropic-version': '2023-06-01' },
    body: JSON.stringify({ model: config.ai.model, max_tokens: maxTokens, system, messages: [{ role: 'user', content: user }] }),
  });
  if (!res.ok) throw new Error(`AI provider error ${res.status}`);
  const data: any = await res.json();
  return (data.content ?? []).map((c: any) => c.text ?? '').join('');
}

const HOST_TEMPLATES: Record<string, string[]> = {
  welcome: ['Welcome to {title}! {audience} players are in the room. Get ready!', 'Lights up! It\'s time for {title}. Sharpen those reflexes!'],
  question: ['Question {n} of {total}. Think fast!', 'Here comes question {n}. The clock is ticking!'],
  reveal: ['Let\'s see who got it! {leader} is leading the pack.', 'Answers are in! Keep an eye on {leader}.'],
  ended: ['That\'s a wrap! Congratulations {winner}. See you at the next show!', 'Show over! {winner} takes the crown today.'],
  explain: ['Here\'s how to play: {instructions}'],
};

export async function hostLine(kind: keyof typeof HOST_TEMPLATES, vars: Record<string, unknown>): Promise<string> {
  const pool = HOST_TEMPLATES[kind] ?? ['Let\'s go!'];
  const t = pool[Math.floor(Math.random() * pool.length)];
  return t.replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? (k === 'leader' || k === 'winner' ? 'our top player' : '')));
}

/** Validates AI output so malformed, unsafe or ambiguous questions never reach review. */
export function validateTrivia(items: unknown): { ok: TriviaQuestion[]; rejected: { item: unknown; reason: string }[] } {
  const ok: TriviaQuestion[] = []; const rejected: { item: unknown; reason: string }[] = [];
  if (!Array.isArray(items)) return { ok, rejected: [{ item: items, reason: 'not_array' }] };
  for (const it of items as any[]) {
    const reason =
      typeof it?.prompt !== 'string' || it.prompt.length < 8 || it.prompt.length > 300 ? 'bad_prompt'
      : !Array.isArray(it.choices) || it.choices.length !== 4 || it.choices.some((c: any) => typeof c !== 'string' || !c.trim()) ? 'bad_choices'
      : new Set(it.choices.map((c: string) => c.trim().toLowerCase())).size !== 4 ? 'duplicate_choices'
      : !Number.isInteger(it.correctIndex) || it.correctIndex < 0 || it.correctIndex > 3 ? 'bad_answer'
      : [it.prompt, ...it.choices, it.explanation ?? ''].some((s: string) => screenText(s).flagged) ? 'unsafe_text'
      : null;
    if (reason) rejected.push({ item: it, reason });
    else ok.push({ prompt: it.prompt.trim(), choices: it.choices.map((c: string) => c.trim()), correctIndex: it.correctIndex, explanation: it.explanation?.slice(0, 500) });
  }
  return { ok, rejected };
}

export async function generateTrivia(topic: string, count: number, ageRating: string, language: string): Promise<{ provider: string; questions: TriviaQuestion[]; rejected: number }> {
  if (config.ai.provider === 'anthropic' && config.ai.anthropicKey) {
    try {
      const sys = `You write fair, factual multiple-choice trivia for a family-friendly game platform. Audience rating: ${ageRating} (E = all ages). ` +
        `Avoid violence, sexual content, politics, religion-as-debate, and anything ambiguous or time-sensitive. Each question has exactly 4 choices and exactly one correct answer. ` +
        `Reply with ONLY a JSON array of objects: {"prompt": string, "choices": [4 strings], "correctIndex": 0-3, "explanation": short string}. Write in language code "${language}".`;
      const text = await anthropic(sys, `Write ${count} trivia questions about: ${topic}`);
      const json = JSON.parse(text.slice(text.indexOf('['), text.lastIndexOf(']') + 1));
      const v = validateTrivia(json);
      return { provider: 'anthropic', questions: v.ok.slice(0, count), rejected: v.rejected.length };
    } catch {
      /* fall through to local bank */
    }
  }
  const { QUESTION_BANK } = await import('../db/questionBank.js');
  const t = topic.toLowerCase();
  const matches = QUESTION_BANK.filter((qq) => qq.tags.some((tag) => t.includes(tag) || tag.includes(t)));
  const pool = (matches.length >= count ? matches : [...matches, ...QUESTION_BANK.filter((x) => !matches.includes(x))]);
  const shuffled = [...pool].sort(() => Math.random() - 0.5).slice(0, count);
  return { provider: 'local', questions: shuffled.map(({ tags, ...qq }) => qq), rejected: 0 };
}
