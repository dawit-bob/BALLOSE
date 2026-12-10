'use client';
import { useEffect, type ReactNode } from 'react';
import { AuthProvider } from '../lib/auth';
import { I18nProvider } from '../lib/i18n';
import { ToastProvider } from '../components/ui';

export function Providers({ children }: { children: ReactNode }) {
  useEffect(() => {
    if ('serviceWorker' in navigator && process.env.NODE_ENV === 'production') navigator.serviceWorker.register('/sw.js').catch(() => undefined);
  }, []);
  return <I18nProvider><AuthProvider><ToastProvider>{children}</ToastProvider></AuthProvider></I18nProvider>;
}
