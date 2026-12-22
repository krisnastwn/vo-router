import { spawn } from 'node:child_process';
import { mkdtemp, readFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { GET } from '../app/api/v1/profiles/route';
import { createApiToken, register } from '../lib/auth';
import { EXPRESSIONS } from '../lib/expressions';
import { saveProfile } from '../lib/profiles';
import { testDb } from './helpers';

let api: Server;
let url = '';
let out = '';
const seen: { auth?: string; body?: any; expression?: string; platform?: string } = {};

beforeAll(async () => {
  out = await mkdtemp(join(tmpdir(), 'vo-mcp-'));
  api = createServer((req, res) => {
    let data = '';
    req.on('data', (c) => (data += c));
    req.on('end', () => {
      seen.auth = req.headers.authorization;
      if (req.url === '/v1/profiles') return res.end(JSON.stringify({ profiles: [{ name: 'Narrator', lang: 'id', platforms: ['google'] }] }));
      seen.body = JSON.parse(data);
      if (seen.body.voice === 'Narrator') { seen.expression = seen.body.expression; seen.platform = seen.body.platform; }
      if (seen.body.voice !== 'Narrator') {
        res.statusCode = 404;
        return res.end(JSON.stringify({ error: { code: 'no_profile', message: 'Voice profile not found' } }));
      }
      res.setHeader('X-VO-Platform', 'google').end('MP3DATA');
    });
  });
  await new Promise<void>((r) => api.listen(0, '127.0.0.1', r));
  url = `http://127.0.0.1:${(api.address() as { port: number }).port}`;
});
afterAll(() => { api.close(); });

/** Sends the messages to the MCP server and returns the answers by id. */
async function talk(env: Record<string, string>, messages: object[]) {
  const child = spawn('node', ['mcp/server.mjs'], { env: { ...process.env, ...env } });
  const answers: Record<number, any> = {};
  const wanted = messages.filter((m) => 'id' in m).length;
  const done = new Promise<void>((resolve) => {
    createInterface({ input: child.stdout }).on('line', (line) => {
      const msg = JSON.parse(line);
      answers[msg.id] = msg;
      if (Object.keys(answers).length === wanted) resolve();
    });
  });
  for (const m of messages) child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', ...m })}\n`);
  await done;
  child.kill();
  return answers;
}

const call = (id: number, name: string, args: object = {}) => ({ id, method: 'tools/call', params: { name, arguments: args } });

it('lists its tools, lists profiles and saves a voice-over as a file', async () => {
  const a = await talk({ VO_URL: url, VO_TOKEN: 'secret', VO_OUTPUT_DIR: out }, [
    { id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } },
    { method: 'notifications/initialized' },
    { id: 2, method: 'tools/list' },
    call(3, 'list_profiles'),
    call(4, 'generate_voiceover', { profile: 'Narrator', text: 'halo', expression: 'calm', platform: 'google' }),
    call(5, 'generate_voiceover', { profile: 'Missing', text: 'halo' }),
    { id: 6, method: 'nope' },
  ]);
  expect(a[1].result).toMatchObject({ protocolVersion: '2025-06-18', capabilities: { tools: {} } });
  expect(a[2].result.tools.map((t: any) => t.name)).toEqual(['list_profiles', 'generate_voiceover']);
  expect(a[3].result.content[0].text).toContain('Narrator');
  const path = /(\/\S+\.mp3)/.exec(a[4].result.content[0].text)![1];
  expect(path.startsWith(out)).toBe(true);
  expect(await readFile(path, 'utf8')).toBe('MP3DATA');
  expect(a[5].result).toMatchObject({ isError: true });
  expect(a[5].result.content[0].text).toContain('Voice profile not found');
  expect(a[6].error.code).toBe(-32601);
  expect(seen.auth).toBe('Bearer secret');
  expect(seen.expression).toBe('calm');
  expect(seen.platform).toBe('google');
  const tool = a[2].result.tools[1];
  expect(tool.inputSchema.properties.expression.enum).toEqual(['normal', ...Object.keys(EXPRESSIONS)]);
});

it('will not send the token over plain HTTP to another machine', async () => {
  const a = await talk({ VO_URL: 'http://example.com', VO_TOKEN: 'secret' }, [call(1, 'list_profiles')]);
  expect(a[1].result).toMatchObject({ isError: true });
  expect(a[1].result.content[0].text).toContain('https');
});

it('GET /v1/profiles needs a token and hides voice ids', async () => {
  const db = await testDb();
  vi.stubGlobal('voDb', Promise.resolve(db));
  const user = await register(db, 'a@x.test', 'secret-123');
  await saveProfile(db, user, { name: 'Narrator', lang: 'id', voices: [{ platform: 'google', voiceId: 'g' }] });
  const token = await createApiToken(db, user);
  const get = (auth: string) => GET(new Request('http://x/v1/profiles', { headers: { Authorization: auth } }), {});
  expect((await get('Bearer wrong')).status).toBe(401);
  expect(await (await get(`Bearer ${token}`)).json()).toEqual({ profiles: [{ name: 'Narrator', lang: 'id', platforms: ['google'] }] });
});
