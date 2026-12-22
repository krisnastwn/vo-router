#!/usr/bin/env node
// MCP server (stdio) for VO Router. It calls the app's HTTP API and saves the MP3 on this computer.
// Settings: VO_TOKEN (required), VO_URL (default http://localhost:3000), VO_OUTPUT_DIR (default ~/Downloads).
import { mkdir, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { createInterface } from 'node:readline';

const TOOLS = [
  {
    name: 'list_profiles',
    description: 'List the voice profiles in VO Router. Call this first to get the profile name.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'generate_voiceover',
    description: 'Turn a script into an MP3 voice-over with VO Router and save it as a file. This spends the free text-to-speech quota.',
    inputSchema: {
      type: 'object',
      properties: {
        profile: { type: 'string', description: 'Voice profile name' },
        text: { type: 'string', description: 'The script to read' },
        expression: { type: 'string', enum: ['normal', 'cheerful', 'calm', 'energetic', 'sad'], description: 'Delivery style. The effect differs per platform.' },
        platform: { type: 'string', description: 'Use only this platform, as list_profiles names it (google, cartesia, elevenlabs or custom-<name>). Leave out to switch automatically when quota runs out.' },
        commercial: { type: 'boolean', description: 'Use only plans that allow commercial use' },
      },
      required: ['profile', 'text'],
    },
  },
];

async function api(path, init = {}) {
  const { VO_TOKEN, VO_URL = 'http://localhost:3000' } = process.env;
  if (!VO_TOKEN) throw new Error('VO_TOKEN is not set. Create a token on the Platforms page.');
  const url = new URL(path, VO_URL);
  if (url.protocol !== 'https:' && !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) {
    throw new Error('VO_URL must use https unless it is on this computer');
  }
  const res = await fetch(url, { ...init, redirect: 'error', headers: { Authorization: `Bearer ${VO_TOKEN}`, 'Content-Type': 'application/json' } })
    .catch(() => { throw new Error(`Cannot reach VO Router at ${url.origin}. Is it running?`); });
  if (!res.ok) {
    const { error } = await res.json().catch(() => ({}));
    throw new Error(error?.message ?? error ?? `VO Router answered HTTP ${res.status}`);
  }
  return res;
}

async function run(name, args) {
  if (name === 'list_profiles') {
    const { profiles } = await (await api('/v1/profiles')).json();
    return profiles.length ? JSON.stringify(profiles) : 'No voice profiles yet. Create one on the Voice profiles page.';
  }
  if (name === 'generate_voiceover') {
    const res = await api('/v1/audio/speech', {
      method: 'POST',
      body: JSON.stringify({ voice: args.profile, input: args.text, commercial: args.commercial, expression: args.expression, platform: args.platform }),
    });
    // The file name is made here, so a tool argument can never choose where the file is written.
    const folder = resolve(process.env.VO_OUTPUT_DIR || join(homedir(), 'Downloads'));
    await mkdir(folder, { recursive: true });
    const file = join(folder, `vo-${new Date().toISOString().replace(/[:.]/g, '-')}.mp3`);
    await writeFile(file, Buffer.from(await res.arrayBuffer()), { flag: 'wx' });
    return `Saved ${file} (made with ${res.headers.get('x-vo-platform')}).`;
  }
  throw new Error(`Unknown tool: ${name}`);
}

const send = (message) => process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', ...message })}\n`);

createInterface({ input: process.stdin }).on('line', async (line) => {
  let msg;
  try { msg = JSON.parse(line); } catch { return; }
  const { id, method, params } = msg;
  if (id === undefined) return; // notifications need no answer
  if (method === 'initialize') {
    return send({ id, result: { protocolVersion: params?.protocolVersion ?? '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'vo-router', version: '1.0.0' } } });
  }
  if (method === 'ping') return send({ id, result: {} });
  if (method === 'tools/list') return send({ id, result: { tools: TOOLS } });
  if (method !== 'tools/call') return send({ id, error: { code: -32601, message: 'Method not found' } });
  try {
    send({ id, result: { content: [{ type: 'text', text: await run(params.name, params.arguments ?? {}) }] } });
  } catch (error) {
    send({ id, result: { content: [{ type: 'text', text: error.message }], isError: true } });
  }
});
