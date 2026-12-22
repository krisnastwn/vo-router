import type { ReactNode } from 'react';
import './globals.css';
import { Logout } from './logout';

export const metadata = { title: 'VO Router' };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="id">
      <body>
        <nav>
          <strong>VO Router</strong>
          <a href="/">Generate</a>
          <a href="/profiles">Profil suara</a>
          <a href="/platforms">Platform</a>
          <a href="/history">Riwayat</a>
          <Logout />
        </nav>
        <main>{children}</main>
      </body>
    </html>
  );
}
