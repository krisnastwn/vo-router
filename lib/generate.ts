import { randomUUID } from 'node:crypto';
import type { Platform } from './connectors/types';
import type { Db } from './db';
import type { Expression } from './expressions';
import { getProfile } from './profiles';
import { only, route, type Connectors, type Skip } from './router';

export const MAX_CHARS = 20_000;
const KEEP_DAYS = 7;

export type Deps = { conns: Connectors; join: (chunks: Buffer[]) => Promise<Buffer>; now?: () => Date };
export type GenerateRequest = { profileId: string; text: string; commercial: boolean; expression?: Expression; platform?: Platform };
export type GenerateResult =
  | { ok: true; id: string; platform: Platform; account?: string; units: number; skips: Skip[] }
  | { ok: false; error: 'invalid_text' | 'no_profile' | 'no_capacity'; units?: number; skips?: Skip[] };

export const validText = (text: unknown): text is string =>
  typeof text === 'string' && text.trim() !== '' && [...text].length <= MAX_CHARS;

export async function purgeExpiredAudio(db: Db, now: Date): Promise<void> {
  await db.query('UPDATE generations SET audio = NULL WHERE audio IS NOT NULL AND created_at < $1', [
    new Date(now.getTime() - KEEP_DAYS * 86_400_000),
  ]);
}

export async function runGeneration(db: Db, deps: Deps, userId: string, req: GenerateRequest): Promise<GenerateResult> {
  if (!validText(req.text)) return { ok: false, error: 'invalid_text' };
  const profile = await getProfile(db, userId, req.profileId);
  if (!profile) return { ok: false, error: 'no_profile' };
  const now = deps.now?.() ?? new Date();
  await purgeExpiredAudio(db, now);

  const result = await route(db, deps.conns, {
    userId, text: req.text.trim(), lang: profile.lang, candidates: only(profile.voices, req.platform), commercial: req.commercial, now, expression: req.expression,
  });
  if (!result.ok) return { ok: false, error: 'no_capacity', units: result.units, skips: result.skips };

  const audio = await deps.join(result.chunks);
  const id = randomUUID();
  await db.query(
    'INSERT INTO generations (id, user_id, platform, voice_id, units, skips, audio, created_at, account) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)',
    [id, userId, result.used.platform, result.used.voiceId, result.units, JSON.stringify(result.skips), audio, now, result.account ?? null],
  );
  return { ok: true, id, platform: result.used.platform, account: result.account, units: result.units, skips: result.skips };
}

export async function listGenerations(db: Db, userId: string) {
  const { rows } = await db.query(
    `SELECT id, platform, account, units, skips, created_at AS "createdAt", audio IS NOT NULL AS "hasAudio"
     FROM generations WHERE user_id = $1 ORDER BY created_at DESC LIMIT 100`,
    [userId],
  );
  return rows;
}

export async function getAudio(db: Db, userId: string, id: string, now = new Date()): Promise<Buffer | null> {
  await purgeExpiredAudio(db, now);
  const { rows } = await db.query('SELECT audio FROM generations WHERE user_id = $1 AND id::text = $2', [userId, id]);
  return rows[0]?.audio ? Buffer.from(rows[0].audio) : null;
}
