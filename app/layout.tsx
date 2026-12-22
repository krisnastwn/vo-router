import type { ReactNode } from 'react';
import './globals.css';
import { Nav } from './nav';

export const metadata = { title: 'VO Router' };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <Nav />
        <main>{children}</main>
      </body>
    </html>
  );
}
