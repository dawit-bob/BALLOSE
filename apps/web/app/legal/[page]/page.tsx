import { notFound } from 'next/navigation';

// DRAFT TEMPLATES — must be reviewed and completed by qualified lawyers for each launch market before going live.
const PAGES: Record<string, { title: string; body: string[] }> = {
  terms: { title: 'Terms of Service (draft)', body: [
    'These draft terms describe how Ballose may be used. They are a template and are not yet legally reviewed.',
    'Accounts: you must provide accurate information, including your year of birth. Players under the local age of digital consent need a parent or guardian’s permission.',
    'Fair play: cheating, exploiting bugs, automating play, sharing accounts to manipulate rankings, or harassing others can lead to removed scores, disqualification or suspension.',
    'Virtual items: XP, levels, badges and cosmetic items have no monetary value, cannot be exchanged for cash and cannot be transferred.',
    'User content: you keep ownership of quizzes and content you create, and grant Ballose a licence to host and show it. Content must follow our community rules and is moderated before publication.',
    'Purchases and subscriptions: prices are shown before you pay. Subscriptions renew until cancelled; cancelling keeps access until the end of the paid period. Refund rights depend on your local consumer law.',
    'Third-party games are provided by their developers under licence. Sponsored content is always labelled.',
  ] },
  privacy: { title: 'Privacy Policy (draft)', body: [
    'Draft for legal review (GDPR, UK GDPR, COPPA, Ethiopia’s Personal Data Protection Proclamation No. 1321/2024, Kenya DPA 2019 and others as applicable).',
    'What we collect: account details (email, username, year of birth, optional country), gameplay data (sessions, scores, progress), social data (friends, messages), payments metadata (never full card numbers), device and usage analytics.',
    'Why: to run the service, keep competitions fair, keep players safe, personalise recommendations, process payments, and — only with your opt-in — marketing.',
    'Children: under-18 accounts get protective defaults; we do not serve personalised ads to minors and do not share minors’ data with sponsors.',
    'Sponsors: we only share data with a sponsor when you tick a consent box on that sponsor’s campaign. You can withdraw consent at any time.',
    'Your rights: access, export, correction, deletion and objection. Use Settings → Your data, or contact support.',
    'Retention: we keep data while your account is active and as required for legal, tax and fraud-prevention purposes.',
  ] },
  safety: { title: 'Safety & parents', body: [
    'Under-18 accounts: private profile by default, no direct messages, hidden from player search, no personalised ads, purchases need parental approval, and adults cannot send them friend requests.',
    'Reporting: every profile, review, quiz and message can be reported. Child-safety reports are prioritised for immediate review.',
    'Moderation: all creator content, game builds and sponsored campaigns are reviewed by people before going live; chat and names are automatically filtered.',
    'Healthy play: we design for genuine fun, not compulsion. There are no loot boxes, no gambling mechanics and daily XP from repeated play is capped.',
  ] },
  'competition-rules': { title: 'General competition rules (draft)', body: [
    'Every competition page lists its own rules, dates, eligibility and prizes. Where they differ, the competition page applies.',
    'Only scores from server-verified sessions count. Flagged sessions are reviewed by a moderator; our decision after review is final, subject to the dispute process.',
    'One account per person. Collusion, multi-accounting and automation lead to disqualification.',
    'Real-world prizes are only offered in competitions that have passed legal review, are skill-based, and publish eligibility (age, location) and how winners are verified. No purchase is necessary to enter.',
    'Disputes: raise a dispute from the competition page within 7 days of it ending.',
  ] },
};

export function generateStaticParams() { return Object.keys(PAGES).map((page) => ({ page })); }

export default async function Legal({ params }: { params: Promise<{ page: string }> }) {
  const { page } = await params;
  const p = PAGES[page];
  if (!p) notFound();
  return <div className="card pad-lg" style={{ maxWidth: 820, margin: '0 auto' }}><h1>{p.title}</h1>{p.body.map((x, i) => <p key={i} className="muted">{x}</p>)}</div>;
}
