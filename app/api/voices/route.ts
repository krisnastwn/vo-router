import { listAccounts } from '@/lib/accounts';
import { withCustom } from '@/lib/providers';
import type { Lang, Platform } from '@/lib/connectors/types';
import { db, deps } from '@/lib/server';
import { handler, HttpError, requireUser } from '@/lib/session';

export const GET = handler(async (req) => {
  const userId = await requireUser(req);
  const query = new URL(req.url).searchParams;
  const platform = query.get('platform') as Platform;
  const lang = query.get('lang') as Lang;
  const conns = await withCustom(await db(), userId, deps().conns);
  if (!Object.hasOwn(conns, platform) || (lang !== 'id' && lang !== 'en')) throw new HttpError(400, 'Invalid parameters');
  const accounts = await listAccounts(await db(), userId, platform);
  const account = accounts.find((a) => a.keyStatus === 'ok') ?? accounts[0];
  if (!account) throw new HttpError(400, 'Add an API key for this platform first');
  return Response.json({ voices: await conns[platform]!.listVoices(account.key, lang) });
});
