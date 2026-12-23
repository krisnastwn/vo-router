// Picks which scene of the clips to show on each shot.
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { askGemini } from './gemini.mjs';

const MAX_SCENES = 60;
const EVERY = 10;

/** Start times worth offering: scene changes and regular points, skipping intros and end screens. */
export function sceneStarts(changes, length) {
  const [first, last] = [length * 0.05, length * 0.95];
  const regular = Array.from({ length: Math.ceil((last - first) / EVERY) }, (_, i) => first + i * EVERY);
  const starts = [];
  for (const t of [...changes.filter((c) => c >= first && c <= last), ...regular].sort((a, b) => a - b)) {
    if (!starts.length || t - starts.at(-1) >= 3) starts.push(t);
  }
  return length < 4 ? [0] : starts;
}

/** Turns the reply into one scene per shot, using each scene once while there are enough. */
export function assign(choices, shots, scenes) {
  const list = Array.isArray(choices) ? choices : [];
  const used = new Set();
  const picked = Array.from({ length: shots }, (_, i) => {
    const c = list[i];
    if (!Number.isInteger(c) || c < 0 || c >= scenes || used.has(c)) return null;
    used.add(c);
    return c;
  });
  return picked.map((c, i) => {
    if (c !== null) return c;
    for (let s = 0; s < scenes; s++) {
      if (!used.has(s)) { used.add(s); return s; }
    }
    return i % scenes;
  });
}

/** An even sample, so a long clip does not crowd out the others. */
const sample = (list, n) => (list.length <= n ? list : Array.from({ length: n }, (_, i) => list[Math.floor((i * list.length) / n)]));

export async function matchScenes({ key, clips, texts, work, tool, duration, isImage, fetchFn, log }) {
  const perClip = Math.max(1, Math.floor(MAX_SCENES / clips.length));
  const scenes = [];
  for (const clip of clips) {
    if (isImage(clip)) { scenes.push({ clip, from: 0 }); continue; }
    log('Looking for scenes');
    const { stderr } = await tool('ffmpeg', ['-hide_banner', '-nostats', '-i', clip, '-an', '-vf', "fps=4,scale=160:-2,select='gt(scene,0.3)',showinfo", '-f', 'null', '-']);
    const changes = [...stderr.matchAll(/pts_time:([\d.]+)/g)].map((m) => Number(m[1]));
    scenes.push(...sample(sceneStarts(changes, await duration(clip)), perClip).map((from) => ({ clip, from })));
  }
  const offered = sample(scenes, MAX_SCENES);
  const parts = [{ text: [
    'Choose footage for a vertical Short. Each numbered frame below starts a scene.',
    `For each of the ${texts.length} shots, pick the frame that best shows what is being said. Do not repeat a frame.`,
    'Avoid frames with title cards, presenters talking to camera, or large on-screen text.',
    ...texts.map((t, i) => `Shot ${i + 1}: ${t}`),
  ].join('\n') }];
  for (const [i, scene] of offered.entries()) {
    const file = `frame${i}.jpg`;
    // A second into the scene, past any fade.
    await tool('ffmpeg', ['-v', 'error', ...(isImage(scene.clip) ? [] : ['-ss', (scene.from + 1).toFixed(2)]), '-i', scene.clip, '-frames:v', '1', '-vf', 'scale=256:-2', file], work);
    const data = await readFile(join(work, file)).catch(() => null);
    if (data) parts.push({ text: `Frame ${i}:` }, { inline_data: { mime_type: 'image/jpeg', data: data.toString('base64') } });
  }
  log(`Sending ${(parts.length - 1) / 2} small frames to Gemini`);
  const reply = await askGemini(key, parts, { type: 'OBJECT', properties: { choices: { type: 'ARRAY', items: { type: 'INTEGER' } } }, required: ['choices'] }, fetchFn);
  return assign(reply?.choices, texts.length, offered.length).map((i) => offered[i]);
}
