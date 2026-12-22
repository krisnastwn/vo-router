import type { Measure } from '../chunk';

export type Platform = 'google' | 'cartesia' | 'elevenlabs';
export type Lang = 'id' | 'en';
export type Voice = { id: string; name: string; lang: Lang; previewUrl?: string };
export type SynthInput = { text: string; voiceId: string; lang: Lang };
export type ErrorKind = 'auth' | 'quota' | 'rate' | 'voice' | 'other';

export class ProviderError extends Error {
  constructor(public kind: ErrorKind, message: string) {
    super(message);
    this.name = 'ProviderError';
  }
}

export interface Connector {
  platform: Platform;
  maxChunk: { size: number; measure: Measure };
  defaultLimits: Record<string, number>;
  /** null: suara ini tidak punya jatah gratis dan tidak boleh dipakai. */
  bucketFor(voiceId: string): string | null;
  cost(text: string): number;
  listVoices(key: string, lang: Lang): Promise<Voice[]>;
  synthesize(key: string, input: SynthInput): Promise<Buffer>;
  usage?(key: string): Promise<{ used?: number; remaining?: number }>;
}
