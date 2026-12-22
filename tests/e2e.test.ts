import { spawn, type ChildProcess } from 'node:child_process';
import { createRequire } from 'node:module';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

// Run: npm run build && E2E=1 npx vitest run
const BASE = 'http://localhost:3123';

describe.runIf(process.env.E2E === '1')('web flow', () => {
  let server: ChildProcess;
  let browser: any;

  beforeAll(async () => {
    server = spawn('npx', ['next', 'start', '-p', '3123'], {
      env: { ...process.env, NODE_ENV: 'production', FAKE_PROVIDERS: '1', E2E: '1', DATABASE_URL: process.env.E2E_DATABASE_URL ?? '' },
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
    const listed = await page.evaluate(() => fetch('/api/platforms').then((r) => r.text()));
    expect(listed).not.toContain('SECRET-');
    await shot('2-platforms');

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
    await page.getByRole('button', { name: 'Generate' }).click();
    const player = page.locator('audio');
    await player.waitFor();
    await page.waitForFunction(() => (document.querySelector('audio')?.duration ?? 0) > 0);
    await shot('4-generate');

    await page.goto(`${BASE}/history`);
    await page.locator('audio').first().waitFor();
    await shot('5-history');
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
