import type { BuiltIn, Platform, Voice } from './connectors/types';

/** The models each platform offers here. `match` is the part of the voice id that names the model. */
const MODELS: Record<BuiltIn, { label: string; match?: string }[]> = {
  google: [
    { label: 'Standard', match: '-Standard-' }, { label: 'WaveNet', match: '-Wavenet-' }, { label: 'Neural2', match: '-Neural2-' },
    { label: 'Chirp 3: HD', match: '-Chirp3-HD-' }, { label: 'Studio', match: '-Studio-' },
  ],
  cartesia: [{ label: 'Sonic 3.5' }],
  elevenlabs: [{ label: 'Multilingual v2' }],
};

/** `model` names the single model of a platform the user added. */
export const voicesByModel = (platform: Platform, voices: Voice[], model = 'Voices') =>
  (MODELS[platform as BuiltIn] ?? [{ label: model }]).map(({ label, match }) => ({ label, voices: match ? voices.filter((v) => v.id.includes(match)) : voices }));
