import type { Platform } from './connectors/types';
import { decryptSecret, encryptSecret } from './crypto';
import type { Db } from './db';
import { carryUsage, periodFor } from './quota';

export type AccountSettings = { limits: Record<string, number>; safety: number; resetDay: number; commercial: boolean };
export type Account = AccountSettings & { key: string; keyStatus: 'ok' | 'rejected' };

const aad = (userId: string, platform: Platform) => `${userId}:${platform}`;

function validate(a: AccountSettings) {
  if (!Number.isInteger(a.resetDay) || a.resetDay < 1 || a.resetDay > 28) throw new Error('Reset day must be between 1 and 28');
  if (!(a.safety > 0 && a.safety <= 1)) throw new Error('Safety limit must be between 0 and 1');
  if (!Object.values(a.limits).every((n) => Number.isInteger(n) && n >= 0)) throw new Error('Quota limits must be non-negative integers');
}

export async function saveAccount(db: Db, userId: string, platform: Platform, input: AccountSettings & { key?: string }, now = new Date()): Promise<void> {
  const a = platform === 'google' ? { ...input, resetDay: 1 } : input;
  validate(a);
  const old = await db.query('SELECT reset_day FROM platform_accounts WHERE user_id = $1 AND platform = $2', [userId, platform]);
  const previous = old.rows[0]
    ? periodFor(platform, now, old.rows[0].reset_day)
    : (await db.query('SELECT max(period_start) AS p FROM quota_usage WHERE user_id = $1 AND platform = $2', [userId, platform])).rows[0]?.p;
  const next = periodFor(platform, now, a.resetDay);
  const monthAgo = new Date(now.getTime() - 31 * 86_400_000).toISOString().slice(0, 10);
  if (previous && previous > monthAgo) await carryUsage(db, userId, platform, previous, next);
  const values = [userId, platform, JSON.stringify(a.limits), a.safety, a.resetDay, a.commercial];
  if (a.key) {
    await db.query(
      `INSERT INTO platform_accounts (user_id, platform, limits, safety, reset_day, commercial, key_enc)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       ON CONFLICT (user_id, platform) DO UPDATE SET limits = $3, safety = $4, reset_day = $5, commercial = $6, key_enc = $7, key_status = 'ok'`,
      [...values, encryptSecret(a.key, aad(userId, platform))],
    );
    return;
  }
  const { rows } = await db.query(
    'UPDATE platform_accounts SET limits = $3, safety = $4, reset_day = $5, commercial = $6 WHERE user_id = $1 AND platform = $2 RETURNING platform',
    values,
  );
  if (!rows[0]) throw new Error('An API key is required');
}

export async function getAccount(db: Db, userId: string, platform: Platform): Promise<Account | null> {
  const { rows } = await db.query('SELECT * FROM platform_accounts WHERE user_id = $1 AND platform = $2', [userId, platform]);
  const r = rows[0];
  if (!r) return null;
  return {
    key: decryptSecret(r.key_enc, aad(userId, platform)),
    limits: r.limits, safety: r.safety, resetDay: r.reset_day, commercial: r.commercial, keyStatus: r.key_status,
  };
}

export async function setKeyStatus(db: Db, userId: string, platform: Platform, status: 'ok' | 'rejected'): Promise<void> {
  await db.query('UPDATE platform_accounts SET key_status = $3 WHERE user_id = $1 AND platform = $2', [userId, platform, status]);
}

/** Deletes the key; usage records are kept on purpose so the quota does not reset to zero. */
export async function deleteAccount(db: Db, userId: string, platform: Platform): Promise<void> {
  await db.query('DELETE FROM platform_accounts WHERE user_id = $1 AND platform = $2', [userId, platform]);
}
