import { userFromSession } from './auth';
import { ProviderError } from './connectors/types';
import { db } from './server';

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export const COOKIE = 'vo_session';

export function sessionToken(req: Request): string | undefined {
  return new RegExp(`(?:^|;\\s*)${COOKIE}=([^;]+)`).exec(req.headers.get('cookie') ?? '')?.[1];
}

export async function requireUser(req: Request): Promise<string> {
  const token = sessionToken(req);
  const userId = token ? await userFromSession(await db(), token) : null;
  if (!userId) throw new HttpError(401, 'Silakan login dulu');
  return userId;
}

function sameOrigin(req: Request): boolean {
  const origin = req.headers.get('origin');
  if (!origin) return true;
  try {
    return new URL(origin).host === req.headers.get('host');
  } catch {
    return false;
  }
}

/** Membungkus route: menolak Origin asing dan menerjemahkan error menjadi JSON. */
export function handler<C = unknown>(fn: (req: Request, context: C) => Promise<Response>) {
  return async (req: Request, context: C): Promise<Response> => {
    try {
      if (req.method !== 'GET' && !sameOrigin(req)) throw new HttpError(403, 'Origin tidak diizinkan');
      return await fn(req, context);
    } catch (error) {
      if (error instanceof HttpError) return Response.json({ error: error.message }, { status: error.status });
      if (error instanceof ProviderError) return Response.json({ error: error.message }, { status: 502 });
      // Pesan validasi dari lib/ ditulis untuk pengguna; error sistem membawa properti code.
      if (error instanceof Error && error.constructor === Error && !('code' in error)) {
        return Response.json({ error: error.message }, { status: 400 });
      }
      console.error(error);
      return Response.json({ error: 'Terjadi kesalahan di server' }, { status: 500 });
    }
  };
}

export async function body<T = Record<string, any>>(req: Request): Promise<T> {
  try {
    const data = await req.json();
    if (data && typeof data === 'object') return data as T;
  } catch {}
  throw new HttpError(400, 'Isi permintaan harus JSON');
}

/** Flag opsional: hanya boolean; "true" sebagai teks ditolak agar tidak diam-diam dianggap false. */
export function flag(value: unknown): boolean {
  if (value === undefined) return false;
  if (typeof value !== 'boolean') throw new HttpError(400, 'commercial harus true atau false (boolean)');
  return value;
}

export const mp3 = (audio: Buffer, headers: Record<string, string> = {}) =>
  new Response(new Uint8Array(audio), { headers: { 'Content-Type': 'audio/mpeg', 'Cache-Control': 'private, no-store', ...headers } });
