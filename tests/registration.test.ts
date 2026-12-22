import { beforeEach, expect, it, vi } from 'vitest';
import { POST } from '../app/api/auth/route';
import { register } from '../lib/auth';
import { testDb } from './helpers';

beforeEach(async () => {
  const db = await testDb();
  (globalThis as any).voDb = Promise.resolve(db);
  await register(db, 'a@x.test', 'rahasia-123');
});

const call = (action: string, email: string) =>
  POST(new Request('http://x/api/auth', { method: 'POST', body: JSON.stringify({ action, email, password: 'rahasia-123' }) }), {});

it('ALLOW_REGISTRATION=false menutup pendaftaran, login tetap jalan', async () => {
  vi.stubEnv('ALLOW_REGISTRATION', 'false');
  const res = await call('register', 'b@x.test');
  expect(res.status).toBe(403);
  expect((await res.json()).error).toBe('Pendaftaran ditutup');
  expect((await call('login', 'b@x.test')).status).toBe(401);
  expect((await call('login', 'a@x.test')).status).toBe(200);
});

it('tanpa pengaturan, pendaftaran terbuka', async () => {
  vi.stubEnv('ALLOW_REGISTRATION', '');
  expect((await call('register', 'c@x.test')).status).toBe(200);
});
