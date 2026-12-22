import { userFromApiToken } from '@/lib/auth';
import { getAudio, runGeneration } from '@/lib/generate';
import { db, deps } from '@/lib/server';
import { body, handler, mp3 } from '@/lib/session';

const ERRORS = {
  invalid_token: [401, 'Invalid API token'],
  invalid_commercial: [400, 'commercial must be true or false (boolean)'],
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

  const { input, voice, commercial } = await body(req);
  if (commercial !== undefined && typeof commercial !== 'boolean') return fail('invalid_commercial');
  const result = await runGeneration(store, deps(), userId, { profileId: String(voice), text: input, commercial: commercial === true });
  if (!result.ok) return fail(result.error);
  return mp3((await getAudio(store, userId, result.id))!, { 'X-VO-Platform': result.platform });
});
