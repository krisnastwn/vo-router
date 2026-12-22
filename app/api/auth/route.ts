import { login, register, SESSION_DAYS } from '@/lib/auth';
import { sha256 } from '@/lib/crypto';
import { db } from '@/lib/server';
import { allow, clearAttempts } from '@/lib/throttle';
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
  if (typeof email !== 'string' || typeof password !== 'string') throw new HttpError(400, 'Email and password are required');
  const tooMany = () => new HttpError(429, 'Too many attempts. Try again in 15 minutes.');
  // The IP address is only known when there is a proxy in front of the app.
  const ip = req.headers.get('x-forwarded-for')?.split(',').at(-1)?.trim();
  if (ip && !(await allow(store, `ip:${ip}`, 30))) throw tooMany();
  const account = `email:${email.trim().toLowerCase().slice(0, 254)}`;
  if (!(await allow(store, account, 10))) throw tooMany();
  if (action === 'register') {
    if (process.env.ALLOW_REGISTRATION === 'false') throw new HttpError(403, 'Registration is closed');
    await register(store, email, password);
  }
  const token = await login(store, email, password);
  if (!token) throw new HttpError(401, 'Wrong email or password');
  await clearAttempts(store, account);
  return Response.json({ ok: true }, { headers: { 'Set-Cookie': cookie(token, SESSION_DAYS * 86_400) } });
});
