'use client';
import type { Skip } from '@/lib/router';

export async function api<T = any>(url: string, init?: { method?: string; body?: unknown }): Promise<T> {
  const res = await fetch(url, {
    method: init?.method,
    headers: init?.body ? { 'Content-Type': 'application/json' } : undefined,
    body: init?.body ? JSON.stringify(init.body) : undefined,
  });
  if (res.status === 401 && !location.pathname.startsWith('/login')) location.href = '/login';
  const data = await res.json().catch(() => ({}));
  if (!res.ok && !data.ok && data.error !== 'no_capacity') throw new Error(data.message ?? data.error ?? 'Request failed');
  return data as T;
}

const NAMES: Record<string, string> = { google: 'Google', cartesia: 'Cartesia', elevenlabs: 'ElevenLabs' };
export const platformName = (platform: string) =>
  NAMES[platform] ?? platform.replace(/^custom-/, '').replace(/(^|-)([a-z])/g, (_, dash, c) => (dash ? ' ' : '') + c.toUpperCase());
export const number = (n: number) => n.toLocaleString('en-US');

const REASONS: Record<Skip['reason'], string> = {
  no_key: 'no API key',
  key_rejected: 'API key rejected, save a new one',
  non_commercial: 'plan is non-commercial',
  unsupported_voice: 'this voice has no free quota',
  insufficient: 'not enough quota',
  failed: 'failed while processing',
};

export const describeSkip = (s: Skip) =>
  `${platformName(s.platform)}${s.account ? ` (${s.account})` : ''}: ${REASONS[s.reason]}${s.short ? ` (short by ${number(s.short)})` : ''}`;

const BUCKET_NAMES: Record<string, string> = {
  standard_wavenet: 'Standard + WaveNet', standard: 'Standard', wavenet: 'WaveNet', neural2: 'Neural2', chirp3: 'Chirp 3: HD', studio: 'Studio',
};
export const bucketName = (bucket: string) => BUCKET_NAMES[bucket] ?? (bucket === 'default' ? 'This period' : bucket);
