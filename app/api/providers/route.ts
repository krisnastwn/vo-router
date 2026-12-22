import { deleteProvider, saveProvider } from '@/lib/providers';
import { db } from '@/lib/server';
import { body, handler, requireUser } from '@/lib/session';

const text = (value: unknown) => (typeof value === 'string' ? value : undefined);

export const POST = handler(async (req) => {
  const userId = await requireUser(req);
  const data = await body(req);
  const id = await saveProvider(await db(), userId, {
    id: text(data.id), name: text(data.name), baseUrl: text(data.baseUrl), model: text(data.model), voices: text(data.voices),
    maxChars: data.maxChars === undefined ? undefined : Number(data.maxChars),
  });
  return Response.json({ ok: true, id });
});

export const DELETE = handler(async (req) => {
  const userId = await requireUser(req);
  await deleteProvider(await db(), userId, new URL(req.url).searchParams.get('id') ?? '');
  return Response.json({ ok: true });
});
