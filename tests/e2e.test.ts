import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { createRequire } from 'node:module';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

// Run: npm run build && E2E=1 npx vitest run
const BASE = 'http://localhost:3123';

describe.runIf(process.env.E2E === '1')('web flow', () => {
  let server: ChildProcess;
  let speech: Server;
  let browser: any;

  beforeAll(async () => {
    const mp3 = execFileSync('ffmpeg', ['-loglevel', 'error', '-f', 'lavfi', '-i', 'sine=duration=1', '-f', 'mp3', 'pipe:1']);
    speech = createServer((req, res) => { req.resume().on('end', () => res.end(mp3)); });
    await new Promise<void>((r) => speech.listen(3124, '127.0.0.1', r));
    server = spawn('npx', ['next', 'start', '-p', '3123'], {
      env: { ...process.env, NODE_ENV: 'production', FAKE_PROVIDERS: '1', E2E: '1', ALLOW_PRIVATE_PROVIDERS: 'true', DATABASE_URL: process.env.E2E_DATABASE_URL ?? '' },
      detached: true,
      stdio: 'inherit',
    });
    for (let i = 0; i < 100; i++) {
      if (await fetch(`${BASE}/login`).then((r) => r.ok).catch(() => false)) break;
      await new Promise((r) => setTimeout(r, 200));
    }
    browser = await createRequire(import.meta.url)('playwright').chromium.launch();
  });

  afterAll(async () => {
    await browser?.close();
    speech?.close();
    if (server?.pid) process.kill(-server.pid);
  });

  it('sign up, save keys, create a profile, generate, play', async () => {
    const page = await browser.newPage({ viewport: { width: 1100, height: 900 }, deviceScaleFactor: 2 });
    const errors: string[] = [];
    page.on('pageerror', (e: Error) => errors.push(e.message));
    const shot = (name: string) =>
      process.env.SHOTS ? page.screenshot({ path: `${process.env.SHOTS}/${name}.png`, fullPage: true }) : Promise.resolve();

    await page.goto(`${BASE}/`);
    await page.waitForURL(`${BASE}/login`);
    await shot('1-login');
    await page.getByLabel('Email').fill('a@x.test');
    await page.getByLabel('Password').fill('secret-123');
    await page.getByRole('button', { name: 'Sign up' }).click();
    await page.waitForURL(`${BASE}/`);

    await page.goto(`${BASE}/platforms`);
    for (const platform of ['google', 'cartesia']) {
      const card = page.getByTestId(`platform-${platform}`);
      await card.getByLabel('API key').fill(`SECRET-${platform}`);
      await card.getByRole('button', { name: 'Save', exact: true }).click();
      await card.getByText('Saved.').waitFor();
    }
    const cartesia = page.getByTestId('platform-cartesia');
    await cartesia.getByRole('button', { name: 'Add account' }).click();
    const added = cartesia.getByTestId('new-account');
    await added.getByLabel('Account name').fill('Work');
    await added.getByLabel('API key').fill('SECRET-second');
    await added.getByRole('button', { name: 'Save', exact: true }).click();
    await cartesia.getByText('2. Work').waitFor();
    await cartesia.getByTitle('Move up').nth(1).click();
    await cartesia.getByText('1. Work').waitFor();
    const listed = await page.evaluate(() => fetch('/api/platforms').then((r) => r.text()));
    expect(listed).not.toContain('SECRET-');
    await shot('2-platforms');

    await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.getByRole('button', { name: 'Create token' }).click();
    const token = await page.getByLabel('API token').inputValue();
    await page.getByRole('button', { name: 'Copy' }).click();
    await page.getByText('Copied.').waitFor();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(token);

    const form = page.getByTestId('new-platform');
    await form.getByLabel('Platform name').fill('My Server');
    await form.getByLabel('Base URL').fill('http://127.0.0.1:3124/v1');
    await form.getByLabel('Model').fill('kokoro');
    await form.getByLabel('Voices, separated by commas').fill('alloy, nova');
    await form.getByRole('button', { name: 'Add platform' }).click();
    const custom = page.getByTestId('platform-custom-my-server');
    await custom.getByLabel('API key').fill('SECRET-custom');
    await custom.getByRole('button', { name: 'Save', exact: true }).click();
    await custom.getByText('Saved.').waitFor();

    await page.goto(`${BASE}/profiles`);
    await page.getByLabel('Profile name').fill('Narrator');
    await page.getByRole('button', { name: 'Add voice' }).click();
    await page.getByLabel('Voice 1').selectOption({ index: 1 });
    await page.getByRole('button', { name: 'Save profile' }).click();
    await page.getByRole('listitem').filter({ hasText: 'Narrator' }).waitFor();
    await shot('3-profiles');

    await page.goto(`${BASE}/`);
    await page.getByLabel('Script').fill('Hello, this is a voice test.');
    await page.getByText(/28 characters.*will use Google/).waitFor();
    await page.getByLabel('Platform').selectOption('google');
    await page.getByText(/will use Google/).waitFor();
    await page.getByLabel('Expression').selectOption('calm');
    const gap = await page.evaluate(() => {
      const count = document.querySelector('.pill')!.getBoundingClientRect();
      return document.querySelector('.actions button')!.getBoundingClientRect().top - count.bottom;
    });
    expect(gap).toBeGreaterThanOrEqual(12);
    await page.getByRole('button', { name: 'Generate' }).click();
    const player = page.locator('audio');
    await player.waitFor();
    await page.waitForFunction(() => (document.querySelector('audio')?.duration ?? 0) > 0);
    await shot('4-generate');

    await page.goto(`${BASE}/history`);
    await page.locator('audio').first().waitFor();
    await shot('5-history');
    await page.goto(`${BASE}/`);
    await page.getByRole('heading', { name: 'Google' }).waitFor();
    await page.getByLabel('Expression').selectOption('calm');
    const request = page.waitForRequest((r: { url(): string }) => r.url().endsWith('/api/sample'));
    await page.getByRole('button', { name: 'Play Google sample' }).click();
    expect((await request).postDataJSON()).toMatchObject({ platform: 'google', lang: 'id', expression: 'calm' });
    await page.getByTestId('profile-sample').locator('audio').waitFor();
    await shot('10-profile-sample');
    await page.getByRole('button', { name: 'Details' }).click();
    await page.getByRole('row', { name: /WaveNet \(shared\) 56 17,944/ }).waitFor();
    await page.getByRole('row', { name: /Neural2 0 4,500/ }).waitFor();
    await shot('8-details');
    await page.getByRole('button', { name: 'Switch to dark theme' }).click();
    await page.reload();
    await page.getByRole('button', { name: 'Switch to light theme' }).waitFor();
    expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBe('dark');
    await page.getByRole('heading', { name: 'Google' }).waitFor();
    expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe('rgb(0, 0, 0)');
    await shot('6-dark');
    await page.goto(`${BASE}/samples`);
    await page.getByRole('button', { name: 'Play Google WaveNet sample' }).click();
    await page.getByTestId('samples-google').locator('audio').waitFor();
    await page.getByTestId('samples-cartesia').getByText('Sonic 3.5').waitFor();
    await page.getByTestId('samples-elevenlabs').getByText('Not set up.').waitFor();
    const arrowRoom = await page.locator('select').first().evaluate((el: Element) => parseFloat(getComputedStyle(el).paddingRight));
    expect(arrowRoom).toBeGreaterThanOrEqual(40);
    await shot('9-samples');
    await page.getByRole('button', { name: 'Play My Server kokoro sample' }).click();
    await page.getByTestId('samples-custom-my-server').locator('audio').waitFor();
    await page.goto(`${BASE}/platforms`);
    await page.getByTestId('platform-custom-my-server').getByText('Platform settings').click();
    await page.getByTestId('platform-custom-my-server').getByLabel('Model').waitFor();
    await shot('11-custom-platform');
    await page.goto(`${BASE}/`);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${BASE}/platforms`);
    await page.getByText('1. Work').waitFor();
    await shot('7-phone');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    await page.setViewportSize({ width: 1100, height: 900 });
    await page.goto(`${BASE}/script`);
    await page.getByLabel('Gemini API key').fill('SECRET-gemini');
    await page.getByRole('button', { name: 'Save key' }).click();
    await page.getByText('Gemini key saved.').waitFor();
    await page.getByLabel('Topic').fill('Paus biru');
    await page.getByRole('button', { name: 'Suggest 10 hooks' }).click();
    await page.getByRole('button', { name: /Sample hook 2/ }).click();
    await page.getByRole('button', { name: 'Write script' }).click();
    await expect.poll(() => page.getByLabel(/Provoke/).inputValue()).toBe('Sample hook 2');
    await page.getByText('OK · No like or subscribe request').waitFor();
    await page.getByLabel(/Echo/).fill('Jangan lupa subscribe');
    await page.getByText('Fix · No like or subscribe request').waitFor();
    await page.getByLabel(/Echo/).fill('Lalu siapa yang menang?');
    await shot('12-pulse');
    await page.setViewportSize({ width: 390, height: 844 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    await shot('13-pulse-phone');
    await page.getByRole('link', { name: 'History' }).click();
    await page.getByRole('link', { name: 'PULSE Studio' }).click();
    await expect.poll(() => page.getByLabel(/Echo/).inputValue()).toBe('Lalu siapa yang menang?');
    const saving = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download script.txt' }).click();
    const file = await saving;
    expect(file.suggestedFilename()).toBe('script.txt');
    expect(readFileSync(await file.path(), 'utf8').split('\n')[0]).toBe('Sample hook 2');
    await page.getByRole('button', { name: 'Use for voice-over' }).click();
    await page.waitForURL(`${BASE}/`);
    await expect.poll(() => page.getByLabel('Script').inputValue()).toMatch(/^Sample hook 2\n[\s\S]*menang\?$/);
    expect(errors).toEqual([]);

    const foreign = await fetch(`${BASE}/api/auth`, {
      method: 'POST',
      headers: { Origin: 'https://evil.example', 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'register', email: 'z@x.test', password: 'secret-123' }),
    });
    expect(foreign.status).toBe(403);
    expect((await fetch(`${BASE}/api/platforms`)).status).toBe(401);
  }, 60_000);
});
