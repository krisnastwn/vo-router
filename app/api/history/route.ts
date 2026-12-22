import { listGenerations } from '@/lib/generate';
import { db } from '@/lib/server';
import { handler, requireUser } from '@/lib/session';

export const GET = handler(async (req) => {
  const userId = await requireUser(req);
  return Response.json({ items: await listGenerations(await db(), userId) });
});
