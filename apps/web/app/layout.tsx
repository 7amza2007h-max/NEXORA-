import './globals.css';
import PwaRegister from './pwa-register';
import LanguageProvider from './language-provider';
import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';

export const metadata: Metadata = {
  title: 'NEXORA — Gaming Hub',
  description: 'One Account. Every Game. One Community.',
  manifest: '/manifest.webmanifest',
  appleWebApp: { capable: true, statusBarStyle: 'black-translucent', title: 'NEXORA' },
  icons: { icon: ['/icon-192.png', '/icon-512.png'], apple: '/icon-192.png' }
};
export const viewport: Viewport = { themeColor: '#080914', width: 'device-width', initialScale: 1 };

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return <html lang="en"><body><LanguageProvider><PwaRegister />{children}</LanguageProvider></body></html>;
}
