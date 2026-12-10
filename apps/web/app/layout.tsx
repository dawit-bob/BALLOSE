import type { Metadata, Viewport } from 'next';
import './globals.css';
import { Providers } from './providers';
import { Nav, Footer } from '../components/Nav';

export const metadata: Metadata = {
  title: { default: 'Ballose — Play. Compete. Connect.', template: '%s · Ballose' },
  description: 'Free instant games, Daily Arena challenges, live game shows, tournaments and battles with friends. Play on any device.',
  manifest: '/manifest.webmanifest',
  applicationName: 'Ballose',
  openGraph: { title: 'Ballose', description: 'Play. Compete. Connect.', type: 'website' },
  icons: { icon: '/icon.svg', apple: '/icon.svg' },
};
export const viewport: Viewport = { themeColor: '#0b0918', width: 'device-width', initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-theme="dark" suppressHydrationWarning>
      <body>
        <Providers>
          <Nav />
          <main className="main"><div className="container">{children}</div></main>
          <Footer />
        </Providers>
      </body>
    </html>
  );
}
