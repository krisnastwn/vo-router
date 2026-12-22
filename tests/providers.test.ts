import { execFileSync } from 'node:child_process';
import { createServer, type Server } from 'node:http';
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { listAccounts, saveAccount } from '../lib/accounts';
import { joinAndNormalize } from '../lib/audio';
import { register } from '../lib/auth';
import type { Db } from '../lib/db';
import { saveProfile } from '../lib/profiles';
import { deleteProvider, listProviders, saveProvider, withCustom } from '../lib/providers';
import { route } from '../lib/router';
import { safeFetch } from '../lib/safeFetch';
import { fakeConnector } from './fakes';
import { testDb } from './helpers';

const mp3 = execFileSync('ffmpeg', ['-loglevel', 'error', '-f', 'lavfi', '-i', 'sine=duration=1', '-f', 'mp3', 'pipe:1']);
const fakes = { google: fakeConnector('google'), cartesia: fakeConnector('cartesia'), elevenlabs: fakeConnector('elevenlabs') };
const settings = { limits: { default: 1000 }, safety: 0.9, resetDay: 1, commercial: true };
let db: Db;
let userId: string;
let server: Server;
let base = '';
let reply: Buffer = mp3;
const seen: { url?: string; auth?: string; body?: any } = {};

beforeAll(async () => {
  server = createServer((req, res) => {
    let data = '';
    req.on('data', (c) => (data += c));
    req.on('end', () => {
      Object.assign(seen, { url: req.url, auth: req.headers.authorization, body: JSON.parse(data || '{}') });
      res.end(reply);
    });
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}/v1`;
});
afterAll(() => { server.close(); });
beforeEach(async () => {
  db = await testDb();
  userId = await register(db, 'a@x.test', 'secret-123');
  reply = mp3;
});
afterEach(() => { vi.unstubAllEnvs(); });

const add = (extra: object = {}) =>
  saveProvider(db, userId, { name: 'My Server', baseUrl: base, model: 'tts-1', voices: 'alloy, nova', maxChars: 4000, ...extra });

it.each([
  'https://127.0.0.1/v1', 'https://localhost/v1', 'https://10.0.0.5/v1', 'https://192.168.1.2/v1',
  'https://169.254.169.254/latest', 'https://[::1]/v1', 'https://[::ffff:127.0.0.1]/v1', 'http://example.com/v1',
])('refuses %s', async (url) => {
  await expect(safeFetch(url)).rejects.toThrow(/private|https/);
  await expect(add({ baseUrl: url })).rejects.toThrow(/private|https/);
});

it('speaks to an OpenAI-compatible server when its own platform is full', async () => {
  vi.stubEnv('ALLOW_PRIVATE_PROVIDERS', 'true');
  const id = await add();
  expect(id).toBe('custom-my-server');
  await saveAccount(db, userId, id, { ...settings, key: 'sk-test' });
  await saveAccount(db, userId, 'google', { ...settings, limits: { default: 1 }, key: 'g' });
  await saveProfile(db, userId, { name: 'N', lang: 'id', voices: [{ platform: 'google', voiceId: 'g' }, { platform: id, voiceId: 'nova' }] });
  const result = await route(db, fakes, {
    userId, text: 'halo', lang: 'id', commercial: false, now: new Date(), expression: 'calm',
    candidates: [{ platform: 'google', voiceId: 'g' }, { platform: id, voiceId: 'nova' }],
  });
  expect(result).toMatchObject({ ok: true, used: { platform: id } });
  expect(seen).toMatchObject({ url: '/v1/audio/speech', auth: 'Bearer sk-test', body: { model: 'tts-1', input: 'halo', voice: 'nova', response_format: 'mp3', speed: 0.9 } });
  const conns = await withCustom(db, userId, fakes);
  expect((await conns[id]!.listVoices('k', 'id')).map((v) => v.id)).toEqual(['alloy', 'nova']);
});

it('refuses a reply that is not audio', async () => {
  vi.stubEnv('ALLOW_PRIVATE_PROVIDERS', 'true');
  const id = await add();
  reply = Buffer.from('#EXTM3U\nfile:///etc/passwd\n');
  const conns = await withCustom(db, userId, fakes);
  await expect(conns[id]!.synthesize('k', { text: 'a', voiceId: 'alloy', lang: 'id' })).rejects.toThrow('not audio');
  await expect(joinAndNormalize([reply])).rejects.toThrow();
});

it('checks names, keeps them unique and removes keys with the platform', async () => {
  vi.stubEnv('ALLOW_PRIVATE_PROVIDERS', 'true');
  await expect(add({ name: '!!' })).rejects.toThrow('name');
  await expect(add({ voices: ' , ' })).rejects.toThrow('voice');
  const id = await add();
  await expect(add()).rejects.toThrow('already');
  await add({ id, model: 'kokoro' });
  expect(await listProviders(db, userId)).toMatchObject([{ id, model: 'kokoro', voices: ['alloy', 'nova'] }]);
  await saveAccount(db, userId, id, { ...settings, key: 'sk' });
  await deleteProvider(db, userId, id);
  expect([await listProviders(db, userId), await listAccounts(db, userId, id)]).toEqual([[], []]);
  await expect(saveProfile(db, userId, { name: 'N', lang: 'id', voices: [{ platform: id, voiceId: 'alloy' }] })).rejects.toThrow('Invalid voice');
});
