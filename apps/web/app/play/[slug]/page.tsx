'use client';
import Link from 'next/link';
import { Suspense, use, useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { api, trackEvent } from '../../../lib/api';
import { useAuth } from '../../../lib/auth';
import { useApi } from '../../../lib/hooks';
import { Leaderboard, Modal, useToast, Loading, ErrorBox } from '../../../components/ui';
import { BattleInvite } from '../../../components/BattleInvite';
import { scoreFmt } from '../../../lib/format';

const PROTOCOL = 'ballose.v1';

function Player({ slug }: { slug: string }) {
  const sp = useSearchParams();
  const { me } = useAuth();
  const toast = useToast();
  const { data, error } = useApi<any>(`/games/${slug}`);
  const frame = useRef<HTMLIFrameElement>(null);
  const session = useRef<{ id: string; nonce: string; started: number } | null>(null);
  const [fs, setFs] = useState(false);
  const [last, setLast] = useState<any>(null);
  const [battleOpen, setBattleOpen] = useState(false);
  const [campaign, setCampaign] = useState<any>(null);
  const [lbKey, setLbKey] = useState(0);
  const g = data?.game;

  const ctx = sp.get('daily') ? { context: 'daily', contextId: sp.get('daily') } : sp.get('battle') ? { context: 'battle', contextId: sp.get('battle') }
    : sp.get('tournament') ? { context: 'tournament', contextId: sp.get('tournament') } : sp.get('campaign') ? { context: 'campaign', contextId: sp.get('campaign') } : { context: 'free' };
  const lb = useApi<any>(g ? `/leaderboards/games/${g.id}?period=weekly&limit=10` : null, [lbKey]);

  useEffect(() => { if (ctx.context === 'campaign' && ctx.contextId) api(`/campaigns/${ctx.contextId}`).then(setCampaign).catch(() => undefined); }, [ctx.context, ctx.contextId]);

  const reply = (id: number, payload: unknown) => frame.current?.contentWindow?.postMessage({ protocol: PROTOCOL, replyTo: id, payload }, '*');
  const send = (type: string, payload: unknown = {}) => frame.current?.contentWindow?.postMessage({ protocol: PROTOCOL, type, payload }, '*');

  const onMessage = useCallback(async (e: MessageEvent) => {
    if (!frame.current || e.source !== frame.current.contentWindow) return;
    const m = e.data; if (!m || m.protocol !== PROTOCOL || !g) return;
    try {
      switch (m.type) {
        case 'init':
          reply(m.id, { standalone: false, mode: ctx.context, locale: me?.locale ?? navigator.language, player: me ? { username: me.username, displayName: me.displayName, level: me.progress.level } : null,
            branding: campaign?.branding ?? {} });
          break;
        case 'gameStart': {
          const s = await api('/sessions', { body: { gameId: g.id, ...ctx, device: window.innerWidth < 760 ? 'mobile' : 'desktop' } });
          session.current = { id: s.sessionId, nonce: s.nonce, started: performance.now() };
          break;
        }
        case 'gameOver': {
          const s = session.current; session.current = null;
          if (!s) { reply(m.id, { status: 'rejected', reason: 'no_session' }); break; }
          const r = await api(`/sessions/${s.id}/finish`, { body: { nonce: s.nonce, score: m.payload.score, clientMs: Math.round(performance.now() - s.started) } });
          if (!me) r.status = r.status === 'valid' ? 'local' : r.status;
          reply(m.id, r); setLast(r); setLbKey((k) => k + 1);
          if (r.newBadges?.length) toast(`🏅 New badge: ${r.newBadges.join(', ')}`);
          if (r.daily?.completed && r.daily.xpGained) toast(`🏟️ Daily challenge complete! +${r.daily.xpGained} XP`);
          if (r.battle?.completed) toast(r.battle.draw ? '🤝 Battle drawn' : r.battle.won ? '⚔️ You won the battle!' : '⚔️ Battle lost — rematch?');
          break;
        }
        case 'save': reply(m.id, me ? await api(`/saves/${g.id}`, { method: 'PUT', body: { data: m.payload.data } }) : { ok: false }); break;
        case 'load': reply(m.id, me ? await api(`/saves/${g.id}`) : { data: null }); break;
        case 'rewardedAd': {
          if (!me) { reply(m.id, { completed: false }); break; }
          const ad = await api('/ads/rewarded');
          if (!ad.ad) { reply(m.id, { completed: false }); break; }
          toast('📺 Thanks for watching!');
          const r = await api('/ads/rewarded/complete', { body: {} });
          reply(m.id, { completed: true, xp: r.xpGained });
          break;
        }
        case 'inviteBattle': setBattleOpen(true); break;
      }
    } catch (err: any) {
      if (m.id) reply(m.id, { status: 'error', reason: err.message });
      toast(err.message);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [g, me, campaign, ctx.context, ctx.contextId]);

  useEffect(() => { window.addEventListener('message', onMessage); return () => window.removeEventListener('message', onMessage); }, [onMessage]);
  useEffect(() => { const v = () => send(document.hidden ? 'pause' : 'resume'); document.addEventListener('visibilitychange', v); return () => document.removeEventListener('visibilitychange', v); });
  useEffect(() => { if (g) trackEvent('game_view', { slug }, { gameId: g.id }); }, [g, slug]);
  useEffect(() => { if (!fs) return; const k = (e: KeyboardEvent) => e.key === 'Escape' && setFs(false); window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); }, [fs]);

  if (error) return <ErrorBox error={error} />;
  if (!g) return <Loading h={500} />;
  const landscape = g.orientation === 'landscape';
  // Third-party builds are sandboxed with an opaque origin: no access to Ballose cookies, storage or the parent page.
  return (
    <>
      <div className="spread" style={{ marginBottom: 14 }}>
        <div><Link href={`/games/${g.slug}`} className="small muted">← {g.title}</Link>
          {ctx.context !== 'free' && <span className="chip good" style={{ marginLeft: 10 }}>{ctx.context === 'daily' ? '🏟️ Daily Arena run' : ctx.context === 'battle' ? '⚔️ Battle — one attempt counts' : ctx.context === 'tournament' ? '🏆 Tournament attempt' : `Sponsored by ${campaign?.branding?.brandName ?? campaign?.name ?? ''}`}</span>}
        </div>
        <div className="row"><button className="btn secondary sm" onClick={() => setFs(true)}>⛶ Fullscreen</button>{g.supports_battles && <button className="btn sm" onClick={() => setBattleOpen(true)}>⚔️ Challenge a friend</button>}</div>
      </div>
      <div className="player-wrap">
        <div>
          <div className={`player-frame ${landscape ? 'landscape' : ''} ${fs ? 'fs' : ''}`} style={{ maxWidth: landscape ? '100%' : 520 }}>
            <iframe ref={frame} src={g.entry_url} title={g.title} sandbox="allow-scripts allow-pointer-lock" allow="autoplay; fullscreen; gamepad" referrerPolicy="no-referrer" />
            {fs && <button className="btn secondary sm" style={{ position: 'absolute', top: 10, right: 10 }} onClick={() => setFs(false)}>✕ Exit</button>}
          </div>
          {!me && <div className="alert" style={{ marginTop: 12 }}>Playing as a guest. <Link href="/register" style={{ color: 'var(--accent)', fontWeight: 700 }}>Create a free account</Link> to save scores, earn XP and join leaderboards.</div>}
        </div>
        <aside className="stack">
          {last && <div className="card"><h3>Last run</h3>
            <div style={{ fontSize: 32, fontWeight: 900 }}>{scoreFmt(last.score, g.slug)}</div>
            <div className="small muted">{last.status === 'valid' ? `${last.personalBest ? '🎉 Personal best! ' : ''}+${last.xpGained} XP${last.streak ? ` · 🔥 ${last.streak}-day streak` : ''}` : last.status === 'local' ? 'Sign in to save this score' : `Not counted: ${last.reason}`}</div>
          </div>}
          <div className="card"><div className="spread"><h3>This week</h3><Link href={`/games/${g.slug}`} className="small" style={{ color: 'var(--accent)' }}>Full board →</Link></div><Leaderboard rows={lb.data?.entries} me={me?.username} slug={g.slug} /></div>
          <div className="card"><h3>How to play</h3><p className="small muted">{g.instructions}</p></div>
        </aside>
      </div>
      <Modal open={battleOpen} onClose={() => setBattleOpen(false)} title="⚔️ Battle a friend"><BattleInvite gameId={g.id} gameTitle={g.title} onDone={() => setBattleOpen(false)} /></Modal>
    </>
  );
}

export default function PlayPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = use(params);
  return <Suspense><Player slug={slug} /></Suspense>;
}
