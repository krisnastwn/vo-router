import { preset } from '../expressions';
import { call, countChars, read } from './http';
import type { Connector, Voice } from './types';

const BASE = 'https://api.elevenlabs.io';

export function elevenLabsConnector(fetchFn: typeof fetch = fetch): Connector {
  const get = async (key: string, path: string) => {
    const res = await call(fetchFn, 'elevenlabs', key, `${BASE}${path}`, { headers: { 'xi-api-key': key } });
    return read('elevenlabs', () => res.json());
  };
  return {
    platform: 'elevenlabs',
    maxChunk: { size: 4500, measure: 'chars' },
    defaultLimits: { default: 10_000 },
    bucketFor: () => 'default',
    cost: countChars,
    async listVoices(key, lang) {
      const voices: Voice[] = [];
      let token = '';
      for (let page = 0; page < 20; page++) {
        const data = (await get(key, `/v2/voices?page_size=100${token}`)) as {
          voices: { voice_id: string; name: string; preview_url?: string }[];
          has_more: boolean;
          next_page_token?: string;
        };
        voices.push(...data.voices.map((v) => ({ id: v.voice_id, name: v.name, lang, previewUrl: v.preview_url })));
        if (!data.has_more || !data.next_page_token) break;
        token = `&next_page_token=${encodeURIComponent(data.next_page_token)}`;
      }
      return voices;
    },
    async synthesize(key, { text, voiceId, expression }) {
      const tone = preset(expression);
      const res = await call(fetchFn, 'elevenlabs', key, `${BASE}/v1/text-to-speech/${encodeURIComponent(voiceId)}?output_format=mp3_44100_128`, {
        method: 'POST',
        headers: { 'xi-api-key': key, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text, model_id: 'eleven_multilingual_v2',
          ...(tone && { voice_settings: { stability: tone.stability, style: tone.style, speed: tone.speed } }),
        }),
      });
      return read('elevenlabs', async () => Buffer.from(await res.arrayBuffer()));
    },
    async usage(key) {
      const data = (await get(key, '/v1/user/subscription')) as { character_count: number };
      return { used: data.character_count };
    },
  };
}
