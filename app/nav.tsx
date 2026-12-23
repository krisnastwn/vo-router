'use client';
import { usePathname } from 'next/navigation';
import { Logout } from './logout';
import { ThemeToggle } from './theme';

const LINKS = [['/', 'Generate'], ['/script', 'PULSE Studio'], ['/profiles', 'Voice profiles'], ['/samples', 'Voice samples'], ['/platforms', 'Platforms'], ['/history', 'History']];

export function Nav() {
  const path = usePathname();
  if (path === '/login') return null;
  return (
    <nav>
      <div className="brand">VO Router</div>
      {LINKS.map(([href, label]) => (
        <a key={href} href={href} aria-current={path === href ? 'page' : undefined}>{label}</a>
      ))}
      <div className="nav-end">
        <ThemeToggle />
        <Logout />
      </div>
    </nav>
  );
}
