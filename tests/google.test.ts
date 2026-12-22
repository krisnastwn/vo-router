import { expect, it } from 'vitest';
import { googleConnector } from '../lib/connectors/google';
import { fakeFetch } from './fakeFetch';

it('bucket mengikuti jenis suara; suara tanpa jatah gratis ditolak', () => {
  const g = googleConnector();
  expect(g.bucketFor('id-ID-Chirp3-HD-Kore')).toBe('chirp3');
  expect(g.bucketFor('id-ID-Wavenet-A')).toBe('wavenet');
  expect(g.bucketFor('en-US-Standard-B')).toBe('standard');
  expect(g.bucketFor('Kore')).toBeNull();
  expect(g.cost('a😀 b')).toBe(4);
});

it('daftar suara hanya memuat jenis yang dikenal', async () => {
  const { fn, calls } = fakeFetch({ body: { voices: [{ name: 'id-ID-Wavenet-A' }, { name: 'Kore' }] } });
  expect(await googleConnector(fn).listVoices('K', 'id')).toEqual([{ id: 'id-ID-Wavenet-A', name: 'id-ID-Wavenet-A', lang: 'id' }]);
  expect(calls[0].url).toBe('https://texttospeech.googleapis.com/v1/voices?languageCode=id-ID');
  expect(calls[0].headers['X-Goog-Api-Key']).toBe('K');
});

it('synthesize mengirim permintaan yang benar', async () => {
  const { fn, calls } = fakeFetch({ body: { audioContent: Buffer.from('mp3').toString('base64') } });
  const out = await googleConnector(fn).synthesize('K', { text: 'Halo', voiceId: 'id-ID-Wavenet-A', lang: 'id' });
  expect(out.toString()).toBe('mp3');
  expect(calls[0]).toMatchObject({
    url: 'https://texttospeech.googleapis.com/v1/text:synthesize',
    method: 'POST',
    body: { input: { text: 'Halo' }, voice: { languageCode: 'id-ID', name: 'id-ID-Wavenet-A' }, audioConfig: { audioEncoding: 'MP3' } },
  });
});

it.each([
  [403, 'API key not valid', 'auth'],
  [400, 'API key not valid. Please pass a valid API key.', 'auth'],
  [429, 'Rate limit', 'rate'],
  [429, 'Quota exceeded for quota metric', 'quota'],
  [404, 'not found', 'voice'],
  [400, "Voice 'x' does not exist.", 'voice'],
  [500, 'boom', 'other'],
])('error %i %s menjadi %s, tanpa membocorkan key', async (status, message, kind) => {
  const { fn } = fakeFetch({ status, body: { error: { message: `${message} KUNCI-RAHASIA` } } });
  const err = await googleConnector(fn)
    .synthesize('KUNCI-RAHASIA', { text: 'a', voiceId: 'id-ID-Wavenet-A', lang: 'id' })
    .catch((e) => e);
  expect(err.kind).toBe(kind);
  expect(err.message).not.toContain('KUNCI-RAHASIA');
});
