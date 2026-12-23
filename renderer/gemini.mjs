// The Gemini key kept on this Mac, and a request that returns JSON.
import { readFile, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline/promises';

const KEY_FILE = join(homedir(), '.pulse-gemini-key');

export const storedKey = async () => process.env.GEMINI_API_KEY || (await readFile(KEY_FILE, 'utf8').catch(() => '')).trim();

export async function ask(question) {
  const terminal = createInterface({ input: process.stdin, output: process.stdout });
  const answer = await terminal.question(question);
  terminal.close();
  return answer.trim();
}

/** The stored key, or one asked for once. Returns '' when there is none. */
export async function geminiKey() {
  const stored = await storedKey();
  if (stored || !process.stdin.isTTY) return stored;
  const key = await ask('Gemini API key, to match clips to the script (Enter to skip): ');
  if (key) await writeFile(KEY_FILE, key, { mode: 0o600 });
  return key;
}

export async function askGemini(key, parts, schema, fetchFn = fetch) {
  const model = process.env.GEMINI_MODEL || 'gemini-flash-latest';
  const res = await fetchFn(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
    method: 'POST',
    headers: { 'x-goog-api-key': key, 'Content-Type': 'application/json' },
    body: JSON.stringify({ contents: [{ parts }], generationConfig: { responseMimeType: 'application/json', responseSchema: schema } }),
    signal: AbortSignal.timeout(180_000),
  });
  if (!res.ok) throw new Error(`Gemini: HTTP ${res.status} ${(await res.text()).split(key).join('***').slice(0, 200)}`);
  const data = await res.json();
  return JSON.parse(data.candidates[0].content.parts.map((p) => p.text ?? '').join(''));
}
