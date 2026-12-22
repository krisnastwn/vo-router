import { expect, it } from 'vitest';
import { cartesiaConnector } from '../lib/connectors/cartesia';
import { elevenLabsConnector } from '../lib/connectors/elevenlabs';
import { googleConnector } from '../lib/connectors/google';
import type { Connector, SynthInput } from '../lib/connectors/types';
import { isExpression } from '../lib/expressions';
import { fakeFetch } from './fakeFetch';

async function sent(make: (f: typeof fetch) => Connector, input: Partial<SynthInput>) {
  const { fn, calls } = fakeFetch({ body: { audioContent: '' } });
  await make(fn).synthesize('K', { text: 'hi', voiceId: 'id-ID-Wavenet-A', lang: 'id', ...input });
  return calls[0].body;
}

it('knows its expressions', () => {
  expect([isExpression('calm'), isExpression('normal'), isExpression('angry'), isExpression(3)]).toEqual([true, true, false, false]);
});

it('Google changes speed, and pitch only for voices that accept it', async () => {
  expect((await sent(googleConnector, { expression: 'calm' })).audioConfig).toEqual({ audioEncoding: 'MP3', speakingRate: 0.9, pitch: -1 });
  expect((await sent(googleConnector, { expression: 'calm', voiceId: 'id-ID-Chirp3-HD-Kore' })).audioConfig).toEqual({ audioEncoding: 'MP3', speakingRate: 0.9 });
  expect((await sent(googleConnector, { expression: 'normal' })).audioConfig).toEqual({ audioEncoding: 'MP3' });
});

it('Cartesia sends emotion for English only', async () => {
  expect((await sent(cartesiaConnector, { expression: 'cheerful' })).generation_config).toEqual({ speed: 1.05 });
  expect((await sent(cartesiaConnector, { expression: 'cheerful', lang: 'en' })).generation_config).toEqual({ speed: 1.05, emotion: 'happy' });
  expect(await sent(cartesiaConnector, { expression: 'normal' })).not.toHaveProperty('generation_config');
});

it('ElevenLabs sends voice settings', async () => {
  expect((await sent(elevenLabsConnector, { expression: 'energetic' })).voice_settings).toEqual({ stability: 0.3, style: 0.65, speed: 1.15 });
  expect(await sent(elevenLabsConnector, {})).not.toHaveProperty('voice_settings');
});
