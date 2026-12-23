import { ProviderError } from '@/lib/connectors/types';
import { db, writer } from '@/lib/server';
import { body, handler, HttpError, requireUser } from '@/lib/session';
import { getWriterKey, parseBrief, writeHooks, writeScript } from '@/lib/writer';

const PROBLEMS = {
  auth: 'Gemini rejected the API key. Save a new one.',
  rate: 'Gemini’s limit is reached. Wait a while and try again.',
  quota: 'Gemini’s limit is reached. Wait a while and try again.',
};

export const POST = handler(async (req) => {
  const userId = await requireUser(req);
  const input = await body(req);
  const brief = parseBrief(input);
  const key = await getWriterKey(await db(), userId);
  if (!key) throw new HttpError(400, 'Add your Gemini API key first');
  try {
    if (input.action === 'hooks') return Response.json({ hooks: await writeHooks(writer(key), brief) });
    return Response.json({ script: await writeScript(writer(key), brief, typeof input.hook === 'string' ? input.hook : '') });
  } catch (error) {
    const problem = error instanceof ProviderError && PROBLEMS[error.kind as keyof typeof PROBLEMS];
    if (problem) throw new HttpError(502, problem);
    throw error;
  }
});
