import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { beatTimes, captions, shots, toAss } from '../renderer/plan.mjs';
import { render } from '../renderer/render.mjs';

describe('renderer planning', () => {
  it('shares the time by text length and moves cuts to nearby pauses', () => {
    expect(beatTimes(['aaaa', 'aaaa'], 10, [])).toEqual([{ start: 0, end: 5 }, { start: 5, end: 10 }]);
    expect(beatTimes(['aaaa', 'aaaa'], 10, [{ start: 5.4, end: 5.8 }])[0].end).toBeCloseTo(5.6);
    expect(beatTimes(['aaaa', 'aaaa'], 10, [{ start: 8, end: 8.4 }])[0].end).toBe(5);
  });
  it('never gives a beat a negative or zero length', () => {
    for (const beat of beatTimes(['a', 'a', 'a'], 1.5, [{ start: 0.6, end: 0.8 }])) expect(beat.end).toBeGreaterThan(beat.start);
  });
  it('splits beats longer than the limit into equal shots', () => {
    expect(shots([{ start: 0, end: 4 }, { start: 4, end: 17 }], 6)).toEqual([
      { start: 0, end: 4 }, { start: 4, end: 8.333333333333332 }, { start: 8.333333333333332, end: 12.666666666666666 }, { start: 12.666666666666666, end: 17 },
    ]);
  });
  it('shows up to 3 words and marks the spoken one', () => {
    const events = captions(['satu dua tiga empat'], [{ start: 0, end: 4 }]);
    expect(events.map((e) => [e.words.join(' '), e.active])).toEqual([['satu dua tiga', 0], ['satu dua tiga', 1], ['satu dua tiga', 2], ['empat', 0]]);
    expect(events[0].start).toBe(0);
    expect(events.at(-1)!.end).toBeCloseTo(4);
  });
  it('keeps braces and backslashes out of the subtitle commands', () => {
    const ass = toAss(captions(['{\\b1}halo \\N'], [{ start: 0, end: 1 }]));
    const text = ass.split('\n').filter((l) => l.startsWith('Dialogue')).join('');
    expect(text).not.toContain('\\b1}');
    expect(text).not.toContain('\\N');
    expect(text).toContain('b1halo');
  });
});

describe('render command', () => {
  const ffmpeg = (...args: string[]) => execFileSync('ffmpeg', ['-loglevel', 'error', '-y', ...args]);
  const probe = (file: string) => JSON.parse(String(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type,width,height:format=duration', '-of', 'json', file])));
  const folder = () => mkdtempSync(join(tmpdir(), 'vo render é '));

  it('says what is missing', async () => {
    const dir = folder();
    await expect(render(dir)).rejects.toThrow('voice-over');
    ffmpeg('-f', 'lavfi', '-i', 'sine=duration=1', join(dir, 'vo.mp3'));
    await expect(render(dir)).rejects.toThrow('script.txt');
    writeFileSync(join(dir, 'script.txt'), '\n');
    await expect(render(dir)).rejects.toThrow('empty');
    writeFileSync(join(dir, 'script.txt'), 'halo');
    await expect(render(dir)).rejects.toThrow('clips');
    rmSync(dir, { recursive: true });
  });

  it('renders a 9:16 video as long as the voice, from short and odd-sized clips', async () => {
    const dir = folder();
    ffmpeg('-f', 'lavfi', '-i', 'sine=duration=9', join(dir, 'vo.mp3'));
    writeFileSync(join(dir, 'script.txt'), '\uFEFFSatu dua tiga\r\nEmpat lima enam tujuh delapan sembilan\r\n');
    mkdirSync(join(dir, 'clips'));
    ffmpeg('-f', 'lavfi', '-i', 'testsrc=size=321x241:rate=24:duration=1', '-pix_fmt', 'yuv444p', join(dir, 'clips', "a it's.mp4"));
    ffmpeg('-f', 'lavfi', '-i', 'testsrc=size=480x854', '-frames:v', '1', join(dir, 'clips', 'b.png'));
    writeFileSync(join(dir, 'clips', '._b.png'), 'macOS metadata');
    writeFileSync(join(dir, '._vo.mp3'), 'macOS metadata');
    for (let run = 0; run < 2; run++) {
      const out = await render(dir);
      const info = probe(out);
      expect(info.streams).toContainEqual({ codec_type: 'video', width: 1080, height: 1920 });
      expect(info.streams).toContainEqual({ codec_type: 'audio' });
      expect(Number(info.format.duration)).toBeCloseTo(9, 0);
      expect(statSync(out).size).toBeGreaterThan(10_000);
    }
    rmSync(dir, { recursive: true });
  }, 120_000);
});

describe('render.command (macOS)', () => {
  it('reads a dragged folder, with the backslashes Terminal adds, and passes it on', () => {
    const dir = mkdtempSync(join(tmpdir(), 'my folder '));
    const run = spawnSync('bash', ['renderer/render.command'], { input: dir.replaceAll(' ', '\\ ') + ' \n', encoding: 'utf8' });
    expect(run.stderr).toContain('exactly one voice-over');
    expect(statSync('renderer/render.command').mode & 0o111).not.toBe(0);
    rmSync(dir, { recursive: true });
  });
});
