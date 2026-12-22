import { randomUUID } from 'node:crypto';
import { PLATFORMS } from './connectors';
import type { Lang } from './connectors/types';
import type { Db } from './db';
import type { Candidate } from './router';

export type Profile = { id: string; name: string; lang: Lang; voices: Candidate[] };

export async function saveProfile(db: Db, userId: string, p: Omit<Profile, 'id'> & { id?: string }): Promise<string> {
  const name = p.name?.trim();
  if (!name || name.length > 60) throw new Error('Nama profil wajib diisi (maksimal 60 karakter)');
  if (p.lang !== 'id' && p.lang !== 'en') throw new Error('Bahasa harus id atau en');
  if (!p.voices?.length) throw new Error('Pilih minimal satu suara');
  if (!p.voices.every((v) => PLATFORMS.includes(v.platform) && v.voiceId)) throw new Error('Pilihan suara tidak valid');
  if (new Set(p.voices.map((v) => v.platform)).size !== p.voices.length) throw new Error('Tiap platform hanya boleh dipilih satu kali');

  const voices = JSON.stringify(p.voices.map(({ platform, voiceId }) => ({ platform, voiceId })));
  const taken = await db.query('SELECT id FROM profiles WHERE user_id = $1 AND name = $2', [userId, name]);
  if (taken.rows[0] && taken.rows[0].id !== p.id) throw new Error('Nama profil sudah dipakai');
  if (p.id) {
    const { rows } = await db.query(
      'UPDATE profiles SET name = $3, lang = $4, voices = $5 WHERE user_id = $1 AND id::text = $2 RETURNING id',
      [userId, p.id, name, p.lang, voices],
    );
    if (!rows[0]) throw new Error('Profil tidak ditemukan');
    return p.id;
  }
  const id = randomUUID();
  await db.query('INSERT INTO profiles (id, user_id, name, lang, voices) VALUES ($1, $2, $3, $4, $5)', [id, userId, name, p.lang, voices]);
  return id;
}

export async function listProfiles(db: Db, userId: string): Promise<Profile[]> {
  return (await db.query<Profile>('SELECT id, name, lang, voices FROM profiles WHERE user_id = $1 ORDER BY name', [userId])).rows;
}

export async function getProfile(db: Db, userId: string, idOrName: string): Promise<Profile | null> {
  const { rows } = await db.query<Profile>(
    'SELECT id, name, lang, voices FROM profiles WHERE user_id = $1 AND (id::text = $2 OR name = $2) LIMIT 1',
    [userId, idOrName],
  );
  return rows[0] ?? null;
}

export async function deleteProfile(db: Db, userId: string, id: string): Promise<void> {
  await db.query('DELETE FROM profiles WHERE user_id = $1 AND id::text = $2', [userId, id]);
}
