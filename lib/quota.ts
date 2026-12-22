import type { Platform } from './connectors/types';
import type { Db } from './db';

export type QuotaKey = { userId: string; platform: Platform; bucket: string; periodStart: string; slot?: number };

const WHERE = 'user_id = $1 AND platform = $2 AND bucket = $3 AND period_start = $4 AND slot = $5';
const params = (k: QuotaKey) => [k.userId, k.platform, k.bucket, k.periodStart, k.slot ?? 1];

export function periodStart(now: Date, resetDay: number): string {
  const month = now.getUTCMonth() - (now.getUTCDate() < resetDay ? 1 : 0);
  return new Date(Date.UTC(now.getUTCFullYear(), month, resetDay)).toISOString().slice(0, 10);
}

/** Google's free quota follows the calendar month (Pacific time); other platforms follow the user's reset day. */
export function periodFor(platform: Platform, now: Date, resetDay: number): string {
  if (platform !== 'google') return periodStart(now, resetDay);
  const pacific = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit' }).format(now);
  return `${pacific.slice(0, 7)}-01`;
}

/** When the reset day changes, the current period's usage moves to the new period. */
export async function carryUsage(db: Db, userId: string, platform: Platform, from: string, to: string, slot = 1): Promise<void> {
  if (from === to) return;
  await db.query(
    `INSERT INTO quota_usage (user_id, platform, bucket, period_start, used, slot)
     SELECT user_id, platform, bucket, $4, used, slot FROM quota_usage WHERE user_id = $1 AND platform = $2 AND period_start = $3 AND slot = $5
     ON CONFLICT (user_id, platform, slot, bucket, period_start) DO UPDATE SET used = GREATEST(quota_usage.used, EXCLUDED.used)`,
    [userId, platform, from, to, slot],
  );
}

async function ensureRow(db: Db, k: QuotaKey) {
  await db.query(
    'INSERT INTO quota_usage (user_id, platform, bucket, period_start, slot) VALUES ($1, $2, $3, $4, $5) ON CONFLICT DO NOTHING',
    params(k),
  );
}

export async function reserve(db: Db, k: QuotaKey, units: number, cap: number): Promise<boolean> {
  await ensureRow(db, k);
  const { rows } = await db.query(
    `UPDATE quota_usage SET used = used + $6::bigint WHERE ${WHERE} AND used + $6::bigint <= $7::bigint RETURNING used`,
    [...params(k), units, cap],
  );
  return rows.length === 1;
}

export async function release(db: Db, k: QuotaKey, units: number): Promise<void> {
  await db.query(`UPDATE quota_usage SET used = GREATEST(used - $6::bigint, 0) WHERE ${WHERE}`, [...params(k), units]);
}

export async function syncUsed(db: Db, k: QuotaKey, used: number): Promise<void> {
  await ensureRow(db, k);
  await db.query(`UPDATE quota_usage SET used = GREATEST(used, $6::bigint) WHERE ${WHERE}`, [...params(k), Math.round(used)]);
}

/** Counts usage without a cap: the per-model detail of a shared quota. */
export async function tally(db: Db, k: QuotaKey, units: number): Promise<void> {
  await ensureRow(db, k);
  await db.query(`UPDATE quota_usage SET used = used + $6::bigint WHERE ${WHERE}`, [...params(k), units]);
}

export const exhaust = (db: Db, k: QuotaKey, cap: number) => syncUsed(db, k, cap);

export async function getUsed(db: Db, k: QuotaKey): Promise<number> {
  const { rows } = await db.query(`SELECT used FROM quota_usage WHERE ${WHERE}`, params(k));
  return Number(rows[0]?.used ?? 0);
}
