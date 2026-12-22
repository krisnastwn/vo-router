import { ProviderError, type Connector, type ErrorKind, type Platform } from '../lib/connectors/types';

type Options = { failAt?: number; kind?: ErrorKind; size?: number; usage?: { used?: number; remaining?: number } };

export type Fake = Connector & { sent: string[] };

export function fakeConnector(platform: Platform, o: Options = {}): Fake {
  const sent: string[] = [];
  return {
    platform,
    sent,
    maxChunk: { size: o.size ?? 1000, measure: 'chars' },
    defaultLimits: { default: 1000 },
    bucketFor: (voiceId) => (voiceId === 'paid' ? null : 'default'),
    cost: (text) => [...text].length,
    listVoices: async (_key, lang) => [{ id: `${platform}-v`, name: `Voice ${platform}`, lang }],
    async synthesize(_key, { text }) {
      sent.push(text);
      if (sent.length === o.failAt) throw new ProviderError(o.kind ?? 'other', `${platform} failed`);
      return Buffer.from(`${platform}:${text}`);
    },
    ...(o.usage ? { usage: async () => o.usage! } : {}),
  };
}
