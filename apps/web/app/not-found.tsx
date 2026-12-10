import Link from 'next/link';
export default function NotFound() { return <div className="card pad-lg center" style={{ maxWidth: 480, margin: '40px auto' }}><div style={{ fontSize: 60 }}>🕹️</div><h1>Game over… for this page</h1><p className="muted">We couldn’t find what you were looking for.</p><Link href="/" className="btn">Back to Ballose</Link></div>; }
