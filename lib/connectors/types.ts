import type { Measure } from '../chunk';
import type { Expression } from '../expressions';

export type BuiltIn = 'google' | 'cartesia' | 'elevenlabs';
/** A platform the user added. */
export type CustomPlatform = `custom-${string}`;
export type Platform = BuiltIn | CustomPlatform;
export type Lang = 'id' | 'en';
export type Voice = { id: string; name: string; lang: Lang; previewUrl?: string };
export type SynthInput = { text: string; voiceId: string; lang: Lang; expression?: Expression };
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
  /** null: this voice has no free quota and must not be used. */
  bucketFor(voiceId: string): string | null;
  /** Buckets shared by several models; usage is also counted per model under the model's name. */
  shared?: Record<string, string[]>;
  modelFor?(voiceId: string): string | null;
  cost(text: string): number;
  listVoices(key: string, lang: Lang): Promise<Voice[]>;
  synthesize(key: string, input: SynthInput): Promise<Buffer>;
  usage?(key: string): Promise<{ used?: number; remaining?: number }>;
}
