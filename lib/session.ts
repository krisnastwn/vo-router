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
  if (!userId) throw new HttpError(401, 'Please sign in first');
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

/** Wraps a route: rejects foreign Origins and turns errors into JSON. */
export function handler<C = unknown>(fn: (req: Request, context: C) => Promise<Response>) {
  return async (req: Request, context: C): Promise<Response> => {
    try {
      if (req.method !== 'GET' && !sameOrigin(req)) throw new HttpError(403, 'Origin not allowed');
      return await fn(req, context);
    } catch (error) {
      if (error instanceof HttpError) return Response.json({ error: error.message }, { status: error.status });
      if (error instanceof ProviderError) return Response.json({ error: error.message }, { status: 502 });
      // Validation messages from lib/ are written for users; system errors carry a code property.
      if (error instanceof Error && error.constructor === Error && !('code' in error)) {
        return Response.json({ error: error.message }, { status: 400 });
      }
      console.error(error);
      return Response.json({ error: 'Server error' }, { status: 500 });
    }
  };
}

export async function body<T = Record<string, any>>(req: Request): Promise<T> {
  try {
    const data = await req.json();
    if (data && typeof data === 'object') return data as T;
  } catch {}
  throw new HttpError(400, 'Request body must be JSON');
}

/** Optional flag: booleans only; the string "true" is rejected rather than silently read as false. */
export function flag(value: unknown): boolean {
  if (value === undefined) return false;
  if (typeof value !== 'boolean') throw new HttpError(400, 'commercial must be true or false (boolean)');
  return value;
}

export const mp3 = (audio: Buffer, headers: Record<string, string> = {}) =>
  new Response(new Uint8Array(audio), { headers: { 'Content-Type': 'audio/mpeg', 'Cache-Control': 'private, no-store', ...headers } });
