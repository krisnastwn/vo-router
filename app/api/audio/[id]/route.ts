import { getAudio } from '@/lib/generate';
import { db } from '@/lib/server';
import { handler, HttpError, mp3, requireUser } from '@/lib/session';

export const GET = handler<{ params: Promise<{ id: string }> }>(async (req, { params }) => {
  const userId = await requireUser(req);
  const audio = await getAudio(await db(), userId, (await params).id);
  if (!audio) throw new HttpError(404, 'Audio tidak ada atau sudah lewat 7 hari');
  return mp3(audio);
});
