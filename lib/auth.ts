import { randomBytes, randomUUID, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { sha256 } from './crypto';
import type { Db } from './db';

const derive = promisify(scrypt) as (password: string, salt: Buffer, length: number) => Promise<Buffer>;
export const SESSION_DAYS = 30;
export const MAX_PASSWORD = 200;

export async function register(db: Db, email: string, password: string): Promise<string> {
  const address = email.trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+$/.test(address)) throw new Error('Invalid email');
  if (password.length < 8) throw new Error('Password must be at least 8 characters');
  if (password.length > MAX_PASSWORD) throw new Error(`Password must be at most ${MAX_PASSWORD} characters`);
  const salt = randomBytes(16);
  const hash = `${salt.toString('hex')}:${(await derive(password, salt, 32)).toString('hex')}`;
  const { rows } = await db.query(
    'INSERT INTO users (id, email, password_hash) VALUES ($1, $2, $3) ON CONFLICT (email) DO NOTHING RETURNING id',
    [randomUUID(), address, hash],
  );
  if (!rows[0]) throw new Error('Email is already registered');
  return rows[0].id;
}

export async function login(db: Db, email: string, password: string): Promise<string | null> {
  if (password.length > MAX_PASSWORD) return null;
  const { rows } = await db.query('SELECT id, password_hash FROM users WHERE email = $1', [email.trim().toLowerCase()]);
  if (!rows[0]) return null;
  const [salt, hash] = rows[0].password_hash.split(':');
  const actual = await derive(password, Buffer.from(salt, 'hex'), 32);
  if (!timingSafeEqual(actual, Buffer.from(hash, 'hex'))) return null;
  const token = randomBytes(32).toString('base64url');
  const expires = new Date(Date.now() + SESSION_DAYS * 86_400_000);
  await db.query('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, $3)', [sha256(token), rows[0].id, expires]);
  return token;
}

export async function userFromSession(db: Db, token: string): Promise<string | null> {
  const { rows } = await db.query('SELECT user_id FROM sessions WHERE token_hash = $1 AND expires_at > now()', [sha256(token)]);
  return rows[0]?.user_id ?? null;
}

export async function createApiToken(db: Db, userId: string): Promise<string> {
  const token = `vo_${randomBytes(32).toString('base64url')}`;
  await db.query('INSERT INTO api_tokens (token_hash, user_id) VALUES ($1, $2)', [sha256(token), userId]);
  return token;
}

export async function userFromApiToken(db: Db, token: string): Promise<string | null> {
  const { rows } = await db.query('SELECT user_id FROM api_tokens WHERE token_hash = $1', [sha256(token)]);
  return rows[0]?.user_id ?? null;
}
