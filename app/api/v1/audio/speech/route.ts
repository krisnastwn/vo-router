import { userFromApiToken } from '@/lib/auth';
import { PLATFORMS } from '@/lib/connectors';
import type { Platform } from '@/lib/connectors/types';
import { isExpression } from '@/lib/expressions';
import { getAudio, runGeneration } from '@/lib/generate';
import { db, deps } from '@/lib/server';
import { body, handler, mp3 } from '@/lib/session';

const ERRORS = {
  invalid_token: [401, 'Invalid API token'],
  invalid_commercial: [400, 'commercial must be true or false (boolean)'],
  invalid_expression: [400, 'expression must be normal, cheerful, calm, energetic or sad'],
  invalid_platform: [400, 'platform must be google, cartesia or elevenlabs'],
  invalid_text: [400, 'The script is empty or longer than 20,000 characters'],
  no_profile: [404, 'Voice profile not found'],
  no_capacity: [429, 'No platform has enough quota'],
} as const;

const fail = (code: keyof typeof ERRORS) =>
  Response.json({ error: { code, message: ERRORS[code][1] } }, { status: ERRORS[code][0] });

export const POST = handler(async (req) => {
  const token = /^Bearer (.+)$/.exec(req.headers.get('authorization') ?? '')?.[1];
  const store = await db();
  const userId = token ? await userFromApiToken(store, token) : null;
  if (!userId) return fail('invalid_token');

  const { input, voice, commercial, expression = 'normal', platform } = await body(req);
  if (platform !== undefined && !PLATFORMS.includes(platform as Platform)) return fail('invalid_platform');
  if (!isExpression(expression)) return fail('invalid_expression');
  if (commercial !== undefined && typeof commercial !== 'boolean') return fail('invalid_commercial');
  const result = await runGeneration(store, deps(), userId, { profileId: String(voice), text: input, commercial: commercial === true, expression, platform });
  if (!result.ok) return fail(result.error);
  return mp3((await getAudio(store, userId, result.id))!, { 'X-VO-Platform': result.platform });
});
