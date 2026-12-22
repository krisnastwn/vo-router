import { getAccount } from '@/lib/accounts';
import { PLATFORMS } from '@/lib/connectors';
import type { Lang, Platform } from '@/lib/connectors/types';
import { db, deps } from '@/lib/server';
import { handler, HttpError, requireUser } from '@/lib/session';

export const GET = handler(async (req) => {
  const userId = await requireUser(req);
  const query = new URL(req.url).searchParams;
  const platform = query.get('platform') as Platform;
  const lang = query.get('lang') as Lang;
  if (!PLATFORMS.includes(platform) || (lang !== 'id' && lang !== 'en')) throw new HttpError(400, 'Invalid parameters');
  const account = await getAccount(await db(), userId, platform);
  if (!account) throw new HttpError(400, 'Add an API key for this platform first');
  return Response.json({ voices: await deps().conns[platform].listVoices(account.key, lang) });
});
