import { preset } from '../expressions';
import { safeFetch } from '../safeFetch';
import { call, countChars, read } from './http';
import { ProviderError, type Connector, type CustomPlatform } from './types';

export type ProviderConfig = { id: CustomPlatform; name: string; baseUrl: string; model: string; voices: string[]; maxChars: number };

// MP3, WAV, Ogg or FLAC by their first bytes. Anything else never reaches ffmpeg.
const isAudio = (b: Buffer) =>
  ['ID3', 'RIFF', 'OggS', 'fLaC'].some((magic) => b.subarray(0, magic.length).toString('latin1') === magic) || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0);

/** Any service that speaks OpenAI's POST /audio/speech. */
export function openaiConnector(config: ProviderConfig, fetchFn: typeof fetch = safeFetch): Connector {
  const platform = config.id;
  return {
    platform,
    maxChunk: { size: config.maxChars, measure: 'chars' },
    defaultLimits: { default: 10_000 },
    bucketFor: () => 'default',
    cost: countChars,
    listVoices: async (_key, lang) => config.voices.map((voice) => ({ id: voice, name: voice, lang })),
    async synthesize(key, { text, voiceId, expression }) {
      const tone = preset(expression);
      const res = await call(fetchFn, platform, key, `${config.baseUrl}/audio/speech`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: config.model, input: text, voice: voiceId, response_format: 'mp3', ...(tone && { speed: tone.speed }) }),
      });
      const audio = await read(platform, async () => Buffer.from(await res.arrayBuffer()));
      if (!isAudio(audio)) throw new ProviderError('other', `${platform}: the reply is not audio`);
      return audio;
    },
  };
}
