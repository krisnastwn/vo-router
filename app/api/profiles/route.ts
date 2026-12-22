import { deleteProfile, listProfiles, saveProfile } from '@/lib/profiles';
import { db } from '@/lib/server';
import { body, handler, requireUser } from '@/lib/session';

export const GET = handler(async (req) => {
  const userId = await requireUser(req);
  return Response.json({ profiles: await listProfiles(await db(), userId) });
});

export const POST = handler(async (req) => {
  const userId = await requireUser(req);
  const { id, name, lang, voices } = await body(req);
  return Response.json({ id: await saveProfile(await db(), userId, { id, name, lang, voices }) });
});

export const DELETE = handler(async (req) => {
  const userId = await requireUser(req);
  await deleteProfile(await db(), userId, new URL(req.url).searchParams.get('id') ?? '');
  return Response.json({ ok: true });
});
