import { createApiToken } from '@/lib/auth';
import { db } from '@/lib/server';
import { handler, requireUser } from '@/lib/session';

export const POST = handler(async (req) => {
  const userId = await requireUser(req);
  return Response.json({ token: await createApiToken(await db(), userId) });
});

/** Revokes all of the user's API tokens. */
export const DELETE = handler(async (req) => {
  const userId = await requireUser(req);
  await (await db()).query('DELETE FROM api_tokens WHERE user_id = $1', [userId]);
  return Response.json({ ok: true });
});
