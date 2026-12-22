import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, expect, it } from 'vitest';
import { joinAndNormalize } from '../lib/audio';

const dir = mkdtempSync(join(tmpdir(), 'vo-test-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

function tone(frequency: number, rate: number): Buffer {
  const file = join(dir, `${frequency}.mp3`);
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', `sine=frequency=${frequency}:duration=1:sample_rate=${rate}`, file]);
  return readFileSync(file);
}

function probe(audio: Buffer) {
  const file = join(dir, 'out.mp3');
  writeFileSync(file, audio);
  return JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-of', 'json', '-show_streams', '-show_format', file]).toString());
}

it('menggabungkan potongan menjadi satu MP3 mono 44100', async () => {
  const info = probe(await joinAndNormalize([tone(440, 24000), tone(660, 44100)]));
  expect(info.streams[0]).toMatchObject({ codec_name: 'mp3', channels: 1, sample_rate: '44100' });
  expect(Number(info.format.duration)).toBeGreaterThan(1.9);
  expect(Number(info.format.duration)).toBeLessThan(2.2);
});

it('menolak input rusak', async () => {
  await expect(joinAndNormalize([Buffer.from('bukan audio')])).rejects.toThrow();
  await expect(joinAndNormalize([])).rejects.toThrow();
});
