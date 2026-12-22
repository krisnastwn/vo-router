import { userFromApiToken } from '@/lib/auth';
import { listProfiles } from '@/lib/profiles';
import { db } from '@/lib/server';
import { handler } from '@/lib/session';

export const GET = handler(async (req) => {
  const token = /^Bearer (.+)$/.exec(req.headers.get('authorization') ?? '')?.[1];
  const store = await db();
  const userId = token ? await userFromApiToken(store, token) : null;
  if (!userId) return Response.json({ error: { code: 'invalid_token', message: 'Invalid API token' } }, { status: 401 });
  const profiles = (await listProfiles(store, userId)).map(({ name, lang, voices }) => ({ name, lang, platforms: voices.map((v) => v.platform) }));
  return Response.json({ profiles });
});
