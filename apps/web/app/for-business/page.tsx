import Link from 'next/link';
export const metadata = { title: 'For business' };
export default function ForBusiness() {
  return <>
    <div className="hero"><div><h1>Play-to-experience marketing</h1><p>Replace ads people skip with experiences people choose: branded games, sponsored tournaments, live quiz shows and Daily Arena challenges — with consent-based lead capture and real-time analytics.</p>
      <div className="row"><Link href="/business" className="btn lg">Open business portal</Link><Link href="/support?topic=enterprise" className="btn lg secondary">Talk to sales</Link></div></div>
      <div className="card"><h3>Popular formats</h3><ul className="muted"><li>Reskin any Ballose game with your brand</li><li>Sponsor a weekly tournament or seasonal festival</li><li>Host a live quiz show for your customers</li><li>White-label: your own branded gaming platform</li></ul></div></div>
    <div className="grid cols-3 section">
      {[['Telecoms', 'Daily challenges that teach customers about bundles, with a branded portal for subscribers.'], ['Schools & training', 'Quiz competitions and educational games with private leaderboards.'], ['Events', 'Live game shows on the big screen with audience participation from phones.']].map(([t, d]) => <div key={t} className="card"><h3>{t}</h3><p className="muted">{d}</p></div>)}
    </div></>;
}
