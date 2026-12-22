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
  userId = await register(db, 'a@x.test', 'secret-123');
  other = await register(db, 'b@x.test', 'secret-123');
  await saveAccount(db, userId, 'google', { key: 'k', limits: { default: 1000 }, safety: 0.9, resetDay: 1, commercial: true });
  profileId = await saveProfile(db, userId, { name: 'Narrator', lang: 'id', voices: [{ platform: 'cartesia', voiceId: 'c' }, { platform: 'google', voiceId: 'g' }] });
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

it('rejects empty or oversized scripts without calling a platform', async () => {
  for (const text of ['', '   ', 'a'.repeat(MAX_CHARS + 1)]) {
    expect(await run(text)).toEqual({ ok: false, error: 'invalid_text' });
  }
  expect(deps.google.sent).toEqual([]);
});

it("cannot use another user's profile", async () => {
  expect(await run('halo', other)).toEqual({ ok: false, error: 'no_profile' });
});

it('saves history; a profile name also works', async () => {
  const r = await run('halo', userId, 'Narrator');
  if (!r.ok) throw new Error('should succeed');
  expect(r).toMatchObject({ platform: 'google', units: 4, skips: [{ platform: 'cartesia', reason: 'no_key' }] });
  expect((await getAudio(db, userId, r.id, deps.clock))!.toString()).toBe('google:halo');
  expect(await getAudio(db, other, r.id, deps.clock)).toBeNull();
  expect(await listGenerations(db, userId)).toMatchObject([{ id: r.id, platform: 'google', units: 4, hasAudio: true, skips: r.skips }]);
  expect(await listGenerations(db, other)).toEqual([]);
});

it('deletes audio after 7 days but keeps history', async () => {
  const r = await run('halo');
  if (!r.ok) throw new Error('should succeed');
  const later = new Date('2026-12-30T00:00:00Z');
  expect(await getAudio(db, userId, r.id, later)).toBeNull();
  expect(await listGenerations(db, userId)).toMatchObject([{ id: r.id, hasAudio: false }]);
});

it('not enough quota on any platform', async () => {
  expect(await run('a'.repeat(950))).toMatchObject({ ok: false, error: 'no_capacity', units: 950 });
});

it('a foreign or malformed id causes no error', async () => {
  expect(await getAudio(db, userId, 'garbage', deps.clock)).toBeNull();
});

it('profiles: list, edit, delete and validate', async () => {
  const good = { name: 'B', lang: 'en' as const, voices: [{ platform: 'google' as const, voiceId: 'x' }] };
  const id = await saveProfile(db, userId, good);
  await saveProfile(db, userId, { ...good, id, name: 'C' });
  expect((await listProfiles(db, userId)).map((p) => p.name)).toEqual(['C', 'Narrator']);
  await expect(saveProfile(db, userId, { ...good, name: ' ' })).rejects.toThrow('name is required');
  await expect(saveProfile(db, userId, { ...good, voices: [] })).rejects.toThrow('at least one voice');
  await expect(saveProfile(db, userId, { ...good, voices: [...good.voices, ...good.voices] })).rejects.toThrow('only be chosen once');
  await expect(saveProfile(db, userId, { ...good, name: 'Narrator' })).rejects.toThrow('already in use');
  await expect(saveProfile(db, other, { ...good, id })).rejects.toThrow('not found');
  await deleteProfile(db, other, id);
  expect(await getProfile(db, userId, id)).not.toBeNull();
  await deleteProfile(db, userId, id);
  expect(await getProfile(db, userId, id)).toBeNull();
});

it('a chosen platform is the only one tried', async () => {
  await saveAccount(db, userId, 'cartesia', { key: 'c', limits: { default: 1000 }, safety: 0.9, resetDay: 1, commercial: true });
  const pick = (platform: 'google' | 'cartesia' | 'elevenlabs', text: string) =>
    runGeneration(db, deps, userId, { profileId, text, commercial: false, platform });
  expect(await pick('google', 'halo')).toMatchObject({ ok: true, platform: 'google', skips: [] });
  // Google is full: nothing else is used, although Cartesia has room.
  expect(await pick('google', 'a'.repeat(950))).toMatchObject({ ok: false, error: 'no_capacity', skips: [{ platform: 'google', reason: 'insufficient' }] });
  expect(await pick('elevenlabs', 'halo')).toMatchObject({ ok: false, error: 'no_capacity', skips: [] });
});
