import { withCustom } from '@/lib/providers';
import { isExpression } from '@/lib/expressions';
import type { Platform } from '@/lib/connectors/types';
import { route } from '@/lib/router';
import { db, deps } from '@/lib/server';
import { body, handler, HttpError, mp3, requireUser } from '@/lib/session';

const SENTENCE = { id: 'Halo, ini contoh suara saya.', en: 'Hello, this is a sample of my voice.' };

export const POST = handler(async (req) => {
  const userId = await requireUser(req);
  const { platform, voiceId, lang, expression = 'normal' } = await body(req);
  if (typeof platform !== 'string' || !Object.hasOwn(await withCustom(await db(), userId, deps().conns), platform) || typeof voiceId !== 'string' || (lang !== 'id' && lang !== 'en') || !isExpression(expression)) {
    throw new HttpError(400, 'Invalid parameters');
  }
  const { conns, join } = deps();
  const result = await route(await db(), conns, {
    userId, text: SENTENCE[lang as 'id' | 'en'], lang, candidates: [{ platform: platform as Platform, voiceId }], commercial: false, now: new Date(), expression,
  });
  if (!result.ok) throw new HttpError(409, 'Could not create a sample: check the key and remaining quota for this platform');
  return mp3(await join(result.chunks));
});
