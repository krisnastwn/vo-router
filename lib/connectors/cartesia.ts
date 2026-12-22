import { preset } from '../expressions';
import { call, countChars, read } from './http';
import type { Connector, Voice } from './types';

const BASE = 'https://api.cartesia.ai';
const headers = (key: string) => ({ Authorization: `Bearer ${key}`, 'cartesia-version': '2026-08-14' });

export function cartesiaConnector(fetchFn: typeof fetch = fetch): Connector {
  const get = async (key: string, path: string) => {
    const res = await call(fetchFn, 'cartesia', key, `${BASE}${path}`, { headers: headers(key) });
    return read('cartesia', () => res.json());
  };
  return {
    platform: 'cartesia',
    maxChunk: { size: 3000, measure: 'chars' },
    defaultLimits: { default: 20_000 },
    bucketFor: () => 'default',
    cost: countChars, // assumes 1 credit = 1 character
    async listVoices(key, lang) {
      const voices: Voice[] = [];
      let after = '';
      for (let page = 0; page < 20; page++) {
        const data = (await get(key, `/voices?limit=100${after}`)) as { data: { id: string; name: string; language: string }[]; has_more: boolean };
        voices.push(...data.data.filter((v) => v.language === lang).map((v) => ({ id: v.id, name: v.name, lang })));
        if (!data.has_more || !data.data.length) break;
        after = `&starting_after=${encodeURIComponent(data.data.at(-1)!.id)}`;
      }
      return voices;
    },
    async synthesize(key, { text, voiceId, lang, expression }) {
      const tone = preset(expression);
      const res = await call(fetchFn, 'cartesia', key, `${BASE}/tts/bytes`, {
        method: 'POST',
        headers: { ...headers(key), 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model_id: 'sonic-3.5', transcript: text, voice: { id: voiceId }, language: lang,
          output_format: { container: 'mp3', sample_rate: 44100, bit_rate: 128000 },
          ...(tone && { generation_config: { speed: tone.speed, ...(lang === 'en' && { emotion: tone.emotion }) } }),
        }),
      });
      return read('cartesia', async () => Buffer.from(await res.arrayBuffer()));
    },
    async usage(key) {
      const data = (await get(key, '/balance')) as { remaining_credits: number };
      return { remaining: data.remaining_credits };
    },
  };
}
