import { beforeEach, expect, it } from 'vitest';
import { deleteAccount, getAccount, listAccounts, moveAccount, saveAccount } from '../lib/accounts';
import { register } from '../lib/auth';
import { encryptSecret } from '../lib/crypto';
import { migrate, type Db } from '../lib/db';
import { getUsed, reserve } from '../lib/quota';
import { preview, route, type RouteInput } from '../lib/router';
import { fakeConnector } from './fakes';
import { testDb } from './helpers';

let db: Db;
let userId: string;
const now = new Date('2026-12-22T00:00:00Z');
const base = { limits: { default: 1000 }, safety: 0.9, resetDay: 1, commercial: true };
const add = (key: string, label: string, limit = 1000) =>
  saveAccount(db, userId, 'cartesia', { ...base, limits: { default: limit }, key, label, slot: 'new' }, now);
const usage = (slot: number) => ({ userId, platform: 'cartesia' as const, slot, bucket: 'default', periodStart: '2026-12-01' });
const input = (text: string): RouteInput => ({ userId, text, lang: 'id', commercial: false, now, candidates: [{ platform: 'cartesia', voiceId: 'v' }] });
const conns = (cartesia = fakeConnector('cartesia')) => ({ cartesia, google: fakeConnector('google'), elevenlabs: fakeConnector('elevenlabs') });

beforeEach(async () => {
  db = await testDb();
  userId = await register(db, 'a@x.test', 'secret-123');
});

it('upgrades a single-account database, keeping the key and usage, and can run twice', async () => {
  await db.query('DROP TABLE platform_accounts');
  await db.query('DROP TABLE quota_usage');
  await db.query(`CREATE TABLE platform_accounts (user_id uuid NOT NULL, platform text NOT NULL, key_enc text NOT NULL, limits jsonb NOT NULL,
    safety double precision NOT NULL, reset_day integer NOT NULL, commercial boolean NOT NULL, key_status text NOT NULL DEFAULT 'ok', PRIMARY KEY (user_id, platform))`);
  await db.query(`CREATE TABLE quota_usage (user_id uuid NOT NULL, platform text NOT NULL, bucket text NOT NULL, period_start text NOT NULL,
    used bigint NOT NULL DEFAULT 0, PRIMARY KEY (user_id, platform, bucket, period_start))`);
  await db.query("INSERT INTO platform_accounts VALUES ($1, 'cartesia', $2, $3, 0.9, 1, true)", [userId, encryptSecret('old-key', `${userId}:cartesia`), JSON.stringify(base.limits)]);
  await db.query("INSERT INTO quota_usage VALUES ($1, 'cartesia', 'default', '2026-12-01', 300)", [userId]);
  await migrate(db);
  await migrate(db);
  expect(await listAccounts(db, userId, 'cartesia')).toMatchObject([{ slot: 1, label: 'Account 1', key: 'old-key' }]);
  expect(await getUsed(db, usage(1))).toBe(300);
  await add('second', 'Work');
  await reserve(db, usage(2), 5, 900);
  expect([await getUsed(db, usage(1)), await getUsed(db, usage(2))]).toEqual([300, 5]);
});

it('uses the next account of the same platform when the first is short, then reports which', async () => {
  await add('k1', 'Main', 10);
  await add('k2', 'Work');
  const r = await route(db, conns(), input('a'.repeat(50)));
  expect(r).toMatchObject({ ok: true, account: 'Work', skips: [{ platform: 'cartesia', account: 'Main', reason: 'insufficient', short: 41 }] });
  expect([await getUsed(db, usage(1)), await getUsed(db, usage(2))]).toEqual([0, 50]);
  expect(await preview(db, conns(), input('halo'))).toMatchObject({ account: 'Main', remaining: 9 });
});

it('falls through when a voice is missing in one account', async () => {
  await add('k1', 'Main');
  await add('k2', 'Work');
  const r = await route(db, conns(fakeConnector('cartesia', { failAt: 1, kind: 'voice' })), input('halo'));
  expect(r).toMatchObject({ ok: true, account: 'Work', skips: [{ account: 'Main', reason: 'failed' }] });
});

it('follows the order the user sets', async () => {
  await add('k1', 'Main');
  await add('k2', 'Work');
  await moveAccount(db, userId, 'cartesia', 2, -1);
  expect((await listAccounts(db, userId, 'cartesia')).map((a) => a.label)).toEqual(['Work', 'Main']);
  expect(await route(db, conns(), input('halo'))).toMatchObject({ account: 'Work' });
});

it('refuses the same key twice, and a second Google account', async () => {
  await add('k1', 'Main');
  await expect(add('k1', 'Copy')).rejects.toThrow('already added');
  await saveAccount(db, userId, 'google', { ...base, key: 'g1', slot: 'new' }, now);
  await expect(saveAccount(db, userId, 'google', { ...base, key: 'g2', slot: 'new' }, now)).rejects.toThrow('one account');
});

it('does not give a new account the usage of a deleted one', async () => {
  await add('k1', 'Main');
  await add('k2', 'Work');
  await reserve(db, usage(2), 500, 900);
  await deleteAccount(db, userId, 'cartesia', 2);
  expect(await add('k3', 'New')).toBe(3);
  expect(await getAccount(db, userId, 'cartesia', 2)).toBeNull();
  await expect(saveAccount(db, userId, 'cartesia', { ...base, slot: 2 }, now)).rejects.toThrow('API key');
});
