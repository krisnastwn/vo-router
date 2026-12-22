import { beforeEach, expect, it } from 'vitest';
import { saveAccount } from '../lib/accounts';
import { register } from '../lib/auth';
import type { Db } from '../lib/db';
import { getAudio, listGenerations, MAX_CHARS, runGeneration, type Deps } from '../lib/generate';
import { deleteProfile, getProfile, listProfiles, saveProfile } from '../lib/profiles';
import { fakeConnector } from './fakes';
import { testDb } from './helpers';

let db: Db;
let userId: string;
let other: string;
let profileId: string;
let deps: Deps & { clock: Date; google: ReturnType<typeof fakeConnector> };

beforeEach(async () => {
  db = await testDb();
  userId = await register(db, 'a@x.test', 'rahasia-123');
  other = await register(db, 'b@x.test', 'rahasia-123');
  await saveAccount(db, userId, 'google', { key: 'k', limits: { default: 1000 }, safety: 0.9, resetDay: 1, commercial: true });
  profileId = await saveProfile(db, userId, { name: 'Narator', lang: 'id', voices: [{ platform: 'cartesia', voiceId: 'c' }, { platform: 'google', voiceId: 'g' }] });
  const google = fakeConnector('google');
  deps = {
    google,
    clock: new Date('2026-12-22T00:00:00Z'),
    conns: { google, cartesia: fakeConnector('cartesia'), elevenlabs: fakeConnector('elevenlabs') },
    join: async (chunks) => Buffer.concat(chunks),
    now: () => deps.clock,
  };
});

const run = (text: string, user = userId, profile = profileId) => runGeneration(db, deps, user, { profileId: profile, text, commercial: false });

it('menolak naskah kosong atau terlalu panjang tanpa memanggil platform', async () => {
  for (const text of ['', '   ', 'a'.repeat(MAX_CHARS + 1)]) {
    expect(await run(text)).toEqual({ ok: false, error: 'invalid_text' });
  }
  expect(deps.google.sent).toEqual([]);
});

it('profil milik orang lain tidak bisa dipakai', async () => {
  expect(await run('halo', other)).toEqual({ ok: false, error: 'no_profile' });
});

it('sukses menyimpan riwayat; nama profil juga diterima', async () => {
  const r = await run('halo', userId, 'Narator');
  if (!r.ok) throw new Error('harus berhasil');
  expect(r).toMatchObject({ platform: 'google', units: 4, skips: [{ platform: 'cartesia', reason: 'no_key' }] });
  expect((await getAudio(db, userId, r.id, deps.clock))!.toString()).toBe('google:halo');
  expect(await getAudio(db, other, r.id, deps.clock)).toBeNull();
  expect(await listGenerations(db, userId)).toMatchObject([{ id: r.id, platform: 'google', units: 4, hasAudio: true, skips: r.skips }]);
  expect(await listGenerations(db, other)).toEqual([]);
});

it('audio dihapus setelah 7 hari, riwayat tetap ada', async () => {
  const r = await run('halo');
  if (!r.ok) throw new Error('harus berhasil');
  const later = new Date('2026-12-30T00:00:00Z');
  expect(await getAudio(db, userId, r.id, later)).toBeNull();
  expect(await listGenerations(db, userId)).toMatchObject([{ id: r.id, hasAudio: false }]);
});

it('kuota tidak cukup di semua platform', async () => {
  expect(await run('a'.repeat(950))).toMatchObject({ ok: false, error: 'no_capacity', units: 950 });
});

it('id yang bukan milik sendiri atau tidak berbentuk uuid tidak membuat error', async () => {
  expect(await getAudio(db, userId, 'ngawur', deps.clock)).toBeNull();
});

it('profil: daftar, ubah, hapus, dan validasi', async () => {
  const good = { name: 'B', lang: 'en' as const, voices: [{ platform: 'google' as const, voiceId: 'x' }] };
  const id = await saveProfile(db, userId, good);
  await saveProfile(db, userId, { ...good, id, name: 'C' });
  expect((await listProfiles(db, userId)).map((p) => p.name)).toEqual(['C', 'Narator']);
  await expect(saveProfile(db, userId, { ...good, name: ' ' })).rejects.toThrow('Nama');
  await expect(saveProfile(db, userId, { ...good, voices: [] })).rejects.toThrow('suara');
  await expect(saveProfile(db, userId, { ...good, voices: [...good.voices, ...good.voices] })).rejects.toThrow('satu kali');
  await expect(saveProfile(db, userId, { ...good, name: 'Narator' })).rejects.toThrow('sudah dipakai');
  await expect(saveProfile(db, other, { ...good, id })).rejects.toThrow('tidak ditemukan');
  await deleteProfile(db, other, id);
  expect(await getProfile(db, userId, id)).not.toBeNull();
  await deleteProfile(db, userId, id);
  expect(await getProfile(db, userId, id)).toBeNull();
});
