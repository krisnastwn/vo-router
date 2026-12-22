import { call, countChars, read } from './http';
import type { Connector, Lang } from './types';

const BASE = 'https://texttospeech.googleapis.com/v1';
const LOCALE: Record<Lang, string> = { id: 'id-ID', en: 'en-US' };
const VOICE_NAME = /^[a-z]{2,3}-[A-Z]{2}-(Standard|Wavenet|Neural2|Chirp3-HD|Studio)-/;
const BUCKETS: Record<string, string> = { Standard: 'standard', Wavenet: 'wavenet', Neural2: 'neural2', 'Chirp3-HD': 'chirp3', Studio: 'studio' };

export function googleConnector(fetchFn: typeof fetch = fetch): Connector {
  const bucketFor = (voiceId: string) => {
    const match = VOICE_NAME.exec(voiceId);
    return match ? BUCKETS[match[1]] : null;
  };
  return {
    platform: 'google',
    maxChunk: { size: 4500, measure: 'bytes' },
    defaultLimits: { standard: 4_000_000, wavenet: 4_000_000, neural2: 1_000_000, chirp3: 1_000_000, studio: 1_000_000 },
    bucketFor,
    cost: countChars,
    async listVoices(key, lang) {
      const res = await call(fetchFn, 'google', key, `${BASE}/voices?languageCode=${LOCALE[lang]}`, { headers: { 'X-Goog-Api-Key': key } });
      const data = await read('google', () => res.json() as Promise<{ voices?: { name: string }[] }>);
      return (data.voices ?? []).filter((v) => bucketFor(v.name)).map((v) => ({ id: v.name, name: v.name, lang }));
    },
    async synthesize(key, { text, voiceId }) {
      const res = await call(fetchFn, 'google', key, `${BASE}/text:synthesize`, {
        method: 'POST',
        headers: { 'X-Goog-Api-Key': key, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          input: { text },
          voice: { languageCode: voiceId.split('-').slice(0, 2).join('-'), name: voiceId },
          audioConfig: { audioEncoding: 'MP3' },
        }),
      });
      return read('google', async () => Buffer.from(((await res.json()) as { audioContent: string }).audioContent, 'base64'));
    },
  };
}
