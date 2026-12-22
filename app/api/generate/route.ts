import { PLATFORMS } from '@/lib/connectors';
import type { Platform } from '@/lib/connectors/types';
import { isExpression } from '@/lib/expressions';
import { runGeneration } from '@/lib/generate';
import { db, deps } from '@/lib/server';
import { body, flag, handler, HttpError, requireUser } from '@/lib/session';

export const POST = handler(async (req) => {
  const userId = await requireUser(req);
  const { profileId, text, commercial, expression = 'normal', platform } = await body(req);
  if (platform !== undefined && !PLATFORMS.includes(platform as Platform)) throw new HttpError(400, 'Unknown platform');
  if (!isExpression(expression)) throw new HttpError(400, 'Unknown expression');
  const result = await runGeneration(await db(), deps(), userId, { profileId: String(profileId), text, commercial: flag(commercial), expression, platform });
  const status = result.ok ? 200 : { invalid_text: 400, no_profile: 404, no_capacity: 429 }[result.error];
  const message = result.ok ? undefined : {
    invalid_text: 'The script is empty or longer than 20,000 characters',
    no_profile: 'Voice profile not found',
    no_capacity: 'No platform has enough quota',
  }[result.error];
  return Response.json({ ...result, message }, { status });
});
