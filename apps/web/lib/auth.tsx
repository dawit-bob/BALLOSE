'use client';
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { api, refreshSession, setTokens, onAuthChange, getAccessToken } from './api';

export interface Me {
  id: string; email: string; username: string; displayName: string; role: string; isMinor: boolean; isPremium: boolean;
  country?: string; locale: string; bio?: string; avatar: any; progress: { level: number; xp: number; pct: number; nextLevelAt: number; levelFloor: number };
  privacy: any; mfaEnabled: boolean; marketingConsent: boolean; parentalConsentPending: boolean;
}
interface AuthCtx {
  me: Me | null; ready: boolean;
  login: (login: string, password: string, mfaCode?: string) => Promise<{ mfaRequired?: boolean }>;
  register: (data: Record<string, unknown>) => Promise<void>;
  logout: () => Promise<void>;
  reload: () => Promise<void>;
  isStaff: boolean;
}
const Ctx = createContext<AuthCtx>(null as any);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<Me | null>(null);
  const [ready, setReady] = useState(false);

  const reload = useCallback(async () => {
    if (!getAccessToken()) { setMe(null); return; }
    try { setMe(await api<Me>('/auth/me')); } catch { setMe(null); }
  }, []);

  useEffect(() => {
    (async () => {
      await refreshSession();
      await reload();
      setReady(true);
    })();
    // Refresh the short-lived access token before it expires
    const t = setInterval(() => { if (getAccessToken()) refreshSession(); }, 12 * 60 * 1000);
    const off = onAuthChange(() => { if (!getAccessToken()) setMe(null); });
    return () => { clearInterval(t); off(); };
  }, [reload]);

  const login = async (loginName: string, password: string, mfaCode?: string) => {
    const r = await api('/auth/login', { body: { login: loginName, password, mfaCode } });
    if (r.mfaRequired) return { mfaRequired: true };
    setTokens(r.accessToken, r.refreshToken);
    setMe(r.user);
    return {};
  };
  const register = async (data: Record<string, unknown>) => {
    const r = await api('/auth/register', { body: data });
    setTokens(r.accessToken, r.refreshToken);
    setMe(r.user);
  };
  const logout = async () => {
    let rt: string | null = null; try { rt = localStorage.getItem('bal_rt'); } catch { /* */ }
    await api('/auth/logout', { body: { refreshToken: rt ?? undefined } }).catch(() => undefined);
    setTokens(null, null);
    setMe(null);
  };
  const isStaff = !!me && ['moderator', 'admin', 'superadmin'].includes(me.role);
  return <Ctx.Provider value={{ me, ready, login, register, logout, reload, isStaff }}>{children}</Ctx.Provider>;
}

export const useAuth = () => useContext(Ctx);
