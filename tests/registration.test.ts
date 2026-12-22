import { beforeEach, expect, it, vi } from 'vitest';
import { POST } from '../app/api/auth/route';
import { register } from '../lib/auth';
import { testDb } from './helpers';

beforeEach(async () => {
  const db = await testDb();
  (globalThis as any).voDb = Promise.resolve(db);
  await register(db, 'a@x.test', 'secret-123');
});

const call = (action: string, email: string) =>
  POST(new Request('http://x/api/auth', { method: 'POST', body: JSON.stringify({ action, email, password: 'secret-123' }) }), {});

it('ALLOW_REGISTRATION=false closes sign-up while login still works', async () => {
  vi.stubEnv('ALLOW_REGISTRATION', 'false');
  const res = await call('register', 'b@x.test');
  expect(res.status).toBe(403);
  expect((await res.json()).error).toBe('Registration is closed');
  expect((await call('login', 'b@x.test')).status).toBe(401);
  expect((await call('login', 'a@x.test')).status).toBe(200);
});

it('sign-up is open by default', async () => {
  vi.stubEnv('ALLOW_REGISTRATION', '');
  expect((await call('register', 'c@x.test')).status).toBe(200);
});
