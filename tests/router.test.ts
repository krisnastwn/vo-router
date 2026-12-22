import { beforeEach, expect, it } from 'vitest';
import { getAccount, saveAccount } from '../lib/accounts';
import { register } from '../lib/auth';
import type { Platform } from '../lib/connectors/types';
import type { Db } from '../lib/db';
import { getUsed } from '../lib/quota';
import { preview, route, type RouteInput } from '../lib/router';
import { fakeConnector } from './fakes';
import { testDb } from './helpers';

let db: Db;
let userId: string;

beforeEach(async () => {
  db = await testDb();
  userId = await register(db, 'a@x.test', 'rahasia-123');
});

const account = (platform: Platform, limit: number, commercial = true) =>
  saveAccount(db, userId, platform, { key: 'k', limits: { default: limit }, safety: 0.9, resetDay: 1, commercial });
const used = (platform: Platform) => getUsed(db, { userId, platform, bucket: 'default', periodStart: '2026-12-01' });
const input = (text: string, over: Partial<RouteInput> = {}): RouteInput => ({
  userId, text, lang: 'id', commercial: false, now: new Date('2026-12-22T00:00:00Z'),
  candidates: [{ platform: 'cartesia', voiceId: 'a' }, { platform: 'google', voiceId: 'b' }],
  ...over,
});
const conns = (cartesia = fakeConnector('cartesia'), google = fakeConnector('google')) =>
  ({ cartesia, google, elevenlabs: fakeConnector('elevenlabs') });
// Dua potongan bila ukuran potongan 10.
const two = 'Satu dua. Tiga empat.';

it('melewati yang kurang dan memakai pasangan berikutnya', async () => {
  await account('cartesia', 1000);
  await account('google', 10_000);
  const r = await route(db, conns(), input('a'.repeat(1500)));
  expect(r).toMatchObject({ ok: true, units: 1500, used: { platform: 'google' }, skips: [{ platform: 'cartesia', reason: 'insufficient', short: 600 }] });
  expect(await used('google')).toBe(1500);
  expect(await used('cartesia')).toBe(0);
});

it('mode komersial melewati paket non-komersial; tanpa key dan suara berbayar juga dilewati', async () => {
  await account('cartesia', 1000, false);
  const r = await route(db, conns(), input('halo', { commercial: true }));
  expect(r.skips).toEqual([{ platform: 'cartesia', reason: 'non_commercial' }, { platform: 'google', reason: 'no_key' }]);
  await account('google', 1000);
  const r2 = await route(db, conns(), input('halo', { candidates: [{ platform: 'google', voiceId: 'bayar' }] }));
  expect(r2.skips).toEqual([{ platform: 'google', reason: 'unsupported_voice' }]);
});

it('gagal di potongan kedua mengulang seluruh naskah di platform berikutnya', async () => {
  await account('cartesia', 1000);
  await account('google', 1000);
  const c = conns(fakeConnector('cartesia', { size: 10, failAt: 2 }), fakeConnector('google', { size: 10 }));
  const r = await route(db, c, input(two));
  if (!r.ok) throw new Error('harus berhasil');
  expect(r.chunks.map(String)).toEqual(['google:Satu dua.', 'google:Tiga empat.']);
  expect(await used('cartesia')).toBe('Satu dua.'.length + 'Tiga empat.'.length);
  expect(await used('google')).toBe(two.length);
});

it('auth menandai key ditolak dan tidak menagih', async () => {
  await account('cartesia', 1000);
  const c = conns(fakeConnector('cartesia', { failAt: 1, kind: 'auth' }));
  const r = await route(db, c, input('halo'));
  expect(r.ok).toBe(false);
  expect(await used('cartesia')).toBe(0);
  expect((await getAccount(db, userId, 'cartesia'))!.keyStatus).toBe('rejected');
  expect((await route(db, c, input('halo'))).skips[0].reason).toBe('key_rejected');
});

it('quota menghabiskan sisa', async () => {
  await account('cartesia', 1000);
  await route(db, conns(fakeConnector('cartesia', { failAt: 1, kind: 'quota' })), input('halo'));
  expect(await used('cartesia')).toBe(900);
});

it('suara yang sudah dihapus dilanjutkan ke pasangan', async () => {
  await account('cartesia', 1000);
  await account('google', 1000);
  const r = await route(db, conns(fakeConnector('cartesia', { failAt: 1, kind: 'voice' })), input('halo'));
  expect(r).toMatchObject({ ok: true, used: { platform: 'google' }, skips: [{ platform: 'cartesia', reason: 'failed' }] });
  expect(await used('cartesia')).toBe(0);
});

it('tidak ada yang cukup: tidak ada panggilan synthesize', async () => {
  await account('cartesia', 10);
  await account('google', 10);
  const c = conns();
  const r = await route(db, c, input('a'.repeat(100)));
  expect(r.ok).toBe(false);
  expect([...c.cartesia.sent, ...c.google.sent]).toEqual([]);
  expect(await used('cartesia')).toBe(0);
});

it('preview tidak memesan kuota dan memakai pemakaian dari platform', async () => {
  await account('cartesia', 1000);
  await account('google', 1000);
  const c = conns();
  expect(await preview(db, c, input('halo'))).toMatchObject({ chosen: { platform: 'cartesia' }, units: 4, remaining: 900 });
  expect(await used('cartesia')).toBe(0);
  const synced = conns(fakeConnector('cartesia', { usage: { remaining: 102 } }));
  expect(await preview(db, synced, input('halo'))).toMatchObject({ chosen: { platform: 'google' }, skips: [{ platform: 'cartesia', reason: 'insufficient', short: 2 }] });
});
