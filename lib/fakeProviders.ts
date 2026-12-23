import { execFileSync } from 'node:child_process';
import { PLATFORMS } from './connectors';
import { countChars } from './connectors/http';
import type { Connector, Platform } from './connectors/types';
import type { Connectors } from './router';
import type { Writer } from './writer';

/** Stands in for Gemini in browser tests. */
export const fakeWriter: Writer = async (prompt) => {
  const beat = 'Ini satu kejutan kecil yang membuat kamu tetap menonton sampai habis';
  const hook = /provoke segment, unchanged: (.+)/.exec(prompt)?.[1] ?? 'Sample hook 1';
  return prompt.includes('10 opening hooks')
    ? { hooks: Array.from({ length: 10 }, (_, i) => `Sample hook ${i + 1}`) }
    : { provoke: hook, uncertainty: beat, lock: [beat, beat, beat, beat, beat], satisfy: beat, echo: 'Lalu apa?' };
};

/** Fake connectors for browser tests: they return a short tone and call no platform. */
export function fakeConnectors(): Connectors {
  const tone = () =>
    execFileSync('ffmpeg', ['-loglevel', 'error', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=1', '-f', 'mp3', 'pipe:1']);
  const fake = (platform: Platform): Connector => ({
    platform,
    maxChunk: { size: 3000, measure: 'chars' },
    defaultLimits: { default: 20_000 },
    bucketFor: () => 'default',
    cost: countChars,
    listVoices: async (_key, lang) => [{ id: `${platform}-${lang}`, name: `Sample voice ${platform}`, lang }],
    synthesize: async () => tone(),
  });
  const google: Connector = {
    ...fake('google'),
    defaultLimits: { standard_wavenet: 20_000, neural2: 5_000 },
    shared: { standard_wavenet: ['standard', 'wavenet'] },
    bucketFor: () => 'standard_wavenet',
    modelFor: () => 'wavenet',
    listVoices: async (_key, lang) => [{ id: `${lang}-XX-Wavenet-A`, name: `Sample voice google`, lang }],
  };
  return { ...Object.fromEntries(PLATFORMS.map((p) => [p, fake(p)])), google } as Connectors;
}
