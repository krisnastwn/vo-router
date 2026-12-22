import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile);

/** Joins audio chunks and normalizes their loudness. Requires ffmpeg on the server. */
export async function joinAndNormalize(chunks: Buffer[]): Promise<Buffer> {
  if (!chunks.length) throw new Error('No audio to join');
  const dir = await mkdtemp(join(tmpdir(), 'vo-'));
  try {
    const inputs: string[] = [];
    for (const [i, chunk] of chunks.entries()) {
      const file = join(dir, `${i}`);
      await writeFile(file, chunk);
      // Only plain audio formats: a playlist must not make ffmpeg open other files.
      inputs.push('-format_whitelist', 'mp3,wav,ogg,flac', '-i', file);
    }
    const labels = chunks.map((_, i) => `[${i}:a]`).join('');
    const output = join(dir, 'out.mp3');
    await run('ffmpeg', [
      '-loglevel', 'error', ...inputs,
      '-filter_complex', `${labels}concat=n=${chunks.length}:v=0:a=1,loudnorm=I=-16:TP=-1.5:LRA=11[a]`,
      '-map', '[a]', '-ac', '1', '-ar', '44100', '-b:a', '128k', output,
    ], { timeout: 180_000 });
    return await readFile(output);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
