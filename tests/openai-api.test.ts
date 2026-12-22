import { beforeAll, expect, it, vi } from 'vitest';
import { POST } from '../app/api/v1/audio/speech/route';
import { saveAccount } from '../lib/accounts';
import { createApiToken, register } from '../lib/auth';
import { saveProfile } from '../lib/profiles';
import { testDb } from './helpers';

let token: string;

beforeAll(async () => {
  vi.stubEnv('FAKE_PROVIDERS', '1');
  const db = await testDb();
  (globalThis as any).voDb = Promise.resolve(db);
  const userId = await register(db, 'a@x.test', 'secret-123');
  token = await createApiToken(db, userId);
  await saveAccount(db, userId, 'google', { key: 'k', limits: { standard_wavenet: 100 }, safety: 0.9, resetDay: 1, commercial: true });
  await saveProfile(db, userId, { name: 'Narrator', lang: 'id', voices: [{ platform: 'google', voiceId: 'g' }] });
});

const call = (body: unknown, auth = `Bearer ${token}`) =>
  POST(new Request('http://x/v1/audio/speech', { method: 'POST', headers: { Authorization: auth }, body: JSON.stringify(body) }), {});

it('returns MP3 and the platform name', async () => {
  const res = await call({ model: 'tts-1', voice: 'Narrator', input: 'halo', expression: 'calm', platform: 'google' });
  expect(res.status).toBe(200);
  expect(res.headers.get('content-type')).toBe('audio/mpeg');
  expect(res.headers.get('x-vo-platform')).toBe('google');
  expect((await res.arrayBuffer()).byteLength).toBeGreaterThan(1000);
});

it.each([
  [400, 'invalid_platform', { voice: 'Narrator', input: 'halo', platform: 'azure' }, undefined],
  [429, 'no_capacity', { voice: 'Narrator', input: 'halo', platform: 'cartesia' }, undefined],
  [400, 'invalid_expression', { voice: 'Narrator', input: 'halo', expression: 'angry' }, undefined],
  [401, 'invalid_token', { voice: 'Narrator', input: 'halo' }, 'Bearer wrong'],
  [400, 'invalid_text', { voice: 'Narrator', input: ' ' }, undefined],
  [404, 'no_profile', { voice: 'Missing', input: 'halo' }, undefined],
  [429, 'no_capacity', { voice: 'Narrator', input: 'a'.repeat(200) }, undefined],
])('%i %s', async (status, code, body, auth) => {
  const res = await call(body, auth);
  expect(res.status).toBe(status);
  expect((await res.json()).error.code).toBe(code);
});
