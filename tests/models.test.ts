import { expect, it } from 'vitest';
import { voicesByModel } from '../lib/models';

const v = (id: string) => ({ id, name: id, lang: 'id' as const });

it('lists every Google model, with its voices, including models that have none', () => {
  const groups = voicesByModel('google', [v('id-ID-Wavenet-A'), v('id-ID-Chirp3-HD-Kore'), v('id-ID-Standard-A')]);
  expect(groups.map((g) => [g.label, g.voices.length])).toEqual([['Standard', 1], ['WaveNet', 1], ['Neural2', 0], ['Chirp 3: HD', 1], ['Studio', 0]]);
});

it('puts every voice under the single model of Cartesia and ElevenLabs', () => {
  expect(voicesByModel('cartesia', [v('a'), v('b')]).map((g) => [g.label, g.voices.length])).toEqual([['Sonic 3.5', 2]]);
  expect(voicesByModel('elevenlabs', [v('a')]).map((g) => g.label)).toEqual(['Multilingual v2']);
});
