import { login, register, SESSION_DAYS } from '@/lib/auth';
import { sha256 } from '@/lib/crypto';
import { db } from '@/lib/server';
import { body, COOKIE, handler, HttpError, sessionToken } from '@/lib/session';

const cookie = (value: string, maxAge: number) =>
  `${COOKIE}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${process.env.NODE_ENV === 'production' ? '; Secure' : ''}`;

export const POST = handler(async (req) => {
  const { action, email, password } = await body(req);
  const store = await db();
  if (action === 'logout') {
    const token = sessionToken(req);
    if (token) await store.query('DELETE FROM sessions WHERE token_hash = $1', [sha256(token)]);
    return Response.json({ ok: true }, { headers: { 'Set-Cookie': cookie('', 0) } });
  }
  if (typeof email !== 'string' || typeof password !== 'string') throw new HttpError(400, 'Email dan password wajib diisi');
  if (action === 'register') await register(store, email, password);
  const token = await login(store, email, password);
  if (!token) throw new HttpError(401, 'Email atau password salah');
  return Response.json({ ok: true }, { headers: { 'Set-Cookie': cookie(token, SESSION_DAYS * 86_400) } });
});
