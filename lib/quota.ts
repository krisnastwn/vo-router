import type { Platform } from './connectors/types';
import type { Db } from './db';

export type QuotaKey = { userId: string; platform: Platform; bucket: string; periodStart: string };

const WHERE = 'user_id = $1 AND platform = $2 AND bucket = $3 AND period_start = $4';
const params = (k: QuotaKey) => [k.userId, k.platform, k.bucket, k.periodStart];

export function periodStart(now: Date, resetDay: number): string {
  const month = now.getUTCMonth() - (now.getUTCDate() < resetDay ? 1 : 0);
  return new Date(Date.UTC(now.getUTCFullYear(), month, resetDay)).toISOString().slice(0, 10);
}

async function ensureRow(db: Db, k: QuotaKey) {
  await db.query(
    'INSERT INTO quota_usage (user_id, platform, bucket, period_start) VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING',
    params(k),
  );
}

export async function reserve(db: Db, k: QuotaKey, units: number, cap: number): Promise<boolean> {
  await ensureRow(db, k);
  const { rows } = await db.query(
    `UPDATE quota_usage SET used = used + $5::bigint WHERE ${WHERE} AND used + $5::bigint <= $6::bigint RETURNING used`,
    [...params(k), units, cap],
  );
  return rows.length === 1;
}

export async function release(db: Db, k: QuotaKey, units: number): Promise<void> {
  await db.query(`UPDATE quota_usage SET used = GREATEST(used - $5::bigint, 0) WHERE ${WHERE}`, [...params(k), units]);
}

export async function syncUsed(db: Db, k: QuotaKey, used: number): Promise<void> {
  await ensureRow(db, k);
  await db.query(`UPDATE quota_usage SET used = GREATEST(used, $5::bigint) WHERE ${WHERE}`, [...params(k), Math.round(used)]);
}

export const exhaust = (db: Db, k: QuotaKey, cap: number) => syncUsed(db, k, cap);

export async function getUsed(db: Db, k: QuotaKey): Promise<number> {
  const { rows } = await db.query(`SELECT used FROM quota_usage WHERE ${WHERE}`, params(k));
  return Number(rows[0]?.used ?? 0);
}
