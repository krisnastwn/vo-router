#!/usr/bin/env node
// Makes a captioned 9:16 video from a folder with a voice-over, script.txt and clips. Needs ffmpeg.
import { execFile } from 'node:child_process';
import { copyFile, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { extname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { ask, geminiKey } from './gemini.mjs';
import { matchScenes } from './match.mjs';
import { beatTimes, captions, shots, toAss } from './plan.mjs';

const run = promisify(execFile);
const FPS = 30;
const OUTPUT = 'output.mp4';
const AUDIO = ['.mp3', '.wav', '.m4a', '.aac', '.ogg'];
const IMAGE = ['.jpg', '.jpeg', '.png', '.webp'];
const VIDEO = ['.mp4', '.mov', '.mkv', '.webm', '.avi', '.m4v'];

async function tool(name, args, cwd) {
  try {
    return await run(name, args, { cwd, maxBuffer: 64 * 1024 * 1024 });
  } catch (error) {
    if (error.code === 'ENOENT') throw new Error(`${name} was not found. Install ffmpeg and add it to PATH.`);
    throw new Error(`${name} failed: ${String(error.stderr || error.message).trim().slice(-600)}`);
  }
}

const duration = async (file) =>
  Number((await tool('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file])).stdout) || 0;

async function pausesIn(audio) {
  const { stderr } = await tool('ffmpeg', ['-hide_banner', '-nostats', '-i', audio, '-af', 'silencedetect=noise=-35dB:d=0.18', '-f', 'null', '-']);
  const starts = [...stderr.matchAll(/silence_start: (-?[\d.]+)/g)].map((m) => Number(m[1]));
  return [...stderr.matchAll(/silence_end: ([\d.]+)/g)].map((m, i) => ({ start: starts[i], end: Number(m[1]) }));
}

async function list(dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  return entries.filter((e) => e.isFile() && !e.name.startsWith('.')).map((e) => e.name).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
}

async function inputs(folder) {
  const names = await list(folder);
  const audio = names.filter((n) => AUDIO.includes(extname(n).toLowerCase()));
  if (audio.length !== 1) throw new Error('Put exactly one voice-over file (mp3, wav or m4a) in the folder.');
  if (!names.includes('script.txt')) throw new Error('script.txt is missing: download it from PULSE Studio into the folder.');
  const lines = (await readFile(join(folder, 'script.txt'), 'utf8')).replace(/^\uFEFF/, '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (!lines.length) throw new Error('script.txt is empty.');
  const isClip = (n) => n !== OUTPUT && [...IMAGE, ...VIDEO].includes(extname(n).toLowerCase());
  const sub = await list(join(folder, 'clips')).catch(() => []);
  const clips = [...names.filter(isClip).map((n) => join(folder, n)), ...sub.filter(isClip).map((n) => join(folder, 'clips', n))];
  if (!clips.length) throw new Error('No clips: add videos or images to the folder or to a "clips" folder inside it.');
  return { audio: join(folder, audio[0]), lines, clips };
}

// A 3:4 centre crop over a blurred copy that fills 9:16. tpad repeats the last frame if a clip ends early.
const FILTER = (seconds) =>
  `fps=${FPS},tpad=stop_mode=clone:stop_duration=${Math.ceil(seconds)},scale=iw*sar:ih,setsar=1,split[a][b];` +
  '[a]scale=270:480:force_original_aspect_ratio=increase,crop=270:480,boxblur=8:2,scale=1080:1920[bg];' +
  '[b]scale=1080:1440:force_original_aspect_ratio=increase,crop=1080:1440[fg];[bg][fg]overlay=0:240,setsar=1,format=yuv420p';

const isImage = (file) => IMAGE.includes(extname(file).toLowerCase());

export async function render(folder, { log = () => {}, key = '', fetchFn = fetch } = {}) {
  const dir = resolve(folder);
  const { audio, lines, clips } = await inputs(dir);
  if (!/ ass /.test((await tool('ffmpeg', ['-hide_banner', '-filters'])).stdout)) {
    throw new Error('This ffmpeg cannot draw captions. On macOS run: brew install ffmpeg-full');
  }
  const total = await duration(audio);
  if (!total) throw new Error('The voice-over file could not be read.');
  const times = beatTimes(lines, total, await pausesIn(audio));
  const cuts = shots(times);
  const work = await mkdtemp(join(tmpdir(), 'pulse-'));
  try {
    const lengths = new Map();
    const used = new Map();
    const parts = [];
    let matched;
    if (key) {
      // What is being said during each shot: the line its middle falls in.
      const texts = cuts.map((cut) => lines[times.findIndex((t) => (cut.start + cut.end) / 2 < t.end)] ?? lines.at(-1));
      try {
        matched = await matchScenes({ key, clips, texts, work, tool, duration, isImage, fetchFn, log });
      } catch (error) {
        log(`Matching did not work, using the clips in name order. ${error.message}`);
      }
    }
    for (const [i, cut] of cuts.entries()) {
      const frames = Math.round(cut.end * FPS) - Math.round(cut.start * FPS);
      if (frames < 1) continue;
      const clip = matched?.[i].clip ?? clips[i % clips.length];
      const seconds = frames / FPS;
      let source;
      if (isImage(clip)) {
        source = ['-loop', '1', '-framerate', String(FPS), '-i', clip];
      } else {
        if (!lengths.has(clip)) lengths.set(clip, await duration(clip));
        const length = lengths.get(clip);
        // Carry on where this clip was left, or start over when it has too little left.
        const next = (used.get(clip) ?? 0) + seconds <= length ? (used.get(clip) ?? 0) : 0;
        const from = matched ? Math.max(0, Math.min(matched[i].from, length - seconds)) : next;
        used.set(clip, from + seconds);
        source = [...(length < seconds ? ['-stream_loop', '-1'] : []), '-ss', from.toFixed(3), '-i', clip];
      }
      log(`Shot ${i + 1} of ${cuts.length}`);
      const part = `part${i}.mp4`;
      await tool('ffmpeg', ['-v', 'error', ...source, '-filter_complex', FILTER(seconds), '-frames:v', String(frames), '-an', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '18', part], work);
      parts.push(part);
    }
    await writeFile(join(work, 'parts.txt'), parts.map((p) => `file '${p}'`).join('\n'));
    await writeFile(join(work, 'captions.ass'), toAss(captions(lines, times)));
    log('Adding captions and voice');
    // Run inside the work folder: the subtitle filter cannot take Windows paths.
    await tool('ffmpeg', ['-v', 'error', '-f', 'concat', '-i', 'parts.txt', '-i', audio, '-map', '0:v', '-map', '1:a', '-vf', 'ass=captions.ass', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', OUTPUT], work);
    const out = join(dir, OUTPUT);
    await copyFile(join(work, OUTPUT), out);
    return out;
  } finally {
    await rm(work, { recursive: true, force: true });
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  let folder = process.argv[2];
  if (!folder) {
    folder = (await ask('Folder with the voice-over, script.txt and clips: ')).replace(/^"|"$/g, '');
  }
  try {
    console.log(`Done: ${await render(folder, { log: console.log, key: await geminiKey() })}`);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
