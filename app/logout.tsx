'use client';
import { api } from './client';

export function Logout() {
  return (
    <a href="/login" onClick={(e) => { e.preventDefault(); api('/api/auth', { method: 'POST', body: { action: 'logout' } }).finally(() => { sessionStorage.clear(); location.href = '/login'; }); }}>
      Sign out
    </a>
  );
}
