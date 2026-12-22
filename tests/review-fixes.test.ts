import { beforeEach, expect, it, vi } from 'vitest';
import { POST as authRoute } from '../app/api/auth/route';
import { POST as generateRoute } from '../app/api/generate/route';
import { DELETE as deleteKey } from '../app/api/platforms/route';
import { POST as speech } from '../app/api/v1/audio/speech/route';
import { getAccount, saveAccount } from '../lib/accounts';
import { createApiToken, login, register } from '../lib/auth';
import { cartesiaConnector } from '../lib/connectors/cartesia';
import { elevenLabsConnector } from '../lib/connectors/elevenlabs';
import { googleConnector } from '../lib/connectors/google';
import type { Db } from '../lib/db';
import { getUsed, periodFor, reserve } from '../lib/quota';
import { testDb } from './helpers';

let db: Db;
let userId: string;
const now = new Date('2026-12-22T12:00:00Z');
const base = { key: 'k', limits: { default: 1000 }, safety: 0.9, commercial: false };

beforeEach(async () => {
  db = await testDb();
  (globalThis as any).voDb = Promise.resolve(db);
  vi.stubEnv('FAKE_PROVIDERS', '1');
  userId = await register(db, 'a@x.test', 'rahasia-123');
});

it('C1: kuota Google mengikuti bulan kalender waktu Pasifik, bukan tanggal reset', async () => {
  expect(periodFor('google', now, 15)).toBe('2026-12-01');
  expect(periodFor('google', new Date('2027-01-01T03:00:00Z'), 1)).toBe('2026-12-01');
  expect(periodFor('google', new Date('2027-01-01T09:00:00Z'), 1)).toBe('2027-01-01');
  expect(periodFor('cartesia', now, 15)).toBe('2026-12-15');
  await saveAccount(db, userId, 'google', { ...base, resetDay: 15 }, now);
  expect((await getAccount(db, userId, 'google'))!.resetDay).toBe(1);
});

it('C1: mengganti tanggal reset tidak menghapus pemakaian', async () => {
  await saveAccount(db, userId, 'cartesia', { ...base, resetDay: 1 }, now);
  const key = (day: number) => ({ userId, platform: 'cartesia' as const, bucket: 'default', periodStart: periodFor('cartesia', now, day) });
  await reserve(db, key(1), 900, 900);
  await saveAccount(db, userId, 'cartesia', { ...base, resetDay: 15 }, now);
  expect(await getUsed(db, key(15))).toBe(900);
});

const connectorsWith = (fetchFn: typeof fetch) =>
  [
    [googleConnector(fetchFn), 'id-ID-Wavenet-A'],
    [cartesiaConnector(fetchFn), 'v'],
    [elevenLabsConnector(fetchFn), 'v'],
  ] as const;

it('I1: koneksi putus saat membaca balasan menjadi ProviderError', async () => {
  const broken = (async () =>
    new Response(new ReadableStream({ start: (c) => c.error(new Error('putus')) }))) as unknown as typeof fetch;
  for (const [connector, voiceId] of connectorsWith(broken)) {
    const err = await connector.synthesize('k', { text: 'a', voiceId, lang: 'id' }).catch((e) => e);
    expect(err.name).toBe('ProviderError');
    expect(err.kind).toBe('other');
  }
});

it('I3: 429 Google tentang kuota per menit tidak dianggap kuota bulanan habis', async () => {
  const limited = (async () =>
    new Response('Quota exceeded for quota metric requests per minute', { status: 429 })) as unknown as typeof fetch;
  const err = await googleConnector(limited).synthesize('k', { text: 'a', voiceId: 'id-ID-Wavenet-A', lang: 'id' }).catch((e) => e);
  expect(err.kind).toBe('rate');
});

it('I2: commercial yang bukan boolean ditolak', async () => {
  const token = await createApiToken(db, userId);
  const res = await speech(
    new Request('http://x/v1/audio/speech', {
      method: 'POST', headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify({ voice: 'N', input: 'halo', commercial: 'true' }),
    }), {});
  expect(res.status).toBe(400);
  expect((await res.json()).error.code).toBe('invalid_commercial');
});

const post = (url: string, body: unknown, headers: Record<string, string> = {}) =>
  new Request(url, { method: 'POST', headers, body: JSON.stringify(body) });

it('I4: percobaan login salah yang berulang dibatasi', async () => {
  const attempt = (password: string) => authRoute(post('http://x/api/auth', { action: 'login', email: 'a@x.test', password }), {});
  for (let i = 0; i < 10; i++) expect((await attempt('salah-sekali')).status).toBe(401);
  expect((await attempt('salah-sekali')).status).toBe(429);
  expect((await attempt('rahasia-123')).status).toBe(429);
});

it('I4: login berhasil tidak dihitung, pendaftaran per IP dibatasi, password terlalu panjang ditolak', async () => {
  for (let i = 0; i < 12; i++) {
    expect((await authRoute(post('http://x/api/auth', { action: 'login', email: 'a@x.test', password: 'rahasia-123' }), {})).status).toBe(200);
  }
  let last = 200;
  for (let i = 0; i < 31; i++) {
    last = (await authRoute(post('http://x/api/auth', { action: 'register', email: `u${i}@x.test`, password: 'rahasia-123' }, { 'X-Forwarded-For': '203.0.113.9' }), {})).status;
  }
  expect(last).toBe(429);
  await expect(register(db, 'z@x.test', 'a'.repeat(201))).rejects.toThrow('maksimal');
});

it('I5: key bisa dihapus tanpa menghapus catatan pemakaian', async () => {
  await saveAccount(db, userId, 'cartesia', { ...base, resetDay: 1 }, now);
  const key = { userId, platform: 'cartesia' as const, bucket: 'default', periodStart: '2026-12-01' };
  await reserve(db, key, 100, 900);
  const session = await login(db, 'a@x.test', 'rahasia-123');
  const res = await deleteKey(new Request('http://x/api/platforms?platform=cartesia', { method: 'DELETE', headers: { cookie: `vo_session=${session}` } }), {});
  expect(res.status).toBe(200);
  expect(await getAccount(db, userId, 'cartesia')).toBeNull();
  expect(await getUsed(db, key)).toBe(100);
});

it('I6: error generate berupa kalimat yang bisa dibaca', async () => {
  const session = await login(db, 'a@x.test', 'rahasia-123');
  const res = await generateRoute(post('http://x/api/generate', { profileId: 'x', text: ' ' }, { cookie: `vo_session=${session}` }), {});
  expect((await res.json()).message).toContain('Naskah kosong');
});

it('semua tabel memakai row level security (Supabase membuka skema public lewat REST)', async () => {
  const { rows } = await db.query("SELECT relname FROM pg_class WHERE relnamespace = 'public'::regnamespace AND relkind = 'r' AND NOT relrowsecurity");
  expect(rows).toEqual([]);
});
