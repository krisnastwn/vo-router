import { runGeneration } from '@/lib/generate';
import { db, deps } from '@/lib/server';
import { body, handler, requireUser } from '@/lib/session';

export const POST = handler(async (req) => {
  const userId = await requireUser(req);
  const { profileId, text, commercial } = await body(req);
  const result = await runGeneration(await db(), deps(), userId, { profileId: String(profileId), text, commercial: commercial === true });
  const status = result.ok ? 200 : { invalid_text: 400, no_profile: 404, no_capacity: 429 }[result.error];
  return Response.json(result, { status });
});
