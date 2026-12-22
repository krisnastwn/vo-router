import { GOOGLE_SHARED } from './connectors/google';
import type { Platform } from './connectors/types';
import { decryptSecret, encryptSecret } from './crypto';
import type { Db } from './db';
import { carryUsage, periodFor } from './quota';

export type AccountSettings = { limits: Record<string, number>; safety: number; resetDay: number; commercial: boolean };
export type Account = AccountSettings & { key: string; keyStatus: 'ok' | 'rejected' };
export type NamedAccount = Account & { slot: number; label: string };

// Slot 1 keeps the original form so keys saved before multiple accounts still open.
const aad = (userId: string, platform: Platform, slot: number) => `${userId}:${platform}${slot === 1 ? '' : `:${slot}`}`;

function validate(a: AccountSettings) {
  if (!Number.isInteger(a.resetDay) || a.resetDay < 1 || a.resetDay > 28) throw new Error('Reset day must be between 1 and 28');
  if (!(a.safety > 0 && a.safety <= 1)) throw new Error('Safety limit must be between 0 and 1');
  if (!Object.values(a.limits).every((n) => Number.isInteger(n) && n >= 0)) throw new Error('Quota limits must be non-negative integers');
}

/** Limits saved per model before a quota became shared: keep the lowest of them. */
function mergeLimits(platform: Platform, saved: Record<string, number>): Record<string, number> {
  if (platform !== 'google') return saved;
  const limits = { ...saved };
  for (const [pool, models] of Object.entries(GOOGLE_SHARED)) {
    const old = models.filter((m) => m in limits).map((m) => limits[m]);
    for (const m of models) delete limits[m];
    if (old.length && !(pool in limits)) limits[pool] = Math.min(...old);
  }
  return limits;
}

export async function listAccounts(db: Db, userId: string, platform: Platform): Promise<NamedAccount[]> {
  const { rows } = await db.query('SELECT * FROM platform_accounts WHERE user_id = $1 AND platform = $2 ORDER BY position, slot', [userId, platform]);
  return rows.map((r) => ({
    slot: r.slot, label: r.label,
    key: decryptSecret(r.key_enc, aad(userId, platform, r.slot)),
    limits: mergeLimits(platform, r.limits), safety: r.safety, resetDay: r.reset_day, commercial: r.commercial, keyStatus: r.key_status,
  }));
}

export async function getAccount(db: Db, userId: string, platform: Platform, slot = 1): Promise<Account | null> {
  const found = (await listAccounts(db, userId, platform)).find((a) => a.slot === slot);
  if (!found) return null;
  const { slot: _slot, label: _label, ...account } = found;
  return account;
}

/** A new account never reuses a slot that still has usage records, unless it is the only account. */
async function freeSlot(db: Db, userId: string, platform: Platform, accounts: NamedAccount[]): Promise<number> {
  if (!accounts.length) return 1;
  const { rows } = await db.query('SELECT max(slot) AS s FROM quota_usage WHERE user_id = $1 AND platform = $2', [userId, platform]);
  return Math.max(Number(rows[0]?.s ?? 0), ...accounts.map((a) => a.slot)) + 1;
}

type SaveInput = AccountSettings & { key?: string; slot?: number | 'new'; label?: string };

export async function saveAccount(db: Db, userId: string, platform: Platform, input: SaveInput, now = new Date()): Promise<number> {
  const a = platform === 'google' ? { ...input, resetDay: 1 } : input;
  validate(a);
  const accounts = await listAccounts(db, userId, platform);
  const isNew = a.slot === 'new';
  if (isNew && platform === 'google' && accounts.length) throw new Error('Google allows one account');
  if (isNew && !a.key) throw new Error('An API key is required');
  const slot = a.slot === 'new' ? await freeSlot(db, userId, platform, accounts) : (a.slot ?? 1);
  const old = accounts.find((x) => x.slot === slot);
  if (!old && !a.key) throw new Error('An API key is required');
  // The same key twice would count one quota as two.
  if (a.key && accounts.some((x) => x.slot !== slot && x.key === a.key)) throw new Error('This API key is already added');
  const label = a.label?.trim().slice(0, 40) || old?.label || `Account ${slot}`;

  const previous = old
    ? periodFor(platform, now, old.resetDay)
    : (await db.query('SELECT max(period_start) AS p FROM quota_usage WHERE user_id = $1 AND platform = $2 AND slot = $3', [userId, platform, slot])).rows[0]?.p;
  const next = periodFor(platform, now, a.resetDay);
  const monthAgo = new Date(now.getTime() - 31 * 86_400_000).toISOString().slice(0, 10);
  if (previous && previous > monthAgo) await carryUsage(db, userId, platform, previous, next, slot);

  const values = [userId, platform, slot, JSON.stringify(a.limits), a.safety, a.resetDay, a.commercial, label];
  if (!a.key) {
    await db.query(
      'UPDATE platform_accounts SET limits = $4, safety = $5, reset_day = $6, commercial = $7, label = $8 WHERE user_id = $1 AND platform = $2 AND slot = $3',
      values,
    );
    return slot;
  }
  const position = (await db.query('SELECT coalesce(max(position), 0) + 1 AS p FROM platform_accounts WHERE user_id = $1 AND platform = $2', [userId, platform])).rows[0].p;
  await db.query(
    `INSERT INTO platform_accounts (user_id, platform, slot, limits, safety, reset_day, commercial, label, key_enc, position)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
     ON CONFLICT (user_id, platform, slot) DO UPDATE SET limits = $4, safety = $5, reset_day = $6, commercial = $7, label = $8, key_enc = $9, key_status = 'ok'`,
    [...values, encryptSecret(a.key, aad(userId, platform, slot)), position],
  );
  return slot;
}

export async function moveAccount(db: Db, userId: string, platform: Platform, slot: number, step: -1 | 1): Promise<void> {
  const slots = (await listAccounts(db, userId, platform)).map((a) => a.slot);
  const from = slots.indexOf(slot);
  const to = from + step;
  if (from < 0 || to < 0 || to >= slots.length) return;
  [slots[from], slots[to]] = [slots[to], slots[from]];
  for (const [i, s] of slots.entries()) {
    await db.query('UPDATE platform_accounts SET position = $4 WHERE user_id = $1 AND platform = $2 AND slot = $3', [userId, platform, s, i + 1]);
  }
}

export async function setKeyStatus(db: Db, userId: string, platform: Platform, status: 'ok' | 'rejected', slot = 1): Promise<void> {
  await db.query('UPDATE platform_accounts SET key_status = $3 WHERE user_id = $1 AND platform = $2 AND slot = $4', [userId, platform, status, slot]);
}

/** Deletes the key; usage records are kept on purpose so the quota does not reset to zero. */
export async function deleteAccount(db: Db, userId: string, platform: Platform, slot = 1): Promise<void> {
  await db.query('DELETE FROM platform_accounts WHERE user_id = $1 AND platform = $2 AND slot = $3', [userId, platform, slot]);
}
