/** The PULSE structure for Shorts: rules shared by the server and the browser. */
export const SEGMENTS = [
  { key: 'provoke', label: 'P · Provoke', time: '0–2s', hint: 'Open a gap: a clear result, a concrete scale, one thing held back.' },
  { key: 'uncertainty', label: 'U · Uncertainty', time: '3–8s', hint: 'Add a second question and break a common assumption.' },
  { key: 'lock', label: 'L · Lock', time: '8–35s', hint: 'One beat per line: a small surprise every 5–7 seconds.' },
  { key: 'satisfy', label: 'S · Satisfy', time: '35–52s', hint: 'Pay the promise, then add a twist nobody expects.' },
  { key: 'echo', label: 'E · Echo', time: '52–60s', hint: 'Leave it open or close it hard. Never ask to subscribe.' },
] as const;

export type Script = { provoke: string; uncertainty: string; lock: string[]; satisfy: string; echo: string };
export type Check = { id: string; ok: boolean; label: string };

export const WORDS_PER_SECOND = 2.5;
export const seconds = (text: string) => text.split(/\s+/).filter(Boolean).length / WORDS_PER_SECOND;

const parts = (s: Script) => [s.provoke, s.uncertainty, ...s.lock, s.satisfy, s.echo];

/** The words to be spoken. */
export const fullText = (s: Script) => parts(s).map((p) => p.trim()).filter(Boolean).join('\n');

export function parseScript(value: unknown): Script {
  const v = value as Partial<Script> | null;
  const text = (x: unknown): x is string => typeof x === 'string';
  if (!v || !text(v.provoke) || !text(v.uncertainty) || !text(v.satisfy) || !text(v.echo) || !Array.isArray(v.lock) || !v.lock.every(text)) {
    throw new Error('The writer did not return a usable script, try again');
  }
  return { provoke: v.provoke, uncertainty: v.uncertainty, lock: v.lock, satisfy: v.satisfy, echo: v.echo };
}

const GREETING = /^\W*(hai|halo|hallo|hello|hi|hey|selamat (pagi|siang|sore|malam)|assalamu\S*|welcome|balik lagi|kali ini)(?![a-z])/i;
const CTA = /\b(subscribe|subscribes|like (dan|and)|jangan lupa (like|follow|komen)|follow (for|untuk|akun))\b/i;

export function checkScript(s: Script): Check[] {
  const total = seconds(fullText(s));
  return [
    { id: 'complete', label: 'Every segment is filled in', ok: s.lock.some((b) => b.trim()) && [s.provoke, s.uncertainty, s.satisfy, s.echo].every((p) => p.trim()) },
    { id: 'hook-length', label: 'Hook is short (4 seconds at most)', ok: seconds(s.provoke) <= 4 },
    { id: 'no-greeting', label: 'Does not open with a greeting', ok: !GREETING.test(s.provoke) },
    { id: 'beats', label: 'Every Lock beat is 7 seconds at most', ok: s.lock.every((b) => seconds(b) <= 7) },
    { id: 'no-cta', label: 'No like or subscribe request', ok: !CTA.test(fullText(s)) },
    { id: 'total', label: `Total 30–60 seconds (about ${Math.round(total)}s)`, ok: total >= 30 && total <= 60 },
  ];
}
