import { randomUUID } from 'node:crypto';
import type { Db } from './db';

const WINDOW_MINUTES = 15;

/** Mencatat satu percobaan; false bila sudah melewati batas dalam 15 menit terakhir. */
export async function allow(db: Db, bucket: string, max: number): Promise<boolean> {
  await db.query(`DELETE FROM auth_attempts WHERE at < now() - interval '${WINDOW_MINUTES} minutes'`);
  await db.query('INSERT INTO auth_attempts (id, bucket) VALUES ($1, $2)', [randomUUID(), bucket]);
  const { rows } = await db.query('SELECT count(*) AS n FROM auth_attempts WHERE bucket = $1', [bucket]);
  return Number(rows[0].n) <= max;
}

export async function clearAttempts(db: Db, bucket: string): Promise<void> {
  await db.query('DELETE FROM auth_attempts WHERE bucket = $1', [bucket]);
}
