import { execFileSync } from 'node:child_process';
import { PLATFORMS } from './connectors';
import { countChars } from './connectors/http';
import type { Connector, Platform } from './connectors/types';
import type { Connectors } from './router';

/** Konektor tiruan untuk tes web: menghasilkan nada pendek, tidak memanggil platform mana pun. */
export function fakeConnectors(): Connectors {
  const tone = () =>
    execFileSync('ffmpeg', ['-loglevel', 'error', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=1', '-f', 'mp3', 'pipe:1']);
  const fake = (platform: Platform): Connector => ({
    platform,
    maxChunk: { size: 3000, measure: 'chars' },
    defaultLimits: { default: 20_000 },
    bucketFor: () => 'default',
    cost: countChars,
    listVoices: async (_key, lang) => [{ id: `${platform}-${lang}`, name: `Suara contoh ${platform}`, lang }],
    synthesize: async () => tone(),
  });
  return Object.fromEntries(PLATFORMS.map((p) => [p, fake(p)])) as Connectors;
}
