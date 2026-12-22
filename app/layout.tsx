import type { ReactNode } from 'react';
import './globals.css';
import { Logout } from './logout';

export const metadata = { title: 'VO Router' };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <nav>
          <strong>VO Router</strong>
          <a href="/">Generate</a>
          <a href="/profiles">Voice profiles</a>
          <a href="/platforms">Platforms</a>
          <a href="/history">History</a>
          <Logout />
        </nav>
        <main>{children}</main>
      </body>
    </html>
  );
}
