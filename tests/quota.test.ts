import { beforeEach, expect, it } from 'vitest';
import { getAccount, saveAccount, setKeyStatus } from '../lib/accounts';
import { register } from '../lib/auth';
import type { Db } from '../lib/db';
import { exhaust, getUsed, periodStart, release, reserve, syncUsed, type QuotaKey } from '../lib/quota';
import { testDb } from './helpers';

let db: Db;
let userId: string;
let k: QuotaKey;

beforeEach(async () => {
  db = await testDb();
  userId = await register(db, 'a@x.test', 'secret-123');
  k = { userId, platform: 'google', bucket: 'wavenet', periodStart: '2026-12-01' };
});

it('the period starts on the reset day', () => {
  expect(periodStart(new Date('2026-12-22T10:00:00Z'), 1)).toBe('2026-12-01');
  expect(periodStart(new Date('2026-12-22T10:00:00Z'), 25)).toBe('2026-11-25');
  expect(periodStart(new Date('2027-01-03T00:00:00Z'), 15)).toBe('2026-12-15');
  expect(periodStart(new Date('2027-01-03T00:00:00Z'), 5)).toBe('2026-12-05');
});

it('concurrent reservations never exceed the cap', async () => {
  const [a, b] = await Promise.all([reserve(db, k, 60, 100), reserve(db, k, 60, 100)]);
  expect([a, b].filter(Boolean)).toHaveLength(1);
  expect(await getUsed(db, k)).toBe(60);
  expect(await reserve(db, k, 40, 100)).toBe(true);
  expect(await reserve(db, k, 1, 100)).toBe(false);
  await release(db, k, 40);
  await syncUsed(db, k, 10);
  expect(await getUsed(db, k)).toBe(60);
  await exhaust(db, k, 100);
  expect(await getUsed(db, k)).toBe(100);
});

it('accounts: key is encrypted, kept when omitted, status resets with a new key', async () => {
  const base = { limits: { default: 20000 }, safety: 0.9, resetDay: 1, commercial: false };
  await saveAccount(db, userId, 'cartesia', { key: 'sk-secret', ...base });
  const { rows } = await db.query('SELECT key_enc FROM platform_accounts');
  expect(rows[0].key_enc).not.toContain('sk-secret');
  await setKeyStatus(db, userId, 'cartesia', 'rejected');
  await saveAccount(db, userId, 'cartesia', { ...base, commercial: true });
  expect(await getAccount(db, userId, 'cartesia')).toEqual({ key: 'sk-secret', ...base, commercial: true, keyStatus: 'rejected' });
  await saveAccount(db, userId, 'cartesia', { key: 'sk-new', ...base });
  expect((await getAccount(db, userId, 'cartesia'))!.keyStatus).toBe('ok');
  expect(await getAccount(db, userId, 'google')).toBeNull();
});

it('a new account needs a key, and limits are validated', async () => {
  const base = { limits: { default: 20000 }, safety: 0.9, resetDay: 1, commercial: false };
  await expect(saveAccount(db, userId, 'cartesia', base)).rejects.toThrow('API key');
  await expect(saveAccount(db, userId, 'cartesia', { key: 'k', ...base, resetDay: 31 })).rejects.toThrow('Reset day');
  await expect(saveAccount(db, userId, 'cartesia', { key: 'k', ...base, safety: 1.5 })).rejects.toThrow('Safety');
  await expect(saveAccount(db, userId, 'cartesia', { key: 'k', ...base, limits: { default: -1 } })).rejects.toThrow('Quota limits');
});
