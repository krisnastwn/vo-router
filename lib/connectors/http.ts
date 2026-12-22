import { ProviderError, type ErrorKind, type Platform } from './types';

function kindOf(platform: Platform, status: number, body: string): ErrorKind {
  // Google memakai kata "quota" juga untuk batas per menit; jatah bulanannya tidak ditolak, melainkan ditagih.
  if (platform === 'google' && status === 429) return 'rate';
  if (/quota_exceeded/i.test(body)) return 'quota';
  if (status === 429) return /quota|credit/i.test(body) ? 'quota' : 'rate';
  if (status === 402) return /voice/i.test(body) ? 'voice' : 'quota';
  if (status === 401 || status === 403 || /api key not valid/i.test(body)) return 'auth';
  if (status === 404 || /voice.{0,80}(not (be )?found|does not exist)/i.test(body)) return 'voice';
  return 'other';
}

/** Memanggil platform; setiap kegagalan menjadi ProviderError tanpa memuat key. */
export async function call(fetchFn: typeof fetch, platform: Platform, key: string, url: string, init: RequestInit): Promise<Response> {
  let res: Response;
  try {
    res = await fetchFn(url, { ...init, signal: AbortSignal.timeout(120_000) });
  } catch {
    throw new ProviderError('other', `${platform}: tidak bisa dihubungi`);
  }
  if (res.ok) return res;
  const body = await res.text().catch(() => '');
  const detail = body.split(key).join('***').slice(0, 300);
  throw new ProviderError(kindOf(platform, res.status, body), `${platform}: HTTP ${res.status} ${detail}`);
}

/** Balasan yang putus atau rusak juga menjadi ProviderError, supaya router tetap pindah platform. */
export async function read<T>(platform: Platform, parse: () => Promise<T>): Promise<T> {
  try {
    return await parse();
  } catch {
    throw new ProviderError('other', `${platform}: balasan tidak lengkap atau rusak`);
  }
}

export const countChars = (text: string) => [...text].length;
