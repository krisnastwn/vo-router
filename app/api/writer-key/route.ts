import { db } from '@/lib/server';
import { body, handler, requireUser } from '@/lib/session';
import { deleteWriterKey, getWriterKey, saveWriterKey } from '@/lib/writer';

/** The key itself is never sent back. */
export const GET = handler(async (req) => {
  const userId = await requireUser(req);
  return Response.json({ saved: (await getWriterKey(await db(), userId)) !== null });
});

export const PUT = handler(async (req) => {
  const userId = await requireUser(req);
  await saveWriterKey(await db(), userId, (await body(req)).key);
  return Response.json({ ok: true });
});

export const DELETE = handler(async (req) => {
  const userId = await requireUser(req);
  await deleteWriterKey(await db(), userId);
  return Response.json({ ok: true });
});
