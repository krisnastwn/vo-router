import { execFileSync } from 'node:child_process';
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { askGemini } from '../renderer/gemini.mjs';
import { assign, sceneStarts } from '../renderer/match.mjs';
import { render } from '../renderer/render.mjs';
import { download, search, youtubeUrl } from '../renderer/sources.mjs';

const ffmpeg = (...args: string[]) => execFileSync('ffmpeg', ['-loglevel', 'error', '-y', ...args]);
const temp = () => mkdtempSync(join(tmpdir(), 'pulse src '));
const reply = (value: unknown) => async () => Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify(value) }] } }] });
afterEach(() => vi.unstubAllEnvs());

describe('matching', () => {
  it('keeps valid choices and fills repeated, missing or out-of-range ones with unused scenes', () => {
    expect(assign([2, 2, 9, -1], 4, 4)).toEqual([2, 0, 1, 3]);
    expect(assign('x', 3, 2)).toEqual([0, 1, 0]);
  });
  it('offers scene changes, plus regular points when a clip has few of them', () => {
    expect(sceneStarts([], 100)).toEqual([5, 15, 25, 35, 45, 55, 65, 75, 85]);
    expect(sceneStarts([1, 20, 20.5, 99], 100).slice(0, 3)).toEqual([5, 15, 20]);
    expect(sceneStarts([], 3)).toEqual([0]);
  });
  it('sends the key in a header and keeps it out of errors', async () => {
    let seen: any;
    const fetchFn = (async (url: any, init: any) => { seen = { url: String(url), ...init }; return new Response('bad key SECRET', { status: 400 }); }) as typeof fetch;
    await expect(askGemini('SECRET', [{ text: 'x' }], {}, fetchFn)).rejects.toThrow(/HTTP 400 bad key \*\*\*/);
    expect(seen.url).not.toContain('SECRET');
    expect(seen.headers['x-goog-api-key']).toBe('SECRET');
  });
  it('renders with matched scenes, and in name order when Gemini fails', async () => {
    const dir = temp();
    ffmpeg('-f', 'lavfi', '-i', 'sine=duration=4', join(dir, 'vo.mp3'));
    writeFileSync(join(dir, 'script.txt'), 'paus biru\nudang kecil\n');
    ffmpeg('-f', 'lavfi', '-i', 'color=red:size=320x240:duration=12', '-f', 'lavfi', '-i', 'color=blue:size=320x240:duration=12', '-filter_complex', 'concat=n=2', join(dir, 'a.mp4'));
    const pixel = (at: string) => [...execFileSync('ffmpeg', ['-v', 'error', '-ss', at, '-i', join(dir, 'output.mp4'), '-frames:v', '1', '-vf', 'crop=2:2:540:960,scale=1:1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', 'pipe:1'])];

    let frames = 0;
    const blueFirst = (async (_url: any, init: any) => {
      const parts = JSON.parse(init.body).contents[0].parts;
      frames = parts.filter((p: any) => p.inline_data).length;
      // Frames are labelled in order; the last is in the blue half, the first in the red half.
      return reply({ choices: [frames - 1, 0] })();
    }) as typeof fetch;
    await render(dir, { key: 'k', fetchFn: blueFirst });
    expect(frames).toBeGreaterThan(1);
    expect(pixel('0.5')[2]).toBeGreaterThan(200);
    expect(pixel('3')[0]).toBeGreaterThan(200);

    const messages: string[] = [];
    await render(dir, { key: 'k', fetchFn: (async () => new Response('down', { status: 500 })) as typeof fetch, log: (m: string) => messages.push(m) });
    expect(messages.join(' ')).toContain('name order');
    expect(pixel('0.5')[0]).toBeGreaterThan(200);
    rmSync(dir, { recursive: true });
  }, 120_000);
});

describe('YouTube sources', () => {
  it('accepts only YouTube video links', () => {
    expect(youtubeUrl('https://www.youtube.com/watch?v=abc_123-XY')).toBe('https://www.youtube.com/watch?v=abc_123-XY');
    expect(youtubeUrl('https://youtu.be/abc_123-XY?si=1')).toBe('https://www.youtube.com/watch?v=abc_123-XY');
    expect(youtubeUrl('https://youtube.com/shorts/abc_123-XY')).toBe('https://www.youtube.com/watch?v=abc_123-XY');
    for (const bad of ['--exec=rm', 'http://evil.example/watch?v=abc', 'file:///etc/passwd', 'https://youtube.com.evil.example/watch?v=abc', 'paus biru']) {
      expect(youtubeUrl(bad)).toBeNull();
    }
  });
  it('searches and downloads through yt-dlp', async () => {
    const dir = temp();
    const fake = join(dir, 'yt-dlp');
    writeFileSync(fake, `#!/usr/bin/env node
const fs = require('node:fs');
const args = process.argv.slice(2);
fs.appendFileSync(${JSON.stringify(join(dir, 'calls'))}, JSON.stringify(args) + '\\n');
if (args.includes('-J')) console.log(JSON.stringify({ entries: [{ id: 'abc', title: 'Whale\\u001b[2J', channel: 'Sea', duration: 125 }] }));
`);
    chmodSync(fake, 0o755);
    vi.stubEnv('YTDLP', fake);
    expect(await search('blue whale')).toEqual([{ url: 'https://www.youtube.com/watch?v=abc', title: 'Whale[2J', channel: 'Sea', length: '2:05' }]);
    await download('https://www.youtube.com/watch?v=abc', dir);
    const calls = readFileSync(join(dir, 'calls'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
    expect(calls[0]).toContain('ytsearch5:blue whale');
    expect(calls[0].slice(0, 2)).toEqual(['--js-runtimes', `node:${process.execPath}`]);
    expect(calls[1].slice(-2)).toEqual(['--', 'https://www.youtube.com/watch?v=abc']);
    expect(existsSync(join(dir, 'clips'))).toBe(true);
    rmSync(dir, { recursive: true });
  });
  it('says how to install yt-dlp when it is missing', async () => {
    vi.stubEnv('YTDLP', '/no/such/yt-dlp');
    await expect(search('x')).rejects.toThrow('brew install yt-dlp');
  });
});
