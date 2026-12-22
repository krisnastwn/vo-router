export type Call = { url: string; method: string; headers: Record<string, string>; body?: any };
type Reply = { status?: number; body?: unknown; bytes?: string };

export function fakeFetch(...replies: Reply[]) {
  const calls: Call[] = [];
  const fn = (async (url: any, init: RequestInit = {}) => {
    calls.push({
      url: String(url),
      method: init.method ?? 'GET',
      headers: (init.headers ?? {}) as Record<string, string>,
      body: init.body ? JSON.parse(String(init.body)) : undefined,
    });
    const r = replies[Math.min(calls.length - 1, replies.length - 1)];
    const payload = r.bytes ?? JSON.stringify(r.body ?? {});
    return new Response(payload, { status: r.status ?? 200 });
  }) as typeof fetch;
  return { fn, calls };
}
