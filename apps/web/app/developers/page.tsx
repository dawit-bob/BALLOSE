import Link from 'next/link';
export const metadata = { title: 'For game developers' };
export default function Developers() {
  return <>
    <div className="hero"><div><h1>Publish your HTML5 games to Ballose</h1><p>Reach players across Africa and the world on mobile and desktop. Upload a zip, integrate our one-file SDK, and earn a share of ad and subscription revenue.</p>
      <div className="row"><Link href="/developer" className="btn lg">Open developer portal</Link><Link href="/support" className="btn lg secondary">Ask a question</Link></div></div>
      <div className="card"><h3>What you get</h3><ul className="muted"><li>Revenue share on ads and the Premium pool, by play time</li><li>Leaderboards, battles, tournaments & Daily Arena placement</li><li>Cloud saves, achievements and analytics</li><li>Transparent monthly statements</li></ul></div></div>
    <div className="grid cols-3 section">
      {[['1. Create', 'Register your studio and add your game details and anti-cheat bounds.'], ['2. Integrate', 'Add the Ballose SDK: init, gameStart, gameOver(score). That’s it.'], ['3. Ship', 'Upload a zip or HTTPS URL. Our team reviews quality, safety and rights.']].map(([t, d]) => <div key={t} className="card"><h3>{t}</h3><p className="muted">{d}</p></div>)}
    </div></>;
}
