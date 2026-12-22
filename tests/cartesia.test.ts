import { expect, it } from 'vitest';
import { cartesiaConnector } from '../lib/connectors/cartesia';
import { fakeFetch } from './fakeFetch';

const headers = { Authorization: 'Bearer K', 'cartesia-version': '2026-08-14' };

it('lists paginated voices filtered by language', async () => {
  const { fn, calls } = fakeFetch(
    { body: { data: [{ id: 'v1', name: 'Sari', language: 'id' }, { id: 'v2', name: 'Bob', language: 'en' }], has_more: true } },
    { body: { data: [{ id: 'v3', name: 'Budi', language: 'id' }], has_more: false } },
  );
  expect(await cartesiaConnector(fn).listVoices('K', 'id')).toEqual([
    { id: 'v1', name: 'Sari', lang: 'id' },
    { id: 'v3', name: 'Budi', lang: 'id' },
  ]);
  expect(calls[0].url).toBe('https://api.cartesia.ai/voices?limit=100');
  expect(calls[1].url).toBe('https://api.cartesia.ai/voices?limit=100&starting_after=v2');
  expect(calls[0].headers).toMatchObject(headers);
});

it('synthesizes and reads remaining credits', async () => {
  const { fn, calls } = fakeFetch({ bytes: 'mp3' }, { body: { remaining_credits: 1234 } });
  const c = cartesiaConnector(fn);
  expect((await c.synthesize('K', { text: 'Hello', voiceId: 'v1', lang: 'id' })).toString()).toBe('mp3');
  expect(calls[0]).toMatchObject({
    url: 'https://api.cartesia.ai/tts/bytes',
    method: 'POST',
    headers,
    body: {
      model_id: 'sonic-3.5', transcript: 'Hello', voice: { id: 'v1' }, language: 'id',
      output_format: { container: 'mp3', sample_rate: 44100, bit_rate: 128000 },
    },
  });
  expect(await c.usage!('K')).toEqual({ remaining: 1234 });
  expect(calls[1].url).toBe('https://api.cartesia.ai/balance');
  expect(c.defaultLimits).toEqual({ default: 20000 });
});
