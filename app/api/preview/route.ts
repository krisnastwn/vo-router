import { PLATFORMS } from '@/lib/connectors';
import type { Platform } from '@/lib/connectors/types';
import { validText } from '@/lib/generate';
import { getProfile } from '@/lib/profiles';
import { only, preview } from '@/lib/router';
import { db, deps } from '@/lib/server';
import { body, flag, handler, HttpError, requireUser } from '@/lib/session';

export const POST = handler(async (req) => {
  const userId = await requireUser(req);
  const { profileId, text, commercial, platform } = await body(req);
  if (platform !== undefined && !PLATFORMS.includes(platform as Platform)) throw new HttpError(400, 'Unknown platform');
  if (!validText(text)) throw new HttpError(400, 'The script is empty or longer than 20,000 characters');
  const store = await db();
  const profile = await getProfile(store, userId, String(profileId));
  if (!profile) throw new HttpError(404, 'Profile not found');
  return Response.json(
    await preview(store, deps().conns, {
      userId, text: text.trim(), lang: profile.lang, candidates: only(profile.voices, platform as Platform | undefined), commercial: flag(commercial), now: new Date(),
    }),
  );
});
