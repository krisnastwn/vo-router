import { beforeAll, describe, expect, it } from 'vitest';
import { register } from '../lib/auth';
import { deleteWriterKey, geminiWriter, getWriterKey, parseBrief, saveWriterKey, writeHooks, writeScript, type Writer } from '../lib/writer';
import { fakeFetch } from './fakeFetch';
import { testDb } from './helpers';

beforeAll(() => { process.env.ENCRYPTION_KEY = Buffer.alloc(32, 7).toString('base64'); });

const brief = parseBrief({ topic: 'Paus biru', niche: 'fakta hewan', lang: 'id', tone: 'santai', length: 45 });
const script = { provoke: 'a', uncertainty: 'b', lock: ['c'], satisfy: 'd', echo: 'e' };
const replying = (reply: unknown) => {
  const prompts: string[] = [];
  const writer: Writer = async (prompt) => { prompts.push(prompt); return reply; };
  return { writer, prompts };
};
const gemini = (text: string) => ({ body: { candidates: [{ content: { parts: [{ text }] } }] } });

describe('script writer', () => {
  it('validates the brief', () => {
    expect(brief).toMatchObject({ topic: 'Paus biru', audience: '', length: 45 });
    for (const bad of [{ topic: ' ' }, { topic: 'x'.repeat(301) }, { lang: 'fr' }, { tone: 'x' }, { length: 90 }]) {
      expect(() => parseBrief({ ...brief, ...bad })).toThrow();
    }
  });
  it('asks for the brief, language, length and the chosen hook', async () => {
    const { writer, prompts } = replying(script);
    expect(await writeScript(writer, brief, 'Hook pilihan')).toEqual(script);
    for (const part of ['Paus biru', 'fakta hewan', 'Indonesian', '45', 'santai', 'Hook pilihan', 'Provoke', 'Echo']) {
      expect(prompts[0]).toContain(part);
    }
  });
  it('returns at most 10 non-empty hooks and rejects anything else', async () => {
    const hooks = [...Array(12).keys()].map((i) => `hook ${i}`);
    expect(await writeHooks(replying({ hooks: ['', ...hooks] }).writer, brief)).toEqual(hooks.slice(0, 10));
    await expect(writeHooks(replying({ hooks: 'x' }).writer, brief)).rejects.toThrow('try again');
  });
  it('calls Gemini with the key in a header and reads the JSON reply', async () => {
    const { fn, calls } = fakeFetch(gemini(JSON.stringify(script)));
    expect(await geminiWriter('SECRET', fn)('prompt', {})).toEqual(script);
    expect(calls[0].url).toContain('gemini-flash-latest:generateContent');
    expect(calls[0].url).not.toContain('SECRET');
    expect(calls[0].headers['x-goog-api-key']).toBe('SECRET');
  });
  it('turns a broken or refused reply into a readable error without the key', async () => {
    await expect(geminiWriter('SECRET', fakeFetch(gemini('not json')).fn)('p', {})).rejects.toThrow('broken response');
    await expect(geminiWriter('SECRET', fakeFetch({ body: {} }).fn)('p', {})).rejects.toThrow('broken response');
    const refused = geminiWriter('SECRET', fakeFetch({ status: 400, bytes: 'API key not valid: SECRET' }).fn)('p', {});
    await expect(refused).rejects.toMatchObject({ kind: 'auth', message: expect.not.stringContaining('SECRET') });
  });
  it('stores the key encrypted, per user', async () => {
    const db = await testDb();
    const user = await register(db, 'a@x.test', 'secret-123');
    const id = typeof user === 'string' ? user : (user as { id: string }).id;
    expect(await getWriterKey(db, id)).toBeNull();
    await saveWriterKey(db, id, 'KEY-1');
    await saveWriterKey(db, id, ' KEY-2 ');
    expect(await getWriterKey(db, id)).toBe('KEY-2');
    expect(JSON.stringify((await db.query('SELECT * FROM writer_keys')).rows)).not.toContain('KEY-2');
    await expect(saveWriterKey(db, id, '  ')).rejects.toThrow('API key is required');
    await deleteWriterKey(db, id);
    expect(await getWriterKey(db, id)).toBeNull();
  });
});
