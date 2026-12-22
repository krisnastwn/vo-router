import { beforeEach, expect, it } from 'vitest';
import { listAccounts, saveAccount } from '../lib/accounts';
import { register } from '../lib/auth';
import { googleConnector } from '../lib/connectors/google';
import { ProviderError } from '../lib/connectors/types';
import { migrate, type Db } from '../lib/db';
import { getUsed } from '../lib/quota';
import { route, type RouteInput } from '../lib/router';
import { fakeConnector } from './fakes';
import { testDb } from './helpers';

let db: Db;
let userId: string;
const now = new Date('2026-12-22T12:00:00Z');
const base = { safety: 1, resetDay: 1, commercial: true };
const row = (bucket: string) => ({ userId, platform: 'google' as const, bucket, periodStart: '2026-12-01' });
const say = (voiceId: string, text: string): RouteInput => ({ userId, text, lang: 'id', commercial: false, now, candidates: [{ platform: 'google', voiceId }] });
const conns = (synthesize = async () => Buffer.from('x')) => ({
  google: { ...googleConnector(), synthesize }, cartesia: fakeConnector('cartesia'), elevenlabs: fakeConnector('elevenlabs'),
});
const save = (limits: Record<string, number>) => saveAccount(db, userId, 'google', { ...base, limits, key: 'g' }, now);

beforeEach(async () => {
  db = await testDb();
  userId = await register(db, 'a@x.test', 'secret-123');
});

it('Standard and WaveNet spend one quota and are still counted per model', async () => {
  await save({ standard_wavenet: 100 });
  expect(await route(db, conns(), say('id-ID-Standard-A', 'a'.repeat(60)))).toMatchObject({ ok: true });
  expect(await route(db, conns(), say('id-ID-Wavenet-A', 'a'.repeat(41)))).toMatchObject({ ok: false, skips: [{ reason: 'insufficient', short: 1 }] });
  expect(await route(db, conns(), say('id-ID-Wavenet-A', 'a'.repeat(40)))).toMatchObject({ ok: true });
  expect([await getUsed(db, row('standard_wavenet')), await getUsed(db, row('standard')), await getUsed(db, row('wavenet'))]).toEqual([100, 60, 40]);
});

it('counts nothing for a model when the platform rejects the request', async () => {
  await save({ standard_wavenet: 100 });
  await route(db, conns(async () => { throw new ProviderError('voice', 'gone'); }), say('id-ID-Wavenet-A', 'halo'));
  expect([await getUsed(db, row('standard_wavenet')), await getUsed(db, row('wavenet'))]).toEqual([0, 0]);
});

it('carries usage recorded before the merge into the shared quota, once', async () => {
  await db.query("INSERT INTO quota_usage (user_id, platform, bucket, period_start, used) VALUES ($1, 'google', 'standard', '2026-12-01', 30), ($1, 'google', 'wavenet', '2026-12-01', 50)", [userId]);
  await migrate(db);
  await migrate(db);
  expect(await getUsed(db, row('standard_wavenet'))).toBe(80);
});

it('keeps the lower of the two old limits for the shared quota', async () => {
  await save({ standard: 3_000_000, wavenet: 500, neural2: 7 });
  expect((await listAccounts(db, userId, 'google'))[0].limits).toEqual({ standard_wavenet: 500, neural2: 7 });
});
