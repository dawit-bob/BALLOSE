'use client';
import Link from 'next/link';
import { useState } from 'react';
import { useApi } from '../../lib/hooks';
import { Empty } from '../../components/ui';

export default function Quizzes() {
  const [q, setQ] = useState('');
  const { data } = useApi<any[]>(`/quizzes${q ? `?q=${encodeURIComponent(q)}` : ''}`, [q]);
  return (
    <>
      <div className="page-head"><div><h1>❓ Quizzes</h1><p>Trivia from the Ballose studio and our community creators.</p></div><div className="row"><input className="input" placeholder="Search quizzes" value={q} onChange={(e) => setQ(e.target.value)} style={{ width: 220 }} /><Link href="/create" className="btn">✍️ Create</Link></div></div>
      {data?.length ? <div className="grid cols-3">{data.map((z) => (
        <Link key={z.id} href={`/quizzes/${z.id}`} className="card">
          <div className="row wrap"><span className="chip">{z.category}</span><span className="chip">{z.questions} questions</span>{z.ai_generated && <span className="chip">✨ AI-assisted · human reviewed</span>}</div>
          <h3 style={{ marginTop: 10 }}>{z.title}</h3><p className="small muted">{z.description}</p>
          <div className="small faint">by {z.creator_name} · {z.play_count} plays</div>
        </Link>))}</div> : <Empty>No quizzes found.</Empty>}
    </>
  );
}
