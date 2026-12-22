import { expect, it } from 'vitest';
import { elevenLabsConnector } from '../lib/connectors/elevenlabs';
import { fakeFetch } from './fakeFetch';

it('daftar suara berhalaman dan berlaku untuk bahasa yang diminta', async () => {
  const { fn, calls } = fakeFetch(
    { body: { voices: [{ voice_id: 'a', name: 'Ana', preview_url: 'https://x/a.mp3' }], has_more: true, next_page_token: 't2' } },
    { body: { voices: [{ voice_id: 'b', name: 'Ben' }], has_more: false } },
  );
  expect(await elevenLabsConnector(fn).listVoices('K', 'id')).toEqual([
    { id: 'a', name: 'Ana', lang: 'id', previewUrl: 'https://x/a.mp3' },
    { id: 'b', name: 'Ben', lang: 'id', previewUrl: undefined },
  ]);
  expect(calls[0].url).toBe('https://api.elevenlabs.io/v2/voices?page_size=100');
  expect(calls[1].url).toBe('https://api.elevenlabs.io/v2/voices?page_size=100&next_page_token=t2');
  expect(calls[0].headers['xi-api-key']).toBe('K');
});

it('synthesize dan pemakaian', async () => {
  const { fn, calls } = fakeFetch({ bytes: 'mp3' }, { body: { character_count: 250, character_limit: 10000 } });
  const c = elevenLabsConnector(fn);
  expect((await c.synthesize('K', { text: 'Halo', voiceId: 'a/b', lang: 'id' })).toString()).toBe('mp3');
  expect(calls[0]).toMatchObject({
    url: 'https://api.elevenlabs.io/v1/text-to-speech/a%2Fb?output_format=mp3_44100_128',
    method: 'POST',
    body: { text: 'Halo', model_id: 'eleven_multilingual_v2' },
  });
  expect(await c.usage!('K')).toEqual({ used: 250 });
  expect(calls[1].url).toBe('https://api.elevenlabs.io/v1/user/subscription');
});

it.each([
  [401, { detail: { status: 'quota_exceeded' } }, 'quota'],
  [401, { detail: { status: 'invalid_api_key' } }, 'auth'],
  [402, { detail: { status: 'payment_required', message: 'Free users cannot use library voices via the API' } }, 'voice'],
])('error %i dipetakan dengan benar (%#)', async (status, body, kind) => {
  const { fn } = fakeFetch({ status, body });
  const err = await elevenLabsConnector(fn).synthesize('K', { text: 'a', voiceId: 'a', lang: 'id' }).catch((e) => e);
  expect(err.kind).toBe(kind);
});
