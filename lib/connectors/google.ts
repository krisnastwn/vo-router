import { preset } from '../expressions';
import { call, countChars, read } from './http';
import type { Connector, Lang } from './types';

const BASE = 'https://texttospeech.googleapis.com/v1';
const LOCALE: Record<Lang, string> = { id: 'id-ID', en: 'en-US' };
const VOICE_NAME = /^[a-z]{2,3}-[A-Z]{2}-(Standard|Wavenet|Neural2|Chirp3-HD|Studio)-/;
const MODELS: Record<string, string> = { Standard: 'standard', Wavenet: 'wavenet', Neural2: 'neural2', 'Chirp3-HD': 'chirp3', Studio: 'studio' };
/** Models that spend one free quota. Google bills Standard and WaveNet under the same SKU. */
export const GOOGLE_SHARED: Record<string, string[]> = { standard_wavenet: ['standard', 'wavenet'] };

export function googleConnector(fetchFn: typeof fetch = fetch): Connector {
  const modelFor = (voiceId: string) => {
    const match = VOICE_NAME.exec(voiceId);
    return match ? MODELS[match[1]] : null;
  };
  const bucketFor = (voiceId: string) => {
    const model = modelFor(voiceId);
    return model && (Object.keys(GOOGLE_SHARED).find((pool) => GOOGLE_SHARED[pool].includes(model)) ?? model);
  };
  return {
    platform: 'google',
    maxChunk: { size: 4500, measure: 'bytes' },
    defaultLimits: { standard_wavenet: 4_000_000, neural2: 1_000_000, chirp3: 1_000_000, studio: 1_000_000 },
    shared: GOOGLE_SHARED,
    bucketFor,
    modelFor,
    cost: countChars,
    async listVoices(key, lang) {
      const res = await call(fetchFn, 'google', key, `${BASE}/voices?languageCode=${LOCALE[lang]}`, { headers: { 'X-Goog-Api-Key': key } });
      const data = await read('google', () => res.json() as Promise<{ voices?: { name: string }[] }>);
      return (data.voices ?? []).filter((v) => bucketFor(v.name)).map((v) => ({ id: v.name, name: v.name, lang }));
    },
    async synthesize(key, { text, voiceId, expression }) {
      const tone = preset(expression);
      // Chirp 3: HD and Studio voices reject the pitch field.
      const pitched = ['standard', 'wavenet', 'neural2'].includes(modelFor(voiceId) ?? '');
      const res = await call(fetchFn, 'google', key, `${BASE}/text:synthesize`, {
        method: 'POST',
        headers: { 'X-Goog-Api-Key': key, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          input: { text },
          voice: { languageCode: voiceId.split('-').slice(0, 2).join('-'), name: voiceId },
          audioConfig: { audioEncoding: 'MP3', ...(tone && { speakingRate: tone.speed }), ...(tone && pitched && { pitch: tone.pitch }) },
        }),
      });
      return read('google', async () => Buffer.from(((await res.json()) as { audioContent: string }).audioContent, 'base64'));
    },
  };
}
